import * as vscode from "vscode";
import { ConversationManager } from "./ConversationManager";
import { WebviewManager } from "./WebviewManager";
import { MessageHandler } from "./MessageHandler";
import { TerminalManager } from "../terminal/TerminalManager";
import { ChatLogger } from "./ChatLogger";

/**
 * Main chat view provider that orchestrates the chat interface
 */
export class ChatViewProvider implements vscode.WebviewViewProvider {
  private conversationManager: ConversationManager;
  private webviewManager: WebviewManager;
  private messageHandler: MessageHandler;
  private terminalManager: TerminalManager;
  private chatLogger: ChatLogger;
  private confirmationCallbacks: Map<string, (response: string) => void> = new Map();

  constructor(
    private readonly extensionUri: vscode.Uri,
    terminalManager: TerminalManager
  ) {
    // Initialize managers
    this.conversationManager = new ConversationManager();
    this.webviewManager = new WebviewManager(extensionUri);
    // Initialize logger (no session logging - uses prompt-based logging)
    this.chatLogger = new ChatLogger();
    this.messageHandler = new MessageHandler(
      this.conversationManager,
      this.webviewManager,
      this.chatLogger
    );
    this.terminalManager = terminalManager;
    


  }

  public resolveWebviewView(
    webviewView: vscode.WebviewView,
    context: vscode.WebviewViewResolveContext,
    token: vscode.CancellationToken
  ) {
    this.webviewManager.setView(webviewView);

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionUri],
    };

    webviewView.webview.html = this.webviewManager.getHtmlForWebview(
      webviewView.webview
    );

    // Send initial model info
    this.webviewManager.sendModelInfo();

    // Handle messages from the webview
    webviewView.webview.onDidReceiveMessage(async (message) => {
      switch (message.type) {
        case "sendMessage":
          await this.messageHandler.handleUserMessage(message.text);
          break;
        case "clearChat":
          this.conversationManager.clearHistory();
          this.webviewManager.clearChat();
          break;
        case "insertCode":
          await this.webviewManager.insertCodeInEditor(message.code);
          break;
        case "getModelInfo":
          this.webviewManager.sendModelInfo();
          break;
        case "setMode":
          this.conversationManager.setMode(message.mode);
          break;
        case "switchProvider":
          await this.handleProviderSwitch(message.provider);
          break;
        case "getTerminals":
          this.handleGetTerminals();
          break;
        case "showTerminal":
          this.terminalManager.showTerminal(message.terminalId);
          break;
        case "confirmationResponse":
          this.handleConfirmationResponse(message.confirmationId, message.response);
          break;
        case "stopProcessing":
          this.handleStopProcessing();
          break;
      }
    });
  }

  /**
   * Handle provider switching from the UI
   */
  private async handleProviderSwitch(provider: string): Promise<void> {
    const config = vscode.workspace.getConfiguration("aiAssistant");

    // Update the provider configuration
    await config.update(
      "provider",
      provider,
      vscode.ConfigurationTarget.Global
    );

    // Send updated model info to the webview
    this.webviewManager.sendModelInfo();

    // Show confirmation message
    vscode.window.showInformationMessage(
      `Switched to ${provider === "claude" ? "Claude" : "OpenAI"}`
    );
  }

  /**
   * Handle terminal list request
   */
  private handleGetTerminals(): void {
    const terminals = this.terminalManager.getTerminalSummaries();
    this.webviewManager.sendTerminalList(terminals);
  }

  /**
   * Handle confirmation response from webview
   */
  private handleConfirmationResponse(confirmationId: string, response: string): void {
    const callback = this.confirmationCallbacks.get(confirmationId);
    if (callback) {
      callback(response);
      this.confirmationCallbacks.delete(confirmationId);
    }
  }

  /**
   * Handle stop processing request from webview
   */
  private handleStopProcessing(): void {
    // Delegate to message handler to stop current processing
    this.messageHandler.stopProcessing();
  }

  /**
   * Request confirmation from the user via chat interface
   */
  public async requestConfirmation(
    title: string,
    message: string,
    code?: string,
    actions: Array<{
      label: string;
      value: string;
      style?: "primary" | "danger" | "secondary";
    }> = [
      { label: "Confirm", value: "confirm", style: "primary" },
      { label: "Cancel", value: "cancel" },
    ]
  ): Promise<string> {
    const confirmationId = `conf-${Date.now()}-${Math.random()}`;

    console.log(`[Confirmation] Requesting confirmation: ${confirmationId}`);
    console.log(`[Confirmation] Title: ${title}`);

    return new Promise((resolve, reject) => {
      // Set up timeout (30 seconds)
      const timeout = setTimeout(() => {
        console.error(`[Confirmation] Timeout waiting for confirmation response: ${confirmationId}`);
        this.confirmationCallbacks.delete(confirmationId);
        reject(new Error(`Confirmation timeout: User did not respond within 30 seconds. Operation was NOT executed.`));
      }, 30000);

      // Wrap the resolve to clear timeout
      const wrappedResolve = (response: string) => {
        clearTimeout(timeout);
        console.log(`[Confirmation] Received response: ${response} for ${confirmationId}`);
        resolve(response);
      };

      this.confirmationCallbacks.set(confirmationId, wrappedResolve);

      try {
        this.webviewManager.sendConfirmationRequest({
          id: confirmationId,
          title,
          message,
          code,
          actions,
        });
        console.log(`[Confirmation] Sent confirmation request to webview: ${confirmationId}`);
      } catch (error: any) {
        clearTimeout(timeout);
        this.confirmationCallbacks.delete(confirmationId);
        console.error(`[Confirmation] Failed to send confirmation request: ${error.message}`);
        reject(new Error(`Failed to send confirmation request: ${error.message}`));
      }
    });
  }

  /**
   * Get the terminal manager instance
   */
  public getTerminalManager(): TerminalManager {
    return this.terminalManager;
  }

  /**
   * Get the webview manager instance
   */
  public getWebviewManager(): WebviewManager {
    return this.webviewManager;
  }

  /**
   * Get the chat logger instance
   */
  public getChatLogger(): ChatLogger {
    return this.chatLogger;
  }

  /**
   * Dispose of resources
   */
  public dispose(): void {
    // Cleanup if needed
  }
}
