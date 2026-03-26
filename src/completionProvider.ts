import * as vscode from "vscode";
import { aiService } from "./aiService";

export class AICompletionProvider
  implements vscode.InlineCompletionItemProvider
{
  private lastTriggerTime = 0;
  private debounceTimer: NodeJS.Timeout | null = null;

  async provideInlineCompletionItems(
    document: vscode.TextDocument,
    position: vscode.Position,
    context: vscode.InlineCompletionContext,
    token: vscode.CancellationToken
  ): Promise<vscode.InlineCompletionItem[] | null> {
    // Check if inline completion is enabled
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const enabled = config.get<boolean>("enableInlineCompletion");

    if (!enabled) {
      return null;
    }

    // Only trigger on typing, not on explicit invocation for now
    if (context.triggerKind !== vscode.InlineCompletionTriggerKind.Automatic) {
      return null;
    }

    // Debounce: Wait for user to stop typing
    const delay = config.get<number>("completionDelay") || 500;
    const now = Date.now();

    if (now - this.lastTriggerTime < delay) {
      return null;
    }

    this.lastTriggerTime = now;

    try {
      // Get context: current line and a few lines before
      const currentLine = document.lineAt(position.line).text;
      const linesBefore = Math.max(0, position.line - 10);
      const contextRange = new vscode.Range(
        new vscode.Position(linesBefore, 0),
        position
      );
      const context = document.getText(contextRange);

      // Don't trigger if line is empty or just whitespace
      if (currentLine.trim().length === 0) {
        return null;
      }

      // Get file extension for language context
      const languageId = document.languageId;
      const fileName = document.fileName;

      const prompt = `Continue this ${languageId} code naturally. Provide only the completion, no explanations:\n\n${context}`;

      // Get AI completion
      const completion = await aiService.getCompletion(prompt);

      if (!completion || token.isCancellationRequested) {
        return null;
      }

      // Clean up the completion
      const cleanedCompletion = this.cleanCompletion(completion, currentLine);

      if (!cleanedCompletion) {
        return null;
      }

      return [
        new vscode.InlineCompletionItem(
          cleanedCompletion,
          new vscode.Range(position, position)
        ),
      ];
    } catch (error) {
      console.error("Completion error:", error);
      return null;
    }
  }

  private cleanCompletion(completion: string, currentLine: string): string {
    // Remove markdown code blocks if present
    let cleaned = completion.replace(/```[\w]*\n?/g, "").trim();

    // Remove any leading duplicate of what's already on the line
    const trimmedLine = currentLine.trim();
    if (cleaned.startsWith(trimmedLine)) {
      cleaned = cleaned.substring(trimmedLine.length);
    }

    // Take only the first line if multiple lines are returned (for inline)
    // You can adjust this to support multi-line completions
    const lines = cleaned.split("\n");
    if (lines.length > 3) {
      cleaned = lines.slice(0, 3).join("\n");
    }

    return cleaned;
  }

  async generateCodeAtCursor(
    editor: vscode.TextEditor,
    prompt: string
  ): Promise<void> {
    const document = editor.document;
    const position = editor.selection.active;

    // Get more context for code generation
    const linesBefore = Math.max(0, position.line - 20);
    const linesAfter = Math.min(document.lineCount - 1, position.line + 5);

    const beforeRange = new vscode.Range(
      new vscode.Position(linesBefore, 0),
      position
    );
    const afterRange = new vscode.Range(
      position,
      new vscode.Position(linesAfter, document.lineAt(linesAfter).text.length)
    );

    const beforeContext = document.getText(beforeRange);
    const afterContext = document.getText(afterRange);

    const fullPrompt = `Language: ${document.languageId}\n\nCode before:\n${beforeContext}\n\nCode after:\n${afterContext}\n\nTask: ${prompt}\n\nGenerate the code to insert at the cursor position. Return only the code, no explanations.`;

    try {
      vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: "Generating code...",
          cancellable: false,
        },
        async () => {
          const completion = await aiService.getCompletion(fullPrompt);

          // Clean up code blocks
          let cleanedCode = completion.replace(/```[\w]*\n?/g, "").trim();

          // Insert the generated code
          await editor.edit((editBuilder) => {
            editBuilder.insert(position, cleanedCode);
          });
        }
      );
    } catch (error: any) {
      vscode.window.showErrorMessage(
        `Code generation failed: ${error.message}`
      );
    }
  }
}
