import * as vscode from "vscode";
import { GoogleGenerativeAI, FunctionDeclaration, SchemaType } from "@google/generative-ai";
import { ILLMProvider } from "./ILLMProvider";
import { ToolCallHandler, ToolAdapter, ToolExecutor } from "../tools";
import { TerminalManager } from "../terminal/TerminalManager";
import { ChatLogger } from "../chat/ChatLogger";

export class GeminiProvider implements ILLMProvider {
  private client: GoogleGenerativeAI | null = null;
  private toolHandler: ToolCallHandler;
  private chatLogger?: ChatLogger;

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
  }

  /**
   * Get tool executions from current conversation
   */
  public getConversationTools(): any[] {
    return this.toolHandler.getConversationTools();
  }

  private initializeClient() {
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const apiKey = config.get<string>("geminiApiKey");

    if (apiKey) {
      this.client = new GoogleGenerativeAI(apiKey);
    }
  }

  private ensureClient(): GoogleGenerativeAI {
    if (!this.client) {
      this.initializeClient();
    }

    if (!this.client) {
      throw new Error(
        "Gemini API key not configured. Please set it in settings."
      );
    }

    return this.client;
  }

  // Helper method to convert tools to Gemini function declarations format
  private convertToolsToGeminiFormat(tools: any[]): FunctionDeclaration[] {
    return tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      parameters: {
        type: SchemaType.OBJECT,
        properties: tool.input_schema?.properties || {},
        required: tool.input_schema?.required || [],
      },
    }));
  }

  // Helper method to recursively process function calls
  private async processFunctionCalls(
    client: GoogleGenerativeAI,
    model: string,
    systemPrompt: string,
    conversationHistory: any[],
    functionCalls: any[],
    enableTools: boolean,
    onToken: (token: string) => void,
    abortSignal?: AbortSignal
  ): Promise<void> {
    if (!functionCalls || functionCalls.length === 0) {
      console.log("[GeminiProvider] No function calls to process");
      return;
    }

    console.log(`\n=== [GeminiProvider] Processing ${functionCalls.length} function call(s) ===`);

    // Build function responses for all function calls
    const functionResponses: any[] = [];

    for (let i = 0; i < functionCalls.length; i++) {
      const functionCall = functionCalls[i];

      // Check if operation was aborted
      if (abortSignal?.aborted) {
        console.log("[GeminiProvider] Function processing aborted by user");
        throw new Error("Processing stopped by user");
      }

      console.log(`\n--- [GeminiProvider] Function Call ${i + 1}/${functionCalls.length} ---`);
      console.log(`[GeminiProvider] Function Name: ${functionCall.name}`);
      console.log(`[GeminiProvider] Function Args (raw):`, JSON.stringify(functionCall.args, null, 2));

      // Log function call request to file
      if (this.chatLogger) {
        this.chatLogger.logToolCallRequest(
          functionCall.name,
          functionCall.args,
          functionCall
        );
      }

      // Execute and format using common handler
      const startTime = Date.now();
      const result = await this.toolHandler.executeAndFormat(
        functionCall.name,
        functionCall.args,
        onToken
      );
      const executionTime = Date.now() - startTime;

      console.log(`[GeminiProvider] Function execution completed in ${executionTime}ms`);
      console.log(`[GeminiProvider] Execution Success:`, result.success);

      if (result.success) {
        console.log(`[GeminiProvider] Output length:`, result.output?.length || 0);
        console.log(`[GeminiProvider] Output preview (first 300 chars):`, result.output?.substring(0, 300));
      } else {
        console.error(`[GeminiProvider] Error:`, result.error);
      }

      // Provide detailed error context
      let errorContent = `ERROR: ${result.error}`;
      if (
        !result.success &&
        result.error?.includes("Missing required parameter: 'content'")
      ) {
        const filePath = functionCall.args?.path;
        const fileContent = filePath
          ? this.toolHandler.getFileReadContext(filePath)
          : null;

        if (fileContent) {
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
1. Modify the content above to add your changes
2. Call create_file again with BOTH parameters:
   {
     "path": "${filePath}",
     "content": "[THE ENTIRE MODIFIED FILE - ALL ${
       fileContent.split("\n").length
     } LINES, NOT JUST CHANGES]"
   }

You MUST include the complete modified file content in the 'content' parameter.`;
        } else {
          errorContent = `ERROR: ${result.error}

🚨 CRITICAL: You called create_file without the 'content' parameter!

To fix this error, you MUST:
1. First, use read_file to read "${filePath || "the file"}" and get its current content
2. Modify the content to add your changes
3. Call create_file again with BOTH parameters:
   {
     "path": "${filePath || "path/to/file"}",
     "content": "[THE ENTIRE MODIFIED FILE CONTENT HERE]"
   }

The create_file tool REQUIRES the full file content in the 'content' parameter.`;
        }
      }

      functionResponses.push({
        name: functionCall.name,
        response: result.success ? result.output! : errorContent,
      });
    }

    // Build continuation history with function responses
    const continuationHistory = [
      ...conversationHistory,
      {
        role: "model",
        parts: functionCalls.map((fc: any) => ({
          functionCall: fc,
        })),
      },
      {
        role: "function",
        parts: functionResponses.map((fr: any) => ({
          functionResponse: fr,
        })),
      },
    ];

    console.log(`\n[GeminiProvider] Sending ${functionResponses.length} function response(s) back to Gemini for continuation`);

    onToken("\n\n---\n\n");

    // Log continuation request
    if (this.chatLogger) {
      this.chatLogger.logLLMRequest("continuation", {
        model,
        messages: continuationHistory,
        tools_count: enableTools ? this.toolHandler.getTools().length : 0,
        system_prompt_length: systemPrompt.length,
      });
    }

    const continuationStartTime = Date.now();
    const tools = enableTools ? this.convertToolsToGeminiFormat(this.toolHandler.getTools()) : [];

    const geminiModel = client.getGenerativeModel({
      model,
      systemInstruction: systemPrompt,
      tools: enableTools ? [{ functionDeclarations: tools }] : undefined,
    });

    const continuationResult = await geminiModel.generateContentStream({
      contents: continuationHistory,
    });

    let continuationText = "";
    let chunkCount = 0;

    console.log(`[GeminiProvider] Continuation stream created, processing chunks...`);

    for await (const chunk of continuationResult.stream) {
      chunkCount++;

      // Check if operation was aborted
      if (abortSignal?.aborted) {
        console.log(`[GeminiProvider] Continuation aborted after ${chunkCount} chunks`);
        throw new Error("Processing stopped by user");
      }

      const text = chunk.text();
      if (text) {
        continuationText += text;
        onToken(text);
      }

      const chunkFunctionCalls = chunk.functionCalls();
      if (chunkFunctionCalls && chunkFunctionCalls.length > 0) {
        console.log(`[GeminiProvider] Chunk ${chunkCount}: New function call detected`);
        chunkFunctionCalls.forEach((fc: any) => {
          onToken(`\n\n🔧 **Using tool: ${fc.name}**\n`);
        });
      }
    }

    const continuationTime = Date.now() - continuationStartTime;

    console.log(`\n[GeminiProvider] Continuation stream completed:`);
    console.log(`  - Duration: ${continuationTime}ms`);
    console.log(`  - Chunks: ${chunkCount}`);
    console.log(`  - Response length: ${continuationText.length} characters`);

    // Log continuation response
    if (this.chatLogger) {
      this.chatLogger.logLLMResponse(continuationText, {
        model,
        duration: continuationTime,
        chunks: chunkCount,
      });
    }

    // Get final response with function calls
    const finalResponse = await continuationResult.response;
    const finalFunctionCalls = finalResponse.functionCalls();

    if (finalFunctionCalls && finalFunctionCalls.length > 0) {
      console.log(`\n[GeminiProvider] ⚠️ Continuation has ${finalFunctionCalls.length} MORE function call(s) - processing recursively...`);
      await this.processFunctionCalls(
        client,
        model,
        systemPrompt,
        continuationHistory,
        finalFunctionCalls,
        enableTools,
        onToken,
        abortSignal
      );
    } else {
      console.log(`\n[GeminiProvider] ✅ No more function calls in continuation - processing complete`);
    }
  }

  async getCompletion(prompt: string, context?: string): Promise<string> {
    const client = this.ensureClient();
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const model = config.get<string>("geminiModel") || "gemini-2.5-flash";

    const fullPrompt = context
      ? `Context:\n${context}\n\nComplete the following:\n${prompt}`
      : prompt;

    try {
      const geminiModel = client.getGenerativeModel({
        model,
        systemInstruction:
          "You are an expert programming assistant. Provide concise, accurate code completions and suggestions. Return only code without explanations unless asked.",
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 500,
        },
      });

      const response = await geminiModel.generateContent(fullPrompt);

      return response.response.text() || "";
    } catch (error: any) {
      if (error?.status === 401 || error?.message?.includes("API key")) {
        throw new Error(
          "Invalid Gemini API key. Please check your Gemini API key in settings."
        );
      }
      throw new Error(`Gemini Error: ${error?.message || "Unknown error"}`);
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
    console.log("\n========== [GeminiProvider] Starting streamChatResponse ==========");
    console.log(`[GeminiProvider] Total messages: ${messages.length}`);

    // Check if already aborted before starting
    if (abortSignal?.aborted) {
      console.log("[GeminiProvider] Request aborted before starting");
      throw new Error("Processing stopped by user");
    }

    const client = this.ensureClient();
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const model = config.get<string>("geminiModel") || "gemini-2.5-flash";

    console.log(`[GeminiProvider] Configuration:`);
    console.log(`  - Model: ${model}`);

    try {
      // Filter out system messages and convert format
      const systemMessage = messages.find((m) => m.role === "system");
      const userMessages = messages.filter((m) => m.role !== "system");

      console.log(`[GeminiProvider] Message breakdown:`);
      console.log(`  - System message: ${systemMessage ? 'Yes' : 'No'}`);
      console.log(`  - System message length: ${systemMessage?.content?.length || 0} characters`);
      console.log(`  - User messages: ${userMessages.length}`);

      // Convert messages to Gemini format
      const geminiMessages = userMessages.map((m) => ({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: m.content }],
      }));

      console.log(`[GeminiProvider] Converted messages summary:`, geminiMessages.map((m, i) => ({
        index: i,
        role: m.role,
        contentLength: m.parts[0].text.length
      })));

      const enableTools = config.get<boolean>("enableAgenticTools") !== false;
      console.log(`[GeminiProvider] Tools Enabled: ${enableTools}`);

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
          "   - Format: Unified diff (standard git diff format)\n\n" +
          "2. create_file - Use for LARGE changes (>50 lines) or NEW files\n" +
          "   - REQUIRES BOTH 'path' AND 'content' parameters\n" +
          "   - The 'content' parameter MUST contain the COMPLETE file content\n\n" +
          "🚨 CRITICAL RULE FOR create_file:\n" +
          "- You CANNOT call create_file with only the 'path' parameter - it will ALWAYS fail\n" +
          "- Even if the file is 1000+ lines, you MUST include all lines in the 'content' parameter\n" +
          "- If you receive an error about missing 'content', you must read the file again and provide the complete content\n\n" +
          "💡 TOKEN SAVING TIP:\n" +
          "For small changes (1-10 lines), prefer apply_diff to save ~98% of tokens compared to create_file.";

      // Use provided tools or fallback to toolHandler
      const geminiTools = enableTools
        ? (tools && tools.length > 0
            ? this.convertToolsToGeminiFormat(tools)
            : this.convertToolsToGeminiFormat(this.toolHandler.getTools()))
        : [];

      console.log(`[GeminiProvider] Using ${geminiTools.length} tool(s) ${tools && tools.length > 0 ? '(provided)' : '(fallback)'}`);
      console.log(`[GeminiProvider] Available tools:`, geminiTools.map(t => t.name));

      // Log the initial LLM request
      if (this.chatLogger) {
        this.chatLogger.logLLMRequest("initial", {
          model,
          messages: geminiMessages,
          tools_count: geminiTools.length,
          system_prompt_length: systemPrompt.length,
          temperature: 0.7,
          max_tokens: 44096,
        });
      }

      console.log(`[GeminiProvider] Creating message stream...`);
      const streamStartTime = Date.now();

      const geminiModel = client.getGenerativeModel({
        model,
        systemInstruction: systemPrompt,
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 44096,
        },
        tools: enableTools ? [{ functionDeclarations: geminiTools }] : undefined,
      });

      const streamResult = await geminiModel.generateContentStream({
        contents: geminiMessages,
      });

      let streamedResponse = "";
      let chunkCount = 0;
      let functionCallChunks = 0;

      console.log(`[GeminiProvider] Stream created, processing chunks...`);

      for await (const chunk of streamResult.stream) {
        chunkCount++;

        // Check if operation was aborted
        if (abortSignal?.aborted) {
          console.log(`[GeminiProvider] Streaming aborted after ${chunkCount} chunks`);
          throw new Error("Processing stopped by user");
        }

        const text = chunk.text();
        if (text) {
          streamedResponse += text;
          onToken(text);
        }

        const chunkFunctionCalls = chunk.functionCalls();
        if (chunkFunctionCalls && chunkFunctionCalls.length > 0) {
          functionCallChunks++;
          console.log(`[GeminiProvider] Chunk ${chunkCount}: Function call detected`);
          chunkFunctionCalls.forEach((fc: any) => {
            onToken(`\n\n🔧 **Using tool: ${fc.name}**\n`);
          });
        }
      }

      const streamTime = Date.now() - streamStartTime;
      console.log(`\n[GeminiProvider] Initial stream completed:`);
      console.log(`  - Duration: ${streamTime}ms`);
      console.log(`  - Chunks: ${chunkCount}`);
      console.log(`  - Function call chunks: ${functionCallChunks}`);
      console.log(`  - Response length: ${streamedResponse.length} characters`);

      // Log LLM response
      if (this.chatLogger) {
        this.chatLogger.logLLMResponse(streamedResponse, {
          model,
          duration: streamTime,
          chunks: chunkCount,
        });
      }

      // Get final response with function calls
      const finalResponse = await streamResult.response;
      const functionCalls = finalResponse.functionCalls();

      if (functionCalls && functionCalls.length > 0) {
        console.log(`\n[GeminiProvider] 🔧 Processing ${functionCalls.length} function call(s) from initial response`);
      } else {
        console.log(`\n[GeminiProvider] ✅ No function calls in response - conversation complete`);
      }

      // Process all function calls recursively
      await this.processFunctionCalls(
        client,
        model,
        systemPrompt,
        geminiMessages,
        functionCalls || [],
        enableTools,
        onToken,
        abortSignal
      );

      console.log(`\n========== [GeminiProvider] streamChatResponse Complete ==========\n`);
    } catch (error: any) {
      console.error(`\n[GeminiProvider] ❌ Error in streamChatResponse:`, error);
      console.error(`[GeminiProvider] Error stack:`, error.stack);

      if (error?.status === 401 || error?.message?.includes("API key")) {
        throw new Error(
          "Invalid Gemini API key. Please check your Gemini API key in settings."
        );
      }
      throw new Error(`Gemini Error: ${error?.message || "Unknown error"}`);
    }
  }

  // Agentic capabilities - Tool use for complex tasks
  async executeAgenticTask(
    task: string,
    context?: string
  ): Promise<{ result: string; steps: string[] }> {
    const client = this.ensureClient();
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const model = config.get<string>("geminiModel") || "gemini-2.5-flash";

    const steps: string[] = [];

    try {
      const prompt = context
        ? `Context:\n${context}\n\nTask: ${task}\n\nBreak this down into steps and execute them.`
        : `Task: ${task}\n\nBreak this down into steps and execute them.`;

      const geminiModel = client.getGenerativeModel({
        model,
        systemInstruction:
          "You are an expert programming assistant with agentic capabilities. Break down complex tasks into steps, reason through them, and provide comprehensive solutions.",
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 44096,
        },
      });

      const response = await geminiModel.generateContent(prompt);

      const result = response.response.text() || "";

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
        `Gemini Agentic Error: ${error?.message || "Unknown error"}`
      );
    }
  }
}