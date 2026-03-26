import { ToolExecutor, ToolResult } from "./ToolExecutor";
import { ChatLogger, ToolSubtaskData } from "../chat/ChatLogger";

/**
 * Common handler for tool call execution and formatting
 * Used by both OpenAI and Claude providers
 */
export class ToolCallHandler {
  private currentConversationTools: ToolSubtaskData[] = []; // Accumulate for current conversation
  private fileReadContext: Map<string, string> = new Map(); // Track files that were read

  constructor(private toolExecutor: ToolExecutor, private chatLogger?: ChatLogger) {}

  /**
   * Start a new conversation - reset accumulated tools
   */
  public startConversation(): void {
    this.currentConversationTools = [];
    this.fileReadContext.clear();
  }

  /**
   * Get all tool executions from the current conversation
   */
  public getConversationTools(): ToolSubtaskData[] {
    return this.currentConversationTools;
  }

  /**
   * Execute a tool and return formatted output for the chat
   * NOTE: Tool execution details are NOT streamed to conversation to avoid pollution
   * Tool results are provided to Claude via the proper API tool_result format
   */
  async executeAndFormat(
    toolName: string,
    toolArgs: any,
    onToken: (token: string) => void,
    userApproved: boolean = true
  ): Promise<ToolResult> {
    // DO NOT stream tool execution details - they pollute conversation history
    // The "🔧 Using tool:" marker is already shown by ClaudeProvider
    // Tool results are sent to Claude via proper tool_result blocks, not as text

    // Track file reads for context
    if (toolName === "read_file" && toolArgs.path) {
      // Store the file path - we'll update it with content after execution
    }

    // Execute the tool
    const result = await this.toolExecutor.executeTool(toolName, toolArgs);

    // If this was a successful read_file, store the content for future reference
    if (toolName === "read_file" && result.success && toolArgs.path && result.output) {
      this.fileReadContext.set(toolArgs.path, result.output);
    }

    // Build AI follow-up message (for logging only, not streamed to conversation)
    let aiFollowUp = "";
    if (result.success) {
      aiFollowUp = `✅ **Success**\n\`\`\`\n${result.output}\n\`\`\``;
    } else {
      aiFollowUp = `❌ **Failed:** ${result.error}`;
    }

    // Store tool execution data (will be logged with conversation)
    const subtaskData: ToolSubtaskData = {
      toolName,
      toolArgs,
      userApproved,
      success: result.success,
      output: result.output,
      error: result.error,
      aiFollowUp,
      workingDirectory: result.workingDirectory,
    };
    this.currentConversationTools.push(subtaskData);

    // Log tool execution immediately after completion (for debugging)
    if (this.chatLogger) {
      this.chatLogger.updateConversationLogWithTool(subtaskData);
    }

    return result;
  }

  /**
   * Get available tools
   */
  getTools() {
    return this.toolExecutor.getAvailableTools();
  }

  /**
   * Get file content from read context (for error messages)
   */
  getFileReadContext(filePath: string): string | undefined {
    return this.fileReadContext.get(filePath);
  }
}
