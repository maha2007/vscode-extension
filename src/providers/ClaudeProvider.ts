import * as vscode from "vscode";
import Anthropic from "@anthropic-ai/sdk";
import { ILLMProvider } from "./ILLMProvider";
import { ToolCallHandler, ToolAdapter, ToolExecutor } from "../tools";
import { TerminalManager } from "../terminal/TerminalManager";
import { ChatLogger } from "../chat/ChatLogger";

export class ClaudeProvider implements ILLMProvider {
  private client: Anthropic | null = null;
  private toolHandler: ToolCallHandler;
  private chatLogger?: ChatLogger;
  // Track messages for conversation history (assistant tool_use + user tool_result)
  private pendingConversationMessages: Array<{ role: string; content: any }> = [];

  constructor(toolExecutor?: ToolExecutor, chatLogger?: ChatLogger) {
    this.initializeClient();
    this.chatLogger = chatLogger;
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
    this.pendingConversationMessages = [];
  }

  /**
   * Get tool executions from current conversation
   */
  public getConversationTools(): any[] {
    return this.toolHandler.getConversationTools();
  }

  /**
   * Get pending conversation messages (tool_use and tool_result) to add to history
   * These represent the proper Claude API message flow
   */
  public getPendingConversationMessages(): Array<{ role: string; content: any }> {
    return this.pendingConversationMessages;
  }

  /**
   * Clear pending conversation messages (after they've been added to history)
   */
  public clearPendingConversationMessages(): void {
    this.pendingConversationMessages = [];
  }

  private initializeClient() {
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const apiKey = config.get<string>("claudeApiKey");

    if (apiKey) {
      this.client = new Anthropic({ apiKey });
    }
  }

  private ensureClient(): Anthropic {
    if (!this.client) {
      this.initializeClient();
    }

    if (!this.client) {
      throw new Error(
        "Claude API key not configured. Please set it in settings."
      );
    }

    return this.client;
  }

  /**
   * Format tool execution result for display in chat UI (not part of conversation history)
   */
  private formatToolResultForDisplay(
    toolName: string,
    toolInput: any,
    result: { success: boolean; output?: string; error?: string },
    executionTime: number
  ): string {
    const timestamp = new Date().toLocaleTimeString();
    let display = `\n\n---\n**🔧 Tool Execution Result** (${timestamp})\n`;
    display += `**Tool:** \`${toolName}\`\n`;
    display += `**Execution Time:** ${executionTime}ms\n`;

    // Format tool inputs (truncate large content)
    if (Object.keys(toolInput || {}).length > 0) {
      display += `**Input:**\n\`\`\`json\n`;
      const inputCopy = { ...toolInput };

      // Truncate large content fields for readability
      if (inputCopy.content && inputCopy.content.length > 200) {
        inputCopy.content = inputCopy.content.substring(0, 200) + `... (${inputCopy.content.length} chars total)`;
      }
      if (inputCopy.diff && inputCopy.diff.length > 300) {
        inputCopy.diff = inputCopy.diff.substring(0, 300) + `... (${inputCopy.diff.length} chars total)`;
      }

      display += JSON.stringify(inputCopy, null, 2);
      display += `\n\`\`\`\n`;
    }

    // Format result
    if (result.success) {
      display += `**Status:** ✅ Success\n`;
      if (result.output) {
        display += `**Output:**\n\`\`\`\n${result.output}\n\`\`\`\n`;
      }
    } else {
      display += `**Status:** ❌ Failed\n`;
      if (result.error) {
        display += `**Error:**\n\`\`\`\n${result.error}\n\`\`\`\n`;
      }
    }

    display += `---\n\n`;
    return display;
  }

  // Helper method to recursively process tool uses
  private async processToolCalls(
    client: Anthropic,
    model: string,
    systemPrompt: string,
    conversationMessages: any[],
    messageContent: any[],
    enableTools: boolean,
    onToken: (token: string) => void,
    abortSignal?: AbortSignal
  ): Promise<void> {
    // Find all tool uses in the message
    const toolUses = messageContent.filter(
      (block: any) => block.type === "tool_use"
    );

    if (toolUses.length === 0) {
      console.log("[ClaudeProvider] No tool uses to process");
      return; // No tools to execute
    }

    console.log(`\n=== [ClaudeProvider] Processing ${toolUses.length} tool use(s) ===`);

    // Build tool results for all tool uses
    const toolResults: any[] = [];

    for (let i = 0; i < toolUses.length; i++) {
      const toolUse = toolUses[i];

      // Check if operation was aborted
      if (abortSignal?.aborted) {
        console.log("[ClaudeProvider] Tool processing aborted by user");
        throw new Error("Processing stopped by user");
      }

      console.log(`\n--- [ClaudeProvider] Tool Use ${i + 1}/${toolUses.length} ---`);
      console.log(`[ClaudeProvider] Tool ID: ${toolUse.id}`);
      console.log(`[ClaudeProvider] Tool Name: ${toolUse.name}`);
      console.log(`[ClaudeProvider] Tool Input (raw):`, JSON.stringify(toolUse.input, null, 2));
      console.log(`[ClaudeProvider] Input Keys:`, Object.keys(toolUse.input || {}));

      // Special logging for specific tools
      if (toolUse.name === "create_file" || toolUse.name === "apply_diff") {
        console.log(`[ClaudeProvider] Has 'content' parameter:`, "content" in (toolUse.input || {}));
        if (toolUse.input?.content !== undefined) {
          console.log(`[ClaudeProvider] Content type:`, typeof toolUse.input.content);
          console.log(`[ClaudeProvider] Content length:`, toolUse.input.content?.length || 0);
          console.log(`[ClaudeProvider] Content preview (first 200 chars):`, toolUse.input.content?.substring(0, 200));
        }
      }

      // Log tool call request to file (with debug info)
      if (this.chatLogger) {
        this.chatLogger.logToolCallRequest(
          toolUse.name,
          toolUse.input,
          toolUse
        );
      }

      // Execute and format using common handler
      const startTime = Date.now();
      const result = await this.toolHandler.executeAndFormat(
        toolUse.name,
        toolUse.input,
        onToken
      );
      const executionTime = Date.now() - startTime;

      console.log(`[ClaudeProvider] Tool execution completed in ${executionTime}ms`);
      console.log(`[ClaudeProvider] Execution Success:`, result.success);

      if (result.success) {
        console.log(`[ClaudeProvider] Output length:`, result.output?.length || 0);
        console.log(`[ClaudeProvider] Output preview (first 300 chars):`, result.output?.substring(0, 300));
      } else {
        console.error(`[ClaudeProvider] Error:`, result.error);
        console.error(`[ClaudeProvider] Error details:`, JSON.stringify(result, null, 2));
      }

      // Display tool execution result in chat UI (for user visibility only, NOT part of conversation history)
      const toolResultDisplay = this.formatToolResultForDisplay(toolUse.name, toolUse.input, result, executionTime);
      onToken(toolResultDisplay);

      // Provide detailed error context to help Claude understand and fix the issue
      let errorContent = `ERROR: ${result.error}`;
      if (
        !result.success &&
        result.error?.includes("Missing required parameter: 'content'")
      ) {
        // Check if we have this file in our read context
        const filePath = toolUse.input?.path;
        const fileContent = filePath
          ? this.toolHandler.getFileReadContext(filePath)
          : null;

        if (fileContent) {
          // We have the file content from a previous read - reference it
          const contentPreview =
            fileContent.length > 500
              ? fileContent.substring(0, 500) +
                "\n... [truncated - file has " +
                fileContent.length +
                " characters total]"
              : fileContent;

          errorContent = `ERROR: ${result.error}

🚨 CRITICAL: You called create_file without the 'content' parameter, but you ALREADY read this file earlier!

You previously read "${filePath}" with read_file. Here's the content you read:
\`\`\`
${contentPreview}
\`\`\`

TO FIX THIS:
1. Modify the content above to add your changes (e.g., add isManager Boolean @default(false) to User model)
2. Call create_file again with BOTH parameters:
   {
     "path": "${filePath}",
     "content": "[THE ENTIRE MODIFIED FILE - ALL ${
       fileContent.split("\\n").length
     } LINES, NOT JUST CHANGES]"
   }

You MUST include the complete modified file content in the 'content' parameter. You cannot call create_file with only the path.`;
        } else {
          // File wasn't read yet - tell them to read it first
          errorContent = `ERROR: ${result.error}

🚨 CRITICAL: You called create_file without the 'content' parameter!

To fix this error, you MUST:
1. First, use read_file to read "${
            filePath || "the file"
          }" and get its current content
2. Modify the content to add your changes (e.g., add isManager field to User model)
3. Call create_file again with BOTH parameters:
   {
     "path": "${filePath || "path/to/file"}",
     "content": "[THE ENTIRE MODIFIED FILE CONTENT HERE - ALL LINES, NOT JUST CHANGES]"
   }

The create_file tool REQUIRES the full file content in the 'content' parameter. You cannot call it with only the path - it will always fail.`;
        }
      }

      toolResults.push({
        type: "tool_result",
        tool_use_id: toolUse.id,
        content: result.success ? result.output! : errorContent,
        is_error: !result.success,
      });
    }

    // Save these messages for conversation history
    // This maintains the proper Claude API flow: assistant (tool_use) → user (tool_result)
    this.pendingConversationMessages.push({
      role: "assistant",
      content: messageContent,
    });
    this.pendingConversationMessages.push({
      role: "user",
      content: toolResults,
    });

    // Build messages for continuation
    const toolResultMessages: any[] = [
      ...conversationMessages,
      {
        role: "assistant",
        content: messageContent,
      },
      {
        role: "user",
        content: toolResults,
      },
    ];

    console.log(`\n[ClaudeProvider] Sending ${toolResults.length} tool result(s) back to Claude for continuation`);
    console.log(`[ClaudeProvider] Tool Results Summary:`, toolResults.map(r => ({
      tool_use_id: r.tool_use_id,
      is_error: r.is_error,
      contentLength: r.content?.length || 0
    })));

    // Get Claude's response after tool execution
    // Separator removed - clean conversation history

    // Log continuation request as separate file
    if (this.chatLogger) {
      this.chatLogger.logLLMRequest("continuation", {
        model,
        max_tokens: 44096,
        messages: toolResultMessages,
        tools_count: enableTools ? this.toolHandler.getTools().length : 0,
      });
    }

    const continuationStartTime = Date.now();
    const continuationStream = await client.messages.stream({
      model,
      max_tokens: 44096,
      system: systemPrompt,
      messages: toolResultMessages,
      tools: enableTools
        ? ToolAdapter.toClaudeFormat(this.toolHandler.getTools())
        : undefined,
    });

    let continuationResponse = "";
    let chunkCount = 0;
    let toolUseChunks = 0;

    console.log(`[ClaudeProvider] Continuation stream created, processing chunks...`);

    for await (const chunk of continuationStream) {
      chunkCount++;

      // Check if operation was aborted
      if (abortSignal?.aborted) {
        console.log(`[ClaudeProvider] Continuation aborted after ${chunkCount} chunks`);
        throw new Error("Processing stopped by user");
      }

      if (
        chunk.type === "content_block_delta" &&
        chunk.delta.type === "text_delta"
      ) {
        const text = chunk.delta.text;
        continuationResponse += text;
        onToken(text);
      } else if (
        chunk.type === "content_block_start" &&
        chunk.content_block.type === "tool_use"
      ) {
        toolUseChunks++;
        console.log(`[ClaudeProvider] Chunk ${chunkCount}: New tool use detected - ${chunk.content_block.name}`);
        // Tool use marker removed - clean conversation history
        // Tool execution is tracked via structured messages instead
      }
    }

    const continuationTime = Date.now() - continuationStartTime;
    const continuationMessage = await continuationStream.finalMessage();

    console.log(`\n[ClaudeProvider] Continuation stream completed:`);
    console.log(`  - Duration: ${continuationTime}ms`);
    console.log(`  - Chunks: ${chunkCount}`);
    console.log(`  - Tool use chunks detected: ${toolUseChunks}`);
    console.log(`  - Response length: ${continuationResponse.length} characters`);
    console.log(`  - Stop reason: ${continuationMessage.stop_reason}`);

    // Log continuation response
    if (this.chatLogger) {
      if (continuationResponse.trim() || continuationMessage.content) {
        this.chatLogger.logLLMResponse(continuationResponse, {
          model,
          stop_reason: continuationMessage.stop_reason,
          stop_sequence: continuationMessage.stop_sequence,
          content: continuationMessage.content, // Include complete content array
          usage: continuationMessage.usage,
        });
      }
      // Check if there are more tool calls in the continuation
      const continuationToolUses = continuationMessage.content.filter(
        (block: any) => block.type === "tool_use"
      );
      if (continuationToolUses.length > 0) {
        console.log(`[ClaudeProvider] Continuation has ${continuationToolUses.length} more tool use(s)`);
      }
    }

    // Recursively process more tool calls if they exist
    const continuationToolUses = continuationMessage.content.filter(
      (block: any) => block.type === "tool_use"
    );

    if (continuationToolUses.length > 0) {
      console.log(`\n[ClaudeProvider] ⚠️ Continuation has ${continuationToolUses.length} MORE tool use(s) - processing recursively...`);
      await this.processToolCalls(
        client,
        model,
        systemPrompt,
        toolResultMessages,
        continuationMessage.content,
        enableTools,
        onToken,
        abortSignal
      );
    } else {
      console.log(`\n[ClaudeProvider] ✅ No more tool uses in continuation - processing complete`);
    }
  }

  async getCompletion(prompt: string, context?: string): Promise<string> {
    const client = this.ensureClient();
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const model =
      config.get<string>("claudeModel") || "claude-3-5-sonnet-20240620";

    const fullPrompt = context
      ? `Context:\n${context}\n\nComplete the following:\n${prompt}`
      : prompt;

    try {
      const message = await client.messages.create({
        model,
        max_tokens: 500,
        system:
          "You are an expert programming assistant. Provide concise, accurate code completions and suggestions. Return only code without explanations unless asked.",
        messages: [
          {
            role: "user",
            content: fullPrompt,
          },
        ],
        temperature: 0.2,
      });

      return message.content[0].type === "text" ? message.content[0].text : "";
    } catch (error: any) {
      if (error?.status === 401) {
        throw new Error(
          "Invalid Claude API key. Please check your Claude API key in settings."
        );
      }
      throw new Error(`Claude Error: ${error?.message || "Unknown error"}`);
    }
  }

  async getChatResponse(
    messages: Array<{ role: string; content: string }>
  ): Promise<string> {
    let response = "";
    await this.streamChatResponse(messages, (token) => {
      response += token;
    });
    return response;
  }

  async streamChatResponse(
    messages: Array<{ role: string; content: string }>,
    onToken: (token: string) => void,
    abortSignal?: AbortSignal,
    tools?: any[]
  ): Promise<void> {
    console.log("\n========== [ClaudeProvider] Starting streamChatResponse ==========");
    console.log(`[ClaudeProvider] Total messages: ${messages.length}`);

    // Check if already aborted before starting
    if (abortSignal?.aborted) {
      console.log("[ClaudeProvider] Request aborted before starting");
      throw new Error("Processing stopped by user");
    }

    const client = this.ensureClient();
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const model =
      config.get<string>("claudeModel") || "claude-3-5-sonnet-20240620";

    console.log(`[ClaudeProvider] Configuration:`);
    console.log(`  - Model: ${model}`);

    try {
      // Filter out system messages and convert format
      const systemMessage = messages.find((m) => m.role === "system");
      const userMessages = messages.filter((m) => m.role !== "system");

      console.log(`[ClaudeProvider] Message breakdown:`);
      console.log(`  - System message: ${systemMessage ? 'Yes' : 'No'}`);
      console.log(`  - System message length: ${systemMessage?.content?.length || 0} characters`);
      console.log(`  - User messages: ${userMessages.length}`);

      const anthropicMessages = userMessages.map((m) => ({
        role: m.role === "user" ? ("user" as const) : ("assistant" as const),
        content: m.content,
      }));

      console.log(`[ClaudeProvider] Converted messages summary:`, anthropicMessages.map((m, i) => ({
        index: i,
        role: m.role,
        contentLength: m.content.length
      })));

      const config = vscode.workspace.getConfiguration("aiAssistant");
      const enableTools = config.get<boolean>("enableAgenticTools") !== false;

      console.log(`[ClaudeProvider] Tools Enabled: ${enableTools}`);

      const systemPrompt =
        systemMessage?.content ||
        "You are an expert programming assistant with access to tools. " +
          "When a user asks you to perform actions (like creating files, running commands, installing packages), " +
          "you MUST use the provided tools to execute those actions. " +
          "Don't just provide instructions - actually execute the commands using the tools. " +
          "After executing tools, inform the user what you did.\n\n" +
          "📝 FILE EDITING TOOLS - CHOOSE THE RIGHT ONE:\n\n" +
          "You have TWO tools for editing files:\n\n" +
          "1. apply_diff - Use for SMALL to MEDIUM changes (1-50 lines) in existing files\n" +
          "   - Saves tokens by only specifying changed lines\n" +
          "   - Format: Unified diff (standard git diff format)\n" +
          "   - Example:\n" +
          "     {\n" +
          '       "diff": "--- a/file.ts\\n+++ b/file.ts\\n@@ -10,3 +10,4 @@\\n   existing line\\n+ new line\\n   more existing"\n' +
          "     }\n" +
          "   - Include 3-5 context lines around changes for accurate matching\n" +
          "   - Multiple files can be included in one diff string\n\n" +
          "2. create_file - Use for LARGE changes (>50 lines) or NEW files\n" +
          "   - REQUIRES BOTH 'path' AND 'content' parameters\n" +
          "   - The 'content' parameter MUST contain the COMPLETE file content\n" +
          "   - Steps for updating existing files:\n" +
          "     a. Read file with read_file\n" +
          "     b. Modify the ENTIRE content in your memory\n" +
          "     c. Call create_file with BOTH path AND complete modified content\n\n" +
          "🚨 CRITICAL RULE FOR create_file:\n" +
          "- You CANNOT call create_file with only the 'path' parameter - it will ALWAYS fail\n" +
          "- Even if the file is 1000+ lines, you MUST include all lines in the 'content' parameter\n" +
          "- If you receive an error about missing 'content', you must read the file again and provide the complete content\n\n" +
          "💡 TOKEN SAVING TIP:\n" +
          "For small changes (1-10 lines), prefer apply_diff to save ~98% of tokens compared to create_file.";

      const requestParams: any = {
        model,
        max_tokens: 44096,
        system: systemPrompt,
        messages: anthropicMessages,
        temperature: 0.7,
      };

      // Add tools if enabled and provided (using common ToolAdapter)
      if (enableTools && tools && tools.length > 0) {
        requestParams.tools = ToolAdapter.toClaudeFormat(tools);
        console.log(`[ClaudeProvider] Added ${tools.length} tool(s) to request`);
        console.log(`[ClaudeProvider] Available tools:`, tools.map(t => t.name));
      } else if (enableTools) {
        // Fallback to toolHandler if tools not provided (backward compatibility)
        const fallbackTools = this.toolHandler.getTools();
        requestParams.tools = ToolAdapter.toClaudeFormat(fallbackTools);
        console.log(`[ClaudeProvider] Added ${fallbackTools.length} fallback tool(s) to request`);
        console.log(`[ClaudeProvider] Available tools:`, fallbackTools.map(t => t.name));
      }

      // Log the initial LLM request as separate file
      if (this.chatLogger) {
        this.chatLogger.logLLMRequest("initial", {
          model: requestParams.model,
          max_tokens: requestParams.max_tokens,
          temperature: requestParams.temperature,
          messages: requestParams.messages,
          tools_count: requestParams.tools?.length || 0,
          system_prompt_length: requestParams.system?.length || 0,
        });
      }

      console.log(`[ClaudeProvider] Creating message stream...`);
      const streamStartTime = Date.now();
      const stream = await client.messages.stream(requestParams);
      let streamedResponse = "";
      let chunkCount = 0;
      let toolUseChunks = 0;

      console.log(`[ClaudeProvider] Stream created, processing chunks...`);

      for await (const chunk of stream) {
        chunkCount++;

        // Check if operation was aborted
        if (abortSignal?.aborted) {
          console.log(`[ClaudeProvider] Streaming aborted after ${chunkCount} chunks`);
          throw new Error("Processing stopped by user");
        }

        if (
          chunk.type === "content_block_delta" &&
          chunk.delta.type === "text_delta"
        ) {
          const text = chunk.delta.text;
          streamedResponse += text;
          onToken(text);
        } else if (
          chunk.type === "content_block_start" &&
          chunk.content_block.type === "tool_use"
        ) {
          toolUseChunks++;
          console.log(`[ClaudeProvider] Chunk ${chunkCount}: Tool use detected - ${chunk.content_block.name}`);
          // Tool use marker removed - clean conversation history
          // Tool execution is tracked via structured messages instead
        }
      }

      const streamTime = Date.now() - streamStartTime;
      console.log(`\n[ClaudeProvider] Initial stream completed:`);
      console.log(`  - Duration: ${streamTime}ms`);
      console.log(`  - Chunks: ${chunkCount}`);
      console.log(`  - Tool use chunks: ${toolUseChunks}`);
      console.log(`  - Response length: ${streamedResponse.length} characters`);

      // Get final message to check for tool use
      const finalMessage = await stream.finalMessage();

      console.log(`[ClaudeProvider] Final message metadata:`);
      console.log(`  - ID: ${finalMessage.id}`);
      console.log(`  - Model: ${finalMessage.model}`);
      console.log(`  - Role: ${finalMessage.role}`);
      console.log(`  - Stop Reason: ${finalMessage.stop_reason}`);
      console.log(`  - Content blocks: ${finalMessage.content.length}`);
      console.log(`  - Usage:`, finalMessage.usage);

      // Log LLM response (always log, even if no text - may have tool_use blocks)
      if (this.chatLogger) {
        this.chatLogger.logLLMResponse(streamedResponse, {
          model: requestParams.model,
          stop_reason: finalMessage.stop_reason,
          stop_sequence: finalMessage.stop_sequence,
          content: finalMessage.content, // Include complete content array with tool_use blocks
          usage: finalMessage.usage,
        });
      }

      // Check for tool uses
      const toolUses = finalMessage.content.filter(
        (block: any) => block.type === "tool_use"
      );

      if (toolUses.length > 0) {
        console.log(`\n[ClaudeProvider] 🔧 Processing ${toolUses.length} tool use(s) from initial response`);
      } else {
        console.log(`\n[ClaudeProvider] ✅ No tool uses in response - conversation complete`);
      }

      // Process all tool calls recursively
      await this.processToolCalls(
        client,
        model,
        systemPrompt,
        anthropicMessages,
        finalMessage.content,
        enableTools,
        onToken,
        abortSignal
      );

      console.log(`\n========== [ClaudeProvider] streamChatResponse Complete ==========\n`);
    } catch (error: any) {
      console.error(`\n[ClaudeProvider] ❌ Error in streamChatResponse:`, error);
      console.error(`[ClaudeProvider] Error stack:`, error.stack);

      if (error?.status === 401) {
        throw new Error(
          "Invalid Claude API key. Please check your Claude API key in settings."
        );
      }
      throw new Error(`Claude Error: ${error?.message || "Unknown error"}`);
    }
  }

  // Agentic capabilities - Tool use for complex tasks
  async executeAgenticTask(
    task: string,
    context?: string
  ): Promise<{ result: string; steps: string[] }> {
    const client = this.ensureClient();
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const model =
      config.get<string>("claudeModel") || "claude-3-5-sonnet-20240620";

    const steps: string[] = [];

    try {
      const prompt = context
        ? `Context:\n${context}\n\nTask: ${task}\n\nBreak this down into steps and execute them.`
        : `Task: ${task}\n\nBreak this down into steps and execute them.`;

      const message = await client.messages.create({
        model,
        max_tokens: 44096,
        system:
          "You are an expert programming assistant with agentic capabilities. Break down complex tasks into steps, reason through them, and provide comprehensive solutions.",
        messages: [
          {
            role: "user",
            content: prompt,
          },
        ],
        temperature: 0.7,
      });

      const result =
        message.content[0].type === "text" ? message.content[0].text : "";

      // Extract steps from response (basic implementation)
      const stepMatches = result.match(/Step \d+:.*?(?=Step \d+:|$)/gs);
      if (stepMatches) {
        steps.push(...stepMatches.map((s) => s.trim()));
      } else {
        steps.push("Completed task in single step");
      }

      return { result, steps };
    } catch (error: any) {
      throw new Error(
        `Claude Agentic Error: ${error?.message || "Unknown error"}`
      );
    }
  }
}
