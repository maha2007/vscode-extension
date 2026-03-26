import * as vscode from "vscode";
import OpenAI from "openai";
import { ILLMProvider } from "./ILLMProvider";
import { ToolCallHandler, ToolAdapter, ToolExecutor } from "../tools";
import { TerminalManager } from "../terminal/TerminalManager";
import { ChatLogger } from "../chat/ChatLogger";

export class OpenAIProvider implements ILLMProvider {
  private client: OpenAI | null = null;
  private toolHandler: ToolCallHandler;

  constructor(toolExecutor?: ToolExecutor, chatLogger?: ChatLogger) {
    this.initializeClient();
    // If no toolExecutor is provided, create one with a new TerminalManager
    this.toolHandler = new ToolCallHandler(
      toolExecutor || new ToolExecutor(new TerminalManager()),
      chatLogger
    );
  }

  /**
   * Start a new conversation (resets tool tracking)
   */
  public startConversation(): void {
    this.toolHandler.startConversation();
  }

  /**
   * Get tool executions from current conversation
   */
  public getConversationTools(): any[] {
    return this.toolHandler.getConversationTools();
  }

  private initializeClient() {
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const apiKey = config.get<string>("openaiApiKey");

    if (apiKey) {
      this.client = new OpenAI({ apiKey });
    }
  }

  private ensureClient(): OpenAI {
    if (!this.client) {
      this.initializeClient();
    }

    if (!this.client) {
      throw new Error(
        "OpenAI API key not configured. Please set it in settings."
      );
    }

    return this.client;
  }

  /**
   * Get tools in OpenAI format using the common ToolAdapter
   */
  private getOpenAITools(): OpenAI.Chat.ChatCompletionTool[] {
    const tools = this.toolHandler.getTools();
    return ToolAdapter.toOpenAIFormat(tools);
  }

  /**
   * Process tool calls recursively with streaming support
   */
  private async processToolCalls(
    client: OpenAI,
    model: string,
    messages: OpenAI.Chat.ChatCompletionMessageParam[],
    tools: OpenAI.Chat.ChatCompletionTool[],
    onToken: (token: string) => void,
    abortSignal?: AbortSignal
  ): Promise<void> {
    console.log(`\n=== [OpenAIProvider] processToolCalls - Messages: ${messages.length}, Tools: ${tools.length} ===`);

    // Check if operation was aborted before starting
    if (abortSignal?.aborted) {
      console.log("[OpenAIProvider] Processing aborted before starting");
      throw new Error("Processing stopped by user");
    }

    // Use streaming API for better UX
    console.log(`[OpenAIProvider] Creating streaming completion with model: ${model}`);
    const streamStartTime = Date.now();
    const stream = await client.chat.completions.create({
      model,
      messages,
      tools,
      temperature: 0.7,
      max_tokens: 2000,
      stream: true,
    });

    let streamedContent = "";
    let toolCalls: OpenAI.Chat.ChatCompletionMessageToolCall[] = [];
    let chunkCount = 0;

    console.log(`[OpenAIProvider] Stream created, processing chunks...`);

    for await (const chunk of stream) {
      chunkCount++;

      // Check if operation was aborted
      if (abortSignal?.aborted) {
        console.log(`[OpenAIProvider] Streaming aborted after ${chunkCount} chunks`);
        throw new Error("Processing stopped by user");
      }

      const delta = chunk.choices[0]?.delta;
      if (!delta) continue;

      // Stream text content
      if (delta.content) {
        streamedContent += delta.content;
        onToken(delta.content);
      }

      // Handle tool call deltas (streaming tool calls)
      if (delta.tool_calls) {
        console.log(`[OpenAIProvider] Chunk ${chunkCount}: Received tool call delta with ${delta.tool_calls.length} call(s)`);

        for (const toolCallDelta of delta.tool_calls) {
          const index = toolCallDelta.index || 0;

          // Initialize tool call if needed
          if (!toolCalls[index]) {
            toolCalls[index] = {
              id: "",
              type: "function" as const,
              function: {
                name: "",
                arguments: "",
              },
            } as OpenAI.Chat.ChatCompletionMessageToolCall;
          }

          // Update tool call with delta
          if (toolCallDelta.id) {
            toolCalls[index].id = toolCallDelta.id;
          }
          if (toolCallDelta.function?.name && toolCalls[index].type === "function") {
            (toolCalls[index] as any).function.name += toolCallDelta.function.name;
          }
          if (toolCallDelta.function?.arguments && toolCalls[index].type === "function") {
            (toolCalls[index] as any).function.arguments += toolCallDelta.function.arguments;
          }
        }
      }
    }

    const streamTime = Date.now() - streamStartTime;
    console.log(`\n[OpenAIProvider] Stream completed:`);
    console.log(`  - Duration: ${streamTime}ms`);
    console.log(`  - Chunks: ${chunkCount}`);
    console.log(`  - Content length: ${streamedContent.length} characters`);
    console.log(`  - Tool calls: ${toolCalls.length}`);

    // Build the complete message from streamed content
    const message: OpenAI.Chat.ChatCompletionMessageParam = {
      role: "assistant",
      content: streamedContent || null,
    };

    // Add tool calls if any
    if (toolCalls.length > 0) {
      message.tool_calls = toolCalls as OpenAI.Chat.ChatCompletionMessageToolCall[];
      console.log(`[OpenAIProvider] Assembled tool calls:`, toolCalls.map((tc, i) => ({
        index: i,
        id: tc.id,
        name: (tc as any).function.name,
        argsLength: (tc as any).function.arguments.length
      })));
    }

    // Add assistant message to history
    messages.push(message);

    // Check if there are tool calls
    if (toolCalls.length > 0) {
      console.log(`\n[OpenAIProvider] Executing ${toolCalls.length} tool call(s)...`);

      // Execute all tool calls using the common ToolCallHandler
      for (let i = 0; i < toolCalls.length; i++) {
        const toolCall = toolCalls[i];

        try {
          if (toolCall.type !== "function") {
            console.warn(`[OpenAIProvider] Tool call ${i + 1} is not a function type:`, toolCall.type);
            continue;
          }

          const toolName = (toolCall as any).function.name;
          const toolArgsStr = (toolCall as any).function.arguments;
          const toolArgs = JSON.parse(toolArgsStr);

          console.log(`\n--- [OpenAIProvider] Tool ${i + 1}/${toolCalls.length} ---`);
          console.log(`[OpenAIProvider] Tool ID: ${toolCall.id}`);
          console.log(`[OpenAIProvider] Tool Name: ${toolName}`);
          console.log(`[OpenAIProvider] Tool Arguments:`, JSON.stringify(toolArgs, null, 2));

          // Execute and format using common handler
          const execStartTime = Date.now();
          const result = await this.toolHandler.executeAndFormat(
            toolName,
            toolArgs,
            onToken
          );
          const execTime = Date.now() - execStartTime;

          console.log(`[OpenAIProvider] Tool execution completed in ${execTime}ms`);
          console.log(`[OpenAIProvider] Success: ${result.success}`);
          if (result.success) {
            console.log(`[OpenAIProvider] Output length: ${result.output?.length || 0}`);
          } else {
            console.error(`[OpenAIProvider] Error: ${result.error}`);
          }

          // Add tool result to messages
          messages.push({
            role: "tool",
            tool_call_id: toolCall.id,
            content: result.success
              ? result.output!
              : `ERROR: ${result.error}`,
          });
        } catch (error: any) {
          console.error(`[OpenAIProvider] Tool execution exception:`, error);
          console.error(`[OpenAIProvider] Error stack:`, error.stack);

          // If tool execution fails, still add a response to satisfy OpenAI's requirement
          onToken(`\n\n❌ **Tool execution error:** ${error.message}\n`);
          messages.push({
            role: "tool",
            tool_call_id: toolCall.id,
            content: `ERROR: Tool execution failed - ${error.message}`,
          });
        }
      }

      // Check if operation was aborted
      if (abortSignal?.aborted) {
        console.log("[OpenAIProvider] Processing aborted after tool execution");
        throw new Error("Processing stopped by user");
      }

      console.log(`\n[OpenAIProvider] All tools executed, recursively calling for continuation...`);
      // Recursively process - the model will see the tool results and continue streaming
      await this.processToolCalls(client, model, messages, tools, onToken, abortSignal);
    } else if (streamedContent) {
      console.log(`[OpenAIProvider] ✅ No tool calls - streaming complete`);
      // No more tool calls, content already streamed
      // Nothing to do - content was already sent via onToken
    }
  }

  async getCompletion(prompt: string, context?: string): Promise<string> {
    const client = this.ensureClient();
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const model = config.get<string>("openaiModel") || "gpt-4o-mini";

    try {
      const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
        {
          role: "system",
          content:
            "You are an expert programming assistant. Provide concise, accurate code completions and suggestions. Return only code without explanations unless asked.",
        },
      ];

      if (context) {
        messages.push({
          role: "user",
          content: `Context:\n${context}\n\nComplete the following:\n${prompt}`,
        });
      } else {
        messages.push({
          role: "user",
          content: prompt,
        });
      }

      const response = await client.chat.completions.create({
        model,
        messages,
        temperature: 0.2,
        max_tokens: 500,
      });

      return response.choices[0]?.message?.content || "";
    } catch (error: any) {
      if (error?.status === 401) {
        throw new Error(
          "Invalid OpenAI API key. Please check your OpenAI API key in settings."
        );
      }
      throw new Error(`OpenAI Error: ${error?.message || "Unknown error"}`);
    }
  }

  async getChatResponse(
    messages: Array<{ role: string; content: string }>
  ): Promise<string> {
    const client = this.ensureClient();
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const model = config.get<string>("openaiModel") || "gpt-4o-mini";

    try {
      const response = await client.chat.completions.create({
        model,
        messages: messages as OpenAI.Chat.ChatCompletionMessageParam[],
        temperature: 0.7,
        max_tokens: 2000,
      });

      return response.choices[0]?.message?.content || "";
    } catch (error: any) {
      if (error?.status === 401) {
        throw new Error(
          "Invalid OpenAI API key. Please check your OpenAI API key in settings."
        );
      }
      throw new Error(`OpenAI Error: ${error?.message || "Unknown error"}`);
    }
  }

  async streamChatResponse(
    messages: Array<{ role: string; content: string }>,
    onToken: (token: string) => void,
    abortSignal?: AbortSignal,
    tools?: any[]
  ): Promise<void> {
    console.log("\n========== [OpenAIProvider] Starting streamChatResponse ==========");
    console.log(`[OpenAIProvider] Total messages: ${messages.length}`);

    // Check if already aborted before starting
    if (abortSignal?.aborted) {
      console.log("[OpenAIProvider] Request aborted before starting");
      throw new Error("Processing stopped by user");
    }

    const client = this.ensureClient();
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const model = config.get<string>("openaiModel") || "gpt-4o-mini";
    const enableTools = config.get<boolean>("enableAgenticTools") ?? true;

    console.log(`[OpenAIProvider] Configuration:`);
    console.log(`  - Model: ${model}`);
    console.log(`  - Tools Enabled: ${enableTools}`);
    console.log(`[OpenAIProvider] Message summary:`, messages.map((m, i) => ({
      index: i,
      role: m.role,
      contentLength: m.content?.length || 0
    })));

    try {
      // Check if tools are enabled
      if (enableTools) {
        // Use provided tools or fallback to getOpenAITools()
        const openAITools = tools && tools.length > 0
          ? ToolAdapter.toOpenAIFormat(tools)
          : this.getOpenAITools();
        console.log(`[OpenAIProvider] Using ${openAITools.length} tool(s) ${tools && tools.length > 0 ? '(provided)' : '(fallback)'}`);
        console.log(`[OpenAIProvider] Available tools:`, openAITools.map(t => (t as any).function.name));

        // Use streaming API with tool support
        await this.processToolCalls(
          client,
          model,
          messages as OpenAI.Chat.ChatCompletionMessageParam[],
          openAITools,
          onToken,
          abortSignal
        );
      } else {
        console.log(`[OpenAIProvider] Tools disabled - using simple streaming`);

        // No tools - use streaming API
        const streamStartTime = Date.now();
        const stream = await client.chat.completions.create({
          model,
          messages: messages as OpenAI.Chat.ChatCompletionMessageParam[],
          temperature: 0.7,
          max_tokens: 2000,
          stream: true,
        });

        let chunkCount = 0;
        let totalContent = "";

        console.log(`[OpenAIProvider] Stream created, processing chunks...`);

        for await (const chunk of stream) {
          chunkCount++;

          // Check if operation was aborted
          if (abortSignal?.aborted) {
            console.log(`[OpenAIProvider] Streaming aborted after ${chunkCount} chunks`);
            throw new Error("Processing stopped by user");
          }

          const content = chunk.choices[0]?.delta?.content;
          if (content) {
            totalContent += content;
            onToken(content);
          }
        }

        const streamTime = Date.now() - streamStartTime;
        console.log(`\n[OpenAIProvider] Stream completed:`);
        console.log(`  - Duration: ${streamTime}ms`);
        console.log(`  - Chunks: ${chunkCount}`);
        console.log(`  - Total content length: ${totalContent.length} characters`);
      }

      console.log(`\n========== [OpenAIProvider] streamChatResponse Complete ==========\n`);
    } catch (error: any) {
      console.error(`\n[OpenAIProvider] ❌ Error in streamChatResponse:`, error);
      console.error(`[OpenAIProvider] Error stack:`, error.stack);

      if (error?.status === 401) {
        throw new Error(
          "Invalid OpenAI API key. Please check your OpenAI API key in settings."
        );
      }
      throw new Error(`OpenAI Error: ${error?.message || "Unknown error"}`);
    }
  }
}



