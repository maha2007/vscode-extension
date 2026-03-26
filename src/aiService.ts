import * as vscode from "vscode";
import { ILLMProvider } from "./providers/ILLMProvider";
import { OpenAIProvider } from "./providers/OpenAIProvider";
import { ClaudeProvider } from "./providers/ClaudeProvider";
import { GeminiProvider } from "./providers/GeminiProvider";
import { ToolExecutor } from "./tools/ToolExecutor";
import { ChatLogger } from "./chat/ChatLogger";

export class AIService {
  private provider: ILLMProvider;
  private claudeProvider: ClaudeProvider | null = null;
  private openaiProvider: OpenAIProvider | null = null;
  private geminiProvider: GeminiProvider | null = null;
  private toolExecutor?: ToolExecutor;
  private chatLogger?: ChatLogger;

  constructor(toolExecutor?: ToolExecutor, chatLogger?: ChatLogger) {
    this.toolExecutor = toolExecutor;
    this.chatLogger = chatLogger;
    this.provider = this.initializeProvider();
  }

  private initializeProvider(): ILLMProvider {
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const providerName = config.get<string>("provider") || "openai";

    switch (providerName.toLowerCase()) {
      case "claude":
      case "anthropic":
        this.claudeProvider = new ClaudeProvider(this.toolExecutor, this.chatLogger);
        return this.claudeProvider;
      case "gemini":
      case "google":
        this.geminiProvider = new GeminiProvider(this.toolExecutor, this.chatLogger);
        return this.geminiProvider;
      case "openai":
      default:
        this.openaiProvider = new OpenAIProvider(this.toolExecutor, this.chatLogger);
        return this.openaiProvider;
    }
  }

  /**
   * Set the tool executor (can be called after construction)
   */
  public setToolExecutor(toolExecutor: ToolExecutor): void {
    this.toolExecutor = toolExecutor;
    // Reinitialize providers with the new tool executor
    this.provider = this.initializeProvider();
  }

  /**
   * Set the chat logger (can be called after construction)
   */
  public setChatLogger(chatLogger: ChatLogger): void {
    this.chatLogger = chatLogger;
    // Reinitialize providers with the new logger
    this.provider = this.initializeProvider();
  }

  public switchProvider(providerName: string) {
    const config = vscode.workspace.getConfiguration("aiAssistant");
    config.update("provider", providerName, vscode.ConfigurationTarget.Global);
    this.provider = this.initializeProvider();
  }

  async getCompletion(prompt: string, context?: string): Promise<string> {
    try {
      return await this.provider.getCompletion(prompt, context);
    } catch (error: any) {
      throw new Error(`AI Service Error: ${error?.message || "Unknown error"}`);
    }
  }

  async getChatResponse(
    messages: Array<{ role: string; content: string | any[] }>
  ): Promise<string> {
    try {
      return await this.provider.getChatResponse(messages);
    } catch (error: any) {
      throw new Error(`AI Service Error: ${error?.message || "Unknown error"}`);
    }
  }

  async streamChatResponse(
    messages: Array<{ role: string; content: string | any[] }>,
    onToken: (token: string) => void,
    abortSignal?: AbortSignal,
    tools?: any[]
  ): Promise<void> {
    try {
      await this.provider.streamChatResponse(messages, onToken, abortSignal, tools);
    } catch (error: any) {
      throw new Error(`AI Service Error: ${error?.message || "Unknown error"}`);
    }
  }

  // Agentic capabilities (Claude only)
  async executeAgenticTask(
    task: string,
    context?: string
  ): Promise<{ result: string; steps: string[] }> {
    if (this.claudeProvider) {
      return await this.claudeProvider.executeAgenticTask(task, context);
    } else {
      throw new Error(
        "Agentic tasks require Claude provider. Switch to Claude in settings."
      );
    }
  }

  getCurrentProvider(): string {
    const config = vscode.workspace.getConfiguration("aiAssistant");
    return config.get<string>("provider") || "openai";
  }

  getCurrentModel(): string {
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const provider = this.getCurrentProvider();

    if (provider === "claude" || provider === "anthropic") {
      return config.get<string>("claudeModel") || "claude-3-5-sonnet-20240620";
    } else if (provider === "gemini" || provider === "google") {
      return config.get<string>("geminiModel") || "gemini-1.5-pro";
    } else {
      return config.get<string>("openaiModel") || "gpt-4o-mini";
    }
  }

  /**
   * Get tool execution data from current conversation
   */
  getConversationTools(): any[] {
    if (this.claudeProvider) {
      return this.claudeProvider.getConversationTools();
    } else if (this.openaiProvider) {
      return this.openaiProvider.getConversationTools();
    } else if (this.geminiProvider) {
      return this.geminiProvider.getConversationTools();
    }
    return [];
  }

  /**
   * Start a new conversation (resets tool tracking)
   */
  startConversation(): void {
    if (this.claudeProvider) {
      this.claudeProvider.startConversation();
    } else if (this.openaiProvider) {
      this.openaiProvider.startConversation();
    } else if (this.geminiProvider) {
      this.geminiProvider.startConversation();
    }
  }

  /**
   * Get available tools from the tool executor
   */
  getAvailableTools(): any[] {
    if (this.toolExecutor) {
      // Access the tools through the private handler (we need to check if tools are enabled)
      const config = vscode.workspace.getConfiguration("aiAssistant");
      const enableTools = config.get<boolean>("enableAgenticTools") !== false;

      if (enableTools) {
        // Return tools from the current provider's handler
        // Since all providers share the same ToolCallHandler structure, we can access it
        // However, we need to implement getTools in the provider interface or access it differently
        // For now, we'll import AVAILABLE_TOOLS from ToolExecutor
        return this.toolExecutor.getAvailableTools();
      }
    }
    return [];
  }

  /**
   * Get pending conversation messages from Claude provider (for proper history tracking)
   */
  getPendingConversationMessages(): Array<{ role: string; content: any }> {
    if (this.claudeProvider) {
      return this.claudeProvider.getPendingConversationMessages();
    }
    return [];
  }

  /**
   * Clear pending conversation messages (after adding to history)
   */
  clearPendingConversationMessages(): void {
    if (this.claudeProvider) {
      this.claudeProvider.clearPendingConversationMessages();
    }
  }
}

// Export singleton instance (will be initialized in extension.ts with ToolExecutor)
export const aiService = new AIService();
