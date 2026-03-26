import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";

/**
 * Get extension version from package.json
 */
function getExtensionVersion(): string {
  try {
    // Try multiple possible paths for package.json
    const possiblePaths = [
      path.join(__dirname, "../../package.json"), // From compiled out/ directory
      path.join(__dirname, "../package.json"), // Alternative path
      path.join(process.cwd(), "package.json"), // Current working directory
    ];

    for (const packageJsonPath of possiblePaths) {
      if (fs.existsSync(packageJsonPath)) {
        const packageJson = JSON.parse(
          fs.readFileSync(packageJsonPath, "utf-8")
        );
        return packageJson.version || "unknown";
      }
    }
  } catch (error) {
    console.error("Failed to read package.json for version:", error);
  }
  return "unknown";
}

/**
 * Manages webview lifecycle, HTML generation, and message posting
 */
export class WebviewManager {
  private view?: vscode.WebviewView;

  constructor(private readonly extensionUri: vscode.Uri) {}

  /**
   * Set the webview view instance
   */
  public setView(view: vscode.WebviewView): void {
    this.view = view;
  }

  /**
   * Get the current webview view
   */
  public getView(): vscode.WebviewView | undefined {
    return this.view;
  }

  /**
   * Post a message to the webview
   */
  public postMessage(message: any): void {
    this.view?.webview.postMessage(message);
  }

  /**
   * Generate HTML for the webview by loading separate files
   * Supports development mode with dev server on port 4200
   */
  public getHtmlForWebview(webview: vscode.Webview): string {
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const useDevServer = config.get<boolean>("useDevServer", false);

    // Development mode: load from dev server
    if (useDevServer) {
      const devServerUrl = "http://localhost:4200";
      const version = getExtensionVersion();

      // Load tab components for dev mode too
      const uiPath = path.join(this.extensionUri.fsPath, "src", "chat", "ui");
      const tabsViewPath = path.join(uiPath, "tabs-view");
      const tabHeaderPath = path.join(tabsViewPath, "tab-header.html");
      const tabContentPath = path.join(tabsViewPath, "tab-content.html");
      const tabControllerPath = path.join(tabsViewPath, "tab-controller.js");
      const tabChatPath = path.join(tabsViewPath, "tab-chat");
      const tabChatHtmlPath = path.join(tabChatPath, "tab-chat.html");
      const tabChatJsPath = path.join(tabChatPath, "tab-chat.js");
      const tabChatCssPath = path.join(tabChatPath, "tab-chat.css");
      const tabAgentPath = path.join(tabsViewPath, "tab-agent");
      const tabAgentHtmlPath = path.join(tabAgentPath, "tab-agent.html");
      const tabAgentJsPath = path.join(tabAgentPath, "tab-agent.js");
      const tabAgentCssPath = path.join(tabAgentPath, "tab-agent.css");
      const tabSimulationPath = path.join(tabsViewPath, "tab-simulation");
      const tabSimulationHtmlPath = path.join(
        tabSimulationPath,
        "tab-simulation.html"
      );
      const tabSimulationJsPath = path.join(
        tabSimulationPath,
        "tab-simulation.js"
      );
      const tabSimulationCssPath = path.join(
        tabSimulationPath,
        "tab-simulation.css"
      );

      const tabHeader = fs.readFileSync(tabHeaderPath, "utf8");
      const tabContent = fs.readFileSync(tabContentPath, "utf8");
      const tabController = fs.readFileSync(tabControllerPath, "utf8");
      const tabChatHtml = fs.readFileSync(tabChatHtmlPath, "utf8");
      const tabChatJs = fs.readFileSync(tabChatJsPath, "utf8");
      const tabChatCss = fs.readFileSync(tabChatCssPath, "utf8");
      const tabAgentHtml = fs.readFileSync(tabAgentHtmlPath, "utf8");
      const tabAgentJs = fs.readFileSync(tabAgentJsPath, "utf8");
      const tabAgentCss = fs.readFileSync(tabAgentCssPath, "utf8");
      const tabSimulationHtml = fs.readFileSync(tabSimulationHtmlPath, "utf8");
      const tabSimulationJs = fs.readFileSync(tabSimulationJsPath, "utf8");
      const tabSimulationCss = fs.readFileSync(tabSimulationCssPath, "utf8");

      return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>AI Chat</title>
    <link rel="stylesheet" href="${devServerUrl}/styles.css">
    <style>
        ${tabChatCss}
        ${tabSimulationCss}
    </style>
</head>
<body>
    <div class="header">
        <div class="header-left">
            <div class="mode-selector">
                <button class="mode-button" data-mode="agent" onclick="toggleDropdown()" id="mode-button">
                    <span class="mode-icon" id="mode-icon">∞</span>
                    <span id="mode-text">Agent</span>
                    <span class="dropdown-arrow">
                        <svg width="12" height="12" viewBox="0 0 12 12">
                        <path d="M2 4 L6 8 L10 4" stroke="white" fill="none" stroke-width="1" />
                        </svg>
                </span>
                </button>
                <div class="mode-dropdown" id="mode-dropdown">
                    <button class="mode-option selected" data-mode="agent" onclick="selectMode('agent')">
                        <span class="mode-option-icon">∞</span>
                        <span class="mode-option-text">Agent</span>
                        <span class="mode-option-check">✓</span>
                    </button>
                    <button class="mode-option" data-mode="plan" onclick="selectMode('plan')">
                        <span class="mode-option-icon">≡</span>
                        <span class="mode-option-text">Plan</span>
                        <span class="mode-option-check">✓</span>
                    </button>
                    <button class="mode-option" data-mode="ask" onclick="selectMode('ask')">
                        <span class="mode-option-icon">◯</span>
                        <span class="mode-option-text">Ask</span>
                        <span class="mode-option-check">✓</span>
                    </button>
                </div>
            </div>
            <div class="provider-selector">
                <button class="provider-button" onclick="toggleProviderDropdown()" id="provider-button">
                    <span id="provider-text">OpenAI</span>
                    <svg width="12" height="12" viewBox="0 0 12 12">
                        <path d="M2 4 L6 8 L10 4" stroke="#888" fill="none" stroke-width="1" />
                    </svg>
                </button>
                <div class="provider-dropdown" id="provider-dropdown">
                    <button class="provider-option selected" data-provider="openai" onclick="selectProvider('openai')">
                        <span class="provider-option-text">OpenAI</span>
                        <span class="provider-option-check">✓</span>
                    </button>
                    <button class="provider-option" data-provider="claude" onclick="selectProvider('claude')">
                        <span class="provider-option-text">Claude</span>
                        <span class="provider-option-check">✓</span>
                    </button>
                </div>
            </div>
            <div class="model-selector">
                <button class="model-button" onclick="toggleModelDropdown()" id="model-button">
                    <span id="model-text">Loading...</span>
                    <svg width="12" height="12" viewBox="0 0 12 12">
                        <path d="M2 4 L6 8 L10 4" stroke="#888" fill="none" stroke-width="1" />
                    </svg>
                </button>
                <div class="model-dropdown" id="model-dropdown">
                    <!-- Models will be populated dynamically -->
                </div>
            </div>
            <div class="terminal-selector">
                <button class="terminal-button" onclick="toggleTerminalDropdown()" id="terminal-button">
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
                        <path d="M2 3.5C2 2.67 2.67 2 3.5 2h9c.83 0 1.5.67 1.5 1.5v9c0 .83-.67 1.5-1.5 1.5h-9c-.83 0-1.5-.67-1.5-1.5v-9zM3.5 3c-.28 0-.5.22-.5.5v9c0 .28.22.5.5.5h9c.28 0 .5-.22.5-.5v-9c0-.28-.22-.5-.5-.5h-9zM5 6l2 1.5L5 9V6zm3 2.5h3v1H8v-1z"/>
                    </svg>
                    <span id="terminal-count" class="terminal-count">0</span>
                </button>
                <div class="terminal-dropdown" id="terminal-dropdown">
                    <div class="terminal-dropdown-empty" id="terminal-empty">
                        No active terminals
                    </div>
                    <div class="terminal-list" id="terminal-list">
                        <!-- Terminals will be populated dynamically -->
                    </div>
                </div>
            </div>
        </div>
        <button class="clear-button" onclick="clearChat()">Clear</button>
    </div>
    <div class="tab-container">
        ${tabHeader}
        ${tabContent
          .replace("{{TAB_CHAT}}", tabChatHtml)
          .replace("{{TAB_AGENT}}", tabAgentHtml)
          .replace("{{TAB_SIMULATION}}", tabSimulationHtml)}
    </div>
    <div id="version-display">v${version}</div>
    <div id="input-container">
        <div id="input-wrapper">
            <textarea id="message-input" placeholder="Plan, search, build anything..." rows="1"></textarea>
            <button id="send-button" onclick="handleSendButton()" title="Send message" data-state="send">
                <span id="send-icon">↑</span>
                <span id="stop-icon" style="display: none;">
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
                        <rect x="2" y="2" width="12" height="12" rx="2" fill="currentColor"/>
                    </svg>
                </span>
            </button>
        </div>
    </div>
    <script>${tabController}</script>
    <script>${tabChatJs}</script>
    <script>${tabAgentJs}</script>
    <script>${tabSimulationJs}</script>
    <script src="${devServerUrl}/chat.js"></script>
</body>
</html>`;
    }

    // Production mode: read files from disk and embed
    const uiPath = path.join(this.extensionUri.fsPath, "src", "chat", "ui");

    // Read the separate files
    const stylesPath = path.join(uiPath, "styles.css");
    const templatePath = path.join(uiPath, "template.html");
    const scriptPath = path.join(uiPath, "chat.js");

    // Read tab component files
    const tabsViewPath = path.join(uiPath, "tabs-view");
    const tabHeaderPath = path.join(tabsViewPath, "tab-header.html");
    const tabContentPath = path.join(tabsViewPath, "tab-content.html");
    const tabControllerPath = path.join(tabsViewPath, "tab-controller.js");
    const tabChatPath = path.join(tabsViewPath, "tab-chat");
    const tabChatHtmlPath = path.join(tabChatPath, "tab-chat.html");
    const tabChatJsPath = path.join(tabChatPath, "tab-chat.js");
    const tabChatCssPath = path.join(tabChatPath, "tab-chat.css");
    const tabAgentPath = path.join(tabsViewPath, "tab-agent");
    const tabAgentHtmlPath = path.join(tabAgentPath, "tab-agent.html");
    const tabAgentJsPath = path.join(tabAgentPath, "tab-agent.js");
    const tabAgentCssPath = path.join(tabAgentPath, "tab-agent.css");
    const tabSimulationPath = path.join(tabsViewPath, "tab-simulation");
    const tabSimulationHtmlPath = path.join(
      tabSimulationPath,
      "tab-simulation.html"
    );
    const tabSimulationJsPath = path.join(
      tabSimulationPath,
      "tab-simulation.js"
    );
    const tabSimulationCssPath = path.join(
      tabSimulationPath,
      "tab-simulation.css"
    );

    const styles = fs.readFileSync(stylesPath, "utf8");
    const template = fs.readFileSync(templatePath, "utf8");
    const script = fs.readFileSync(scriptPath, "utf8");
    const tabHeader = fs.readFileSync(tabHeaderPath, "utf8");
    const tabContent = fs.readFileSync(tabContentPath, "utf8");
    const tabController = fs.readFileSync(tabControllerPath, "utf8");
    const tabChatHtml = fs.readFileSync(tabChatHtmlPath, "utf8");
    const tabChatJs = fs.readFileSync(tabChatJsPath, "utf8");
    const tabChatCss = fs.readFileSync(tabChatCssPath, "utf8");
    const tabAgentHtml = fs.readFileSync(tabAgentHtmlPath, "utf8");
    const tabAgentJs = fs.readFileSync(tabAgentJsPath, "utf8");
    const tabAgentCss = fs.readFileSync(tabAgentCssPath, "utf8");
    const tabSimulationHtml = fs.readFileSync(tabSimulationHtmlPath, "utf8");
    const tabSimulationJs = fs.readFileSync(tabSimulationJsPath, "utf8");
    const tabSimulationCss = fs.readFileSync(tabSimulationCssPath, "utf8");
    const version = getExtensionVersion();

    // Replace placeholders in template
    return template
      .replace("{{STYLES}}", styles)
      .replace("{{SCRIPT}}", script)
      .replace("{{VERSION}}", version)
      .replace("{{TAB_HEADER}}", tabHeader)
      .replace(
        "{{TAB_CONTENT}}",
        tabContent
          .replace("{{TAB_CHAT}}", tabChatHtml)
          .replace("{{TAB_AGENT}}", tabAgentHtml)
          .replace("{{TAB_SIMULATION}}", tabSimulationHtml)
      )
      .replace("{{TAB_CONTROLLER_SCRIPT}}", tabController)
      .replace("{{TAB_CHAT_SCRIPT}}", tabChatJs)
      .replace("{{TAB_AGENT_SCRIPT}}", tabAgentJs)
      .replace("{{TAB_SIMULATION_SCRIPT}}", tabSimulationJs)
      .replace("{{TAB_CHAT_CSS}}", tabChatCss)
      .replace("{{TAB_AGENT_CSS}}", tabAgentCss)
      .replace("{{TAB_SIMULATION_CSS}}", tabSimulationCss);
  }

  /**
   * Insert code into the active editor
   */
  public async insertCodeInEditor(code: string): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      vscode.window.showErrorMessage("No active editor");
      return;
    }

    await editor.edit((editBuilder) => {
      editBuilder.replace(editor.selection, code);
    });
  }

  /**
   * Send model information to the webview
   */
  public sendModelInfo(): void {
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const provider = config.get<string>("provider") || "openai";
    const model =
      provider === "claude"
        ? config.get<string>("claudeModel") || "claude-sonnet-4-5"
        : config.get<string>("openaiModel") || "gpt-4o-mini";

    this.postMessage({
      type: "modelInfo",
      provider,
      model,
    });
  }

  /**
   * Send user message to webview
   */
  public sendUserMessage(text: string): void {
    this.postMessage({
      type: "userMessage",
      text,
    });
  }

  /**
   * Signal the start of an AI message stream
   */
  public sendAiMessageStart(): void {
    this.postMessage({
      type: "aiMessageStart",
    });
  }

  /**
   * Send a token from the AI response stream
   */
  public sendAiMessageToken(token: string): void {
    this.postMessage({
      type: "aiMessageToken",
      token,
    });
  }

  /**
   * Signal the end of an AI message stream
   */
  public sendAiMessageEnd(): void {
    this.postMessage({
      type: "aiMessageEnd",
    });
  }

  /**
   * Send an error message to the webview
   */
  public sendError(errorMessage: string): void {
    this.postMessage({
      type: "error",
      text: errorMessage,
    });
  }

  /**
   * Send processing stopped message to the webview
   */
  public sendProcessingStopped(): void {
    this.postMessage({
      type: "processingStopped",
    });
  }

  /**
   * Clear the chat display
   */
  public clearChat(): void {
    this.postMessage({
      type: "clearChat",
    });
  }

  /**
   * Send terminal list to the webview
   */
  public sendTerminalList(
    terminals: Array<{
      id: string;
      name: string;
      createdAt: Date;
      lastCommand?: string;
    }>
  ): void {
    this.postMessage({
      type: "terminalList",
      terminals,
    });
  }

  /**
   * Send a confirmation request to the webview
   */
  public sendConfirmationRequest(data: {
    id: string;
    title: string;
    message: string;
    code?: string;
    actions: Array<{
      label: string;
      value: string;
      style?: "primary" | "danger" | "secondary";
    }>;
  }): void {
    this.postMessage({
      type: "confirmationRequest",
      data,
    });
  }
}
