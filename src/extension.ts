import * as vscode from "vscode";
import { AICompletionProvider } from "./completionProvider";
import { ChatViewProvider } from "./chat";
import { TerminalManager } from "./terminal/TerminalManager";
import { ToolExecutor } from "./tools/ToolExecutor";
import { aiService } from "./aiService";

export function activate(context: vscode.ExtensionContext) {
  console.log("AI Code Assistant is now active!");

  // Initialize terminal manager
  const terminalManager = new TerminalManager();

  // Check for API keys
  const config = vscode.workspace.getConfiguration("aiAssistant");
  const provider = config.get<string>("provider") || "openai";
  const openaiKey = config.get<string>("openaiApiKey");
  const claudeKey = config.get<string>("claudeApiKey");
  const geminiKey = config.get<string>("geminiApiKey");

  // Check if the active provider has an API key
  if (provider === "openai" && !openaiKey) {
    vscode.window
      .showWarningMessage(
        "AHC Assistant: Please set your OpenAI API key in settings",
        "Open Settings"
      )
      .then((selection) => {
        if (selection === "Open Settings") {
          vscode.commands.executeCommand(
            "workbench.action.openSettings",
            "aiAssistant.openaiApiKey"
          );
        }
      });
  } else if (provider === "claude" && !claudeKey) {
    vscode.window
      .showWarningMessage(
        "AHC Assistant: Please set your Claude API key in settings",
        "Open Settings"
      )
      .then((selection) => {
        if (selection === "Open Settings") {
          vscode.commands.executeCommand(
            "workbench.action.openSettings",
            "aiAssistant.claudeApiKey"
          );
        }
      });
  } else if ((provider === "gemini" || provider === "google") && !geminiKey) {
    vscode.window
      .showWarningMessage(
        "AHC Assistant: Please set your Gemini API key in settings",
        "Open Settings"
      )
      .then((selection) => {
        if (selection === "Open Settings") {
          vscode.commands.executeCommand(
            "workbench.action.openSettings",
            "aiAssistant.geminiApiKey"
          );
        }
      });
  }

  // Register inline completion provider
  const completionProvider = new AICompletionProvider();
  const completionDisposable =
    vscode.languages.registerInlineCompletionItemProvider(
      { pattern: "**" },
      completionProvider
    );

  // Register chat view provider with terminal manager
  const chatProvider = new ChatViewProvider(
    context.extensionUri,
    terminalManager
  );
  const chatViewDisposable = vscode.window.registerWebviewViewProvider(
    "ai-assistant.chatView",
    chatProvider,
    {
      webviewOptions: {
        retainContextWhenHidden: true,
      },
    }
  );

  // Initialize tool executor with terminal manager
  const toolExecutor = new ToolExecutor(terminalManager);
  toolExecutor.setChatViewProvider(chatProvider);

  // Set the tool executor and chat logger on aiService
  aiService.setToolExecutor(toolExecutor);
  aiService.setChatLogger(chatProvider.getChatLogger());

  // Register commands
  const openChatCommand = vscode.commands.registerCommand(
    "ai-assistant.openChat",
    () => {
      vscode.commands.executeCommand("ai-assistant.chatView.focus");
    }
  );

  const toggleCompletionCommand = vscode.commands.registerCommand(
    "ai-assistant.toggleInlineCompletion",
    () => {
      const currentValue = config.get<boolean>("enableInlineCompletion");
      config.update(
        "enableInlineCompletion",
        !currentValue,
        vscode.ConfigurationTarget.Global
      );
      vscode.window.showInformationMessage(
        `Inline completion ${!currentValue ? "enabled" : "disabled"}`
      );
    }
  );

  const generateCodeCommand = vscode.commands.registerCommand(
    "ai-assistant.generateCode",
    async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showErrorMessage("No active editor");
        return;
      }

      const selection = editor.selection;
      const selectedText = editor.document.getText(selection);

      const prompt = await vscode.window.showInputBox({
        prompt: "What code would you like to generate?",
        placeHolder: 'e.g., "Create a function to sort an array"',
        value: selectedText ? `Modify: ${selectedText}` : "",
      });

      if (!prompt) {
        return;
      }

      await completionProvider.generateCodeAtCursor(editor, prompt);
    }
  );

  const switchProviderCommand = vscode.commands.registerCommand(
    "ai-assistant.switchProvider",
    async () => {
      const config = vscode.workspace.getConfiguration("aiAssistant");
      const currentProvider = config.get<string>("provider") || "openai";

      const provider = await vscode.window.showQuickPick(
        [
          {
            label: "OpenAI",
            description: "GPT-4, GPT-4o-mini, GPT-3.5",
            value: "openai",
          },
          {
            label: "Claude",
            description: "Claude 3.5 Sonnet, Haiku (Agentic capabilities)",
            value: "claude",
          },
          {
            label: "Gemini",
            description: "Gemini 1.5 Pro, Flash (Large context support)",
            value: "gemini",
          },
        ],
        {
          placeHolder: `Current: ${currentProvider}`,
          title: "Select AI Provider",
        }
      );

      if (provider) {
        await config.update(
          "provider",
          provider.value,
          vscode.ConfigurationTarget.Global
        );
        vscode.window.showInformationMessage(
          `Switched to ${provider.label}. Reload to apply changes.`
        );
      }
    }
  );

  context.subscriptions.push(
    completionDisposable,
    chatViewDisposable,
    openChatCommand,
    toggleCompletionCommand,
    generateCodeCommand,
    switchProviderCommand,
    {
      dispose: () => {
        chatProvider.dispose();
      },
    }
  );
}

export function deactivate() {}
