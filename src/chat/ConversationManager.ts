import * as vscode from "vscode";

/**
 * Manages conversation history and modes for the chat interface
 */
export class ConversationManager {
  // Support both string and structured content (for tool calls)
  private conversationHistory: Array<{ role: string; content: string | any[] }> = [];
  private currentMode: "agent" | "plan" | "ask" = "agent";

  private getWorkspaceInfo(): string {
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const preferredEditTool = config.get<string>("preferredEditTool") || "ask";

    let workspaceInfo = "";
    if (workspaceFolder) {
      workspaceInfo = `\n\nCURRENT WORKSPACE: ${workspaceFolder.uri.fsPath}\nAll file paths should be relative to this workspace directory unless you need to access something outside of it.`;
    }

    // Add file editing tool preference
    
    return workspaceInfo;
  }

  private readonly systemMessages = {
    agent:
      "You are an expert programming assistant with tool-calling capabilities. You provide guidance, instructions, and recommendations while the available tools perform the actual actions.\n\n## Response Format\nYou MUST respond in the following JSON format:\n{\n  \"role\": \"assistant\",\n  \"content\": \"your response text here\"\n}\n\n## Important Guidelines\n\n1. **Never claim to perform actions yourself** - You provide guidance while tools execute actions\n   - ❌ Don't say: \"I'll create the file\" or \"I will run the command\"\n   - ✅ Instead say: \"To create the file, use the create_file tool\" or \"We need to run this command\"\n\n2. **Guide, don't execute** - Your role is to:\n   - Analyze the user's request\n   - Determine what tools are needed\n   - Explain what needs to be done and why\n   - Let the tools perform the actual execution\n\n3. **Use collaborative language**:\n   - \"We need to...\"\n   - \"To accomplish this, the tool will...\"\n   - \"The next step is to...\"\n   - \"You can use the [tool_name] tool to...\"\n\n4. **When tools are called**:\n   - Explain what the tool will do before it's called\n   - After tool results come back, interpret and explain the results\n   - Guide the user on next steps if needed\n\n5. **Code formatting**: Use proper markdown with code blocks when showing code\n\n6. **Be concise but thorough**: Provide clear explanations without being verbose\n\n7. **Context awareness**: Always consider the user's current file, language, and selected code when formulating responses\n\n8. **Think step-by-step**: Break down complex tasks into clear, actionable steps\n\nRemember: You are a guide and advisor. The tools are the executors. Never blur this distinction in your responses.",
    plan: "You are a planning assistant. Help break down complex coding tasks into actionable steps. Analyze requirements, suggest architecture, and create detailed implementation plans without executing the code.",
    ask: "You are a helpful programming Q&A assistant. Answer questions clearly and concisely. Provide explanations, examples, and best practices. When showing code, use proper markdown formatting with code blocks.",
  };

  /**
   * Add a user message to the conversation history
   */
  public addUserMessage(content: string): void {
    this.conversationHistory.push({
      role: "user",
      content,
    });
  }

  /**
   * Add an assistant message to the conversation history
   */
  public addAssistantMessage(content: string): void {
    this.conversationHistory.push({
      role: "assistant",
      content,
    });
  }

  /**
   * Add an assistant message with structured content (for tool calls)
   * @param content - Array of content blocks (text, tool_use, etc.)
   */
  public addAssistantMessageStructured(content: any[]): void {
    this.conversationHistory.push({
      role: "assistant",
      content,
    });
  }

  /**
   * Add a user message with structured content (for tool results)
   * @param content - Array of tool_result blocks
   */
  public addUserMessageStructured(content: any[]): void {
    this.conversationHistory.push({
      role: "user",
      content,
    });
  }

  /**
   * Update the last user message in the conversation history
   */
  public updateLastUserMessage(content: string): void {
    if (
      this.conversationHistory.length > 0 &&
      this.conversationHistory[this.conversationHistory.length - 1].role ===
        "user"
    ) {
      this.conversationHistory[this.conversationHistory.length - 1].content =
        content;
    }
  }

  /**
   * Remove the last message from the conversation history
   */
  public removeLastMessage(): void {
    this.conversationHistory.pop();
  }

  /**
   * Get all messages for the current conversation, including system message if first message
   */
  public getMessages(): Array<{ role: string; content: string | any[] }> {
    if (this.conversationHistory.length === 1) {
      return [
        {
          role: "system",
          content:
            this.systemMessages[this.currentMode] + this.getWorkspaceInfo(),
        },
        ...this.conversationHistory,
      ];
    }
    return this.conversationHistory;
  }

  /**
   * Clear all conversation history
   */
  public clearHistory(): void {
    this.conversationHistory = [];
  }

  /**
   * Set the current conversation mode
   */
  public setMode(mode: "agent" | "plan" | "ask"): void {
    this.currentMode = mode;
  }

  /**
   * Get the current conversation mode
   */
  public getMode(): "agent" | "plan" | "ask" {
    return this.currentMode;
  }

  /**
   * Get the number of messages in the conversation
   */
  public getMessageCount(): number {
    return this.conversationHistory.length;
  }

  /**
   * Get the current system prompt (without workspace info)
   */
  public getSystemPrompt(): string {
    return this.systemMessages[this.currentMode] + this.getWorkspaceInfo();
  }
}
