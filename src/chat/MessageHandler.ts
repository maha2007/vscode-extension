import * as vscode from "vscode";
import { aiService } from "../aiService";
import { ConversationManager } from "./ConversationManager";
import { WebviewManager } from "./WebviewManager";
import { ChatLogger, ConversationSubtaskData } from "./ChatLogger";

/**
 * Handles user messages, context gathering, and AI response streaming
 */
export class MessageHandler {
  private isProcessing: boolean = false;
  private abortController: AbortController | null = null;

  constructor(
    private conversationManager: ConversationManager,
    private webviewManager: WebviewManager,
    private chatLogger?: ChatLogger
  ) {}

  /**
   * Handle a user message and stream the AI response
   */
  public async handleUserMessage(userMessage: string): Promise<void> {
    if (!userMessage.trim()) {
      return;
    }

    // Start new prompt for EVERY message from chat window
    // This creates a new prompt directory, appends to prompts.md, and increments counter
    if (this.chatLogger) {
      this.chatLogger.startNewPrompt(userMessage);
    }

    // Add user message to conversation
    this.conversationManager.addUserMessage(userMessage);

    // Send user message to webview
    this.webviewManager.sendUserMessage(userMessage);

    // Get context from active editor and update message
    const { contextMessage, fileName, language, context } =
      this.gatherContextDetails(userMessage);
    if (contextMessage !== userMessage) {
      this.conversationManager.updateLastUserMessage(contextMessage);
    }

    // Set processing flag and create abort controller
    this.isProcessing = true;
    this.abortController = new AbortController();

    // Declare fullResponse outside try block so it's accessible in catch
    let fullResponse = "";

    try {
      // Start conversation (resets tool tracking)
      aiService.startConversation();

      // Get messages with system prompt if needed
      const messages = this.conversationManager.getMessages();

      // Get system prompt and tools for logging
      const systemPrompt = this.conversationManager.getSystemPrompt();
      const tools = aiService.getAvailableTools();

      // Log request messages BEFORE execution starts (for debugging)
      if (this.chatLogger) {
        this.chatLogger.startConversationLog({
          userMessage: userMessage,
          context,
          fileName,
          language,
          llmMessages: messages,
          provider: aiService.getCurrentProvider(),
          model: aiService.getCurrentModel(),
          systemPrompt: systemPrompt,
          tools: tools,
        });
      }

      // Check for abort before starting stream
      if (this.abortController?.signal.aborted) {
        throw new Error("Processing stopped by user");
      }

      // Start streaming response
      this.webviewManager.sendAiMessageStart();

      // Stream the AI response with abort signal and tools
      // Pass messages directly - Claude API handles both string and structured content
      await aiService.streamChatResponse(
        messages,
        (token: string) => {
          // Check if aborted during streaming
          if (this.abortController?.signal.aborted) {
            throw new Error("Processing stopped by user");
          }
          fullResponse += token;
          this.webviewManager.sendAiMessageToken(token);
        },
        this.abortController.signal,
        tools  // Pass tools to provider so LLM knows it can use them
      );

      // Add structured tool messages to conversation history (assistant tool_use + user tool_result)
      // This maintains the proper Claude API conversation flow
      const pendingMessages = aiService.getPendingConversationMessages();
      if (pendingMessages.length > 0) {
        // Tool execution occurred - add structured messages
        // When tools are used, the initial text is already included in the first assistant message's
        // content array (along with tool_use blocks), so we DON'T add fullResponse separately
        // to avoid duplication in conversation history

        for (const msg of pendingMessages) {
          if (msg.role === "assistant") {
            this.conversationManager.addAssistantMessageStructured(msg.content);
          } else if (msg.role === "user") {
            this.conversationManager.addUserMessageStructured(msg.content);
          }
        }
        // Clear pending messages after adding to history
        aiService.clearPendingConversationMessages();
      } else {
        // No tool execution - add text response only
        // Only add text response if there was actual text content
        if (fullResponse.trim()) {
          this.conversationManager.addAssistantMessage(fullResponse);
        }
      }

      // Get tool executions that occurred during streaming
      const toolExecutions = aiService.getConversationTools();

      // Always finalize log
      if (this.chatLogger) {
        try {
          this.chatLogger.finalizeConversationLog({
            aiResponse: fullResponse,
            toolExecutions:
              toolExecutions.length > 0 ? toolExecutions : undefined,
            success: true,
          });
        } catch (logError: any) {
          console.error("Failed to finalize conversation log:", logError);
          // Don't throw - logging failure shouldn't break the flow
        }
      }

      this.webviewManager.sendAiMessageEnd();
    } catch (error: any) {
      console.log("Backend: Caught error in handleUserMessage:", error.message);

      // Always finalize log on error - ensure we capture the state
      if (this.chatLogger) {
        try {
          const isUserStop = error.message === "Processing stopped by user";
          const errorMessage = isUserStop
            ? "User stopped processing"
            : error.message || "Unknown error occurred";

          // Get any partial response and tool executions
          const toolExecutions = aiService.getConversationTools();

          this.chatLogger.finalizeConversationLog({
            aiResponse: fullResponse,
            toolExecutions:
              toolExecutions.length > 0 ? toolExecutions : undefined,
            success: false,
            error: errorMessage,
          });
        } catch (logError: any) {
          console.error(
            "Failed to finalize conversation log on error:",
            logError
          );
          // Don't throw - logging failure shouldn't break error handling
        }
      }

      if (error.message === "Processing stopped by user") {
        // Processing was stopped by user - message already sent from stopProcessing()
        console.log(
          "Backend: Stop error caught, processingStopped already sent"
        );
      } else {
        this.webviewManager.sendError(error.message || "An error occurred");
        // Remove the failed user message from history (only for actual errors, not stops)
        this.conversationManager.removeLastMessage();
      }
    } finally {
      // Safety net: Ensure log is finalized even if something went wrong
      if (this.chatLogger && !this.chatLogger.isCurrentLogFinalized()) {
        try {
          console.warn(
            "Safety finalization: Log was not finalized, finalizing now"
          );
          const toolExecutions = aiService.getConversationTools();
          this.chatLogger.finalizeConversationLog({
            aiResponse: fullResponse,
            toolExecutions:
              toolExecutions.length > 0 ? toolExecutions : undefined,
            success: false,
            error:
              "Log finalization was missed - this is a safety finalization",
          });
        } catch (safetyLogError: any) {
          console.error("Failed safety finalization:", safetyLogError);
        }
      }

      // Always reset processing state
      this.isProcessing = false;
      this.abortController = null;
    }
  }

  /**
   * Stop the current processing operation
   */
  public stopProcessing(): void {
    console.log(
      "Backend: stopProcessing called, isProcessing:",
      this.isProcessing,
      "hasController:",
      !!this.abortController
    );
    if (this.isProcessing) {
      // Immediately send stop message to UI to remove typing indicator
      console.log("Backend: Sending immediate processingStopped message to UI");
      this.webviewManager.sendProcessingStopped();

      // Then abort the controller if it exists
      if (this.abortController) {
        this.abortController.abort();
        console.log("Backend: Abort controller triggered");
      }
    } else {
      console.log("Backend: Cannot stop - not currently processing");
    }
  }

  /**
   * Check if currently processing
   */
  public isCurrentlyProcessing(): boolean {
    return this.isProcessing;
  }

  /**
   * Gather context from the active editor (selection or surrounding code)
   */
  private gatherContextDetails(userMessage: string): {
    contextMessage: string;
    fileName?: string;
    language?: string;
    context?: string;
  } {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      return { contextMessage: userMessage };
    }

    const selection = editor.selection;
    const selectedText = editor.document.getText(selection);
    const languageId = editor.document.languageId;
    const fileName = editor.document.fileName;

    if (selectedText) {
      // User has selected code
      const contextMessage = `File: ${fileName}\nLanguage: ${languageId}\nSelected code:\n\`\`\`${languageId}\n${selectedText}\n\`\`\`\n\nQuestion: ${userMessage}`;
      return {
        contextMessage,
        fileName,
        language: languageId,
        context: selectedText,
      };
    } else {
      // No selection - include context around cursor
      const position = editor.selection.active;
      const linesBefore = Math.max(0, position.line - 10);
      const linesAfter = Math.min(
        editor.document.lineCount - 1,
        position.line + 10
      );
      const contextRange = new vscode.Range(
        new vscode.Position(linesBefore, 0),
        new vscode.Position(
          linesAfter,
          editor.document.lineAt(linesAfter).text.length
        )
      );
      const context = editor.document.getText(contextRange);

      const contextMessage = `File: ${fileName}\nLanguage: ${languageId}\nContext around cursor:\n\`\`\`${languageId}\n${context}\n\`\`\`\n\nQuestion: ${userMessage}`;
      return {
        contextMessage,
        fileName,
        language: languageId,
        context,
      };
    }
  }
}
