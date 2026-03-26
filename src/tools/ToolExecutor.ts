import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";
import { exec } from "child_process";
import { promisify } from "util";
import { TerminalManager, TrackedTerminal } from "../terminal/TerminalManager";
import { ChatViewProvider } from "../chat/ChatViewProvider";
import { DiffGenerator } from "./DiffGenerator";
import { MorphService } from "./MorphService";
import * as Diff from "diff";

const execAsync = promisify(exec);

export interface Tool {
  name: string;
  description: string;
  input_schema: any;
}

export interface ToolResult {
  success: boolean;
  output?: string;
  error?: string;
  workingDirectory?: string; // Where the command was executed
}

export class ToolExecutor {
  private workspaceRoot: string | undefined;
  private terminalManager: TerminalManager;
  private chatViewProvider: ChatViewProvider | undefined;
  private morphService: MorphService;
  // Track repeated apply_diff failures to guide retries and fallback
  private applyDiffFailureCount: number = 0;

  constructor(terminalManager: TerminalManager) {
    this.workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    this.terminalManager = terminalManager;
    this.morphService = new MorphService();
  }

  /**
   * Set the chat view provider for confirmation dialogs
   */
  public setChatViewProvider(provider: ChatViewProvider): void {
    this.chatViewProvider = provider;
  }

  private getOrCreateTerminal(): TrackedTerminal {
    return this.terminalManager.getOrCreateTerminal(
      "AHC Assistant",
      this.workspaceRoot
    );
  }

  /**
   * Get the appropriate shell based on platform and command context
   * On Windows: Use ComSpec environment variable or let Node.js choose default
   * On macOS/Linux: Use bash
   */
  private getShell(): string | undefined {
    const platform = process.platform;

    // Windows - Use ComSpec (points to cmd.exe) or let Node.js use default shell
    // ComSpec is always set on Windows and points to the correct cmd.exe location
    if (platform === "win32") {
      // Return undefined to let Node.js use the default shell (most reliable on Windows)
      // This automatically uses cmd.exe with full PATH access
      return undefined;
    }

    // macOS and Linux
    return "/bin/bash";
  }

  /**
   * Adapt command syntax for the target shell
   */
  private adaptCommandForShell(command: string, shell: string | undefined): string {
    // If shell is undefined (Windows default), assume cmd.exe behavior
    if (!shell || shell.includes("cmd.exe") || shell.includes("cmd")) {
      // cmd.exe supports && for command chaining, so keep it as-is
      // cmd.exe also supports echo, npm, npx, node directly

      // Handle 'yes |' pattern - not supported in cmd.exe
      if (command.startsWith("yes | ")) {
        // Remove 'yes |' prefix as cmd.exe commands don't need it
        command = command.replace(/^yes \| /, "");
      }

      // cmd.exe works with && natively, no changes needed
    }

    return command;
  }

  /**
   * Handle interactive command by piping input responses
   * Returns modified command that pipes inputs to avoid hanging on prompts
   */
  private handleInteractiveCommand(command: string, inputResponses: string[]): string {
    if (!inputResponses || inputResponses.length === 0) {
      console.warn("Interactive command requested but no input responses provided");
      return command;
    }

    // Create input string by joining responses with newlines
    const inputString = inputResponses.join("\n");

    // Use printf/echo to pipe inputs to the command
    // This works cross-platform (Windows cmd, bash, etc.)
    const platform = process.platform;

    if (platform === "win32") {
      // Windows: use echo for each line
      const echoCommands = inputResponses.map(resp => `echo ${resp}`).join(" & ");
      return `(${echoCommands}) | ${command}`;
    } else {
      // Unix-like: use printf with \n
      return `printf "${inputString}\\n" | ${command}`;
    }
  }

  /**
   * Log terminal output to logs/prompt folder as markdown
   */
  private async logTerminalOutput(
    command: string,
    output: string,
    error: string,
    workingDir: string
  ): Promise<void> {
    try {
      // This method is no longer used directly - terminal logging is now integrated with ChatLogger
      // Terminal command execution results are logged via ToolCallHandler.executeAndFormat
      // which calls ChatLogger.updateConversationLogWithTool
      console.log("Terminal output logging skipped - using ChatLogger integration");
    } catch (logError: any) {
      console.error("Failed to write terminal log:", logError);
    }
  }

  /**
   * Get enhanced environment with common Node.js paths
   * Works across Windows, macOS, and Linux
   */
  private getEnhancedEnvironment(): Record<string, string> {
    // Get base environment and filter out undefined values
    const baseEnv: Record<string, string> = {};
    Object.entries(process.env).forEach(([key, value]) => {
      if (value !== undefined) {
        baseEnv[key] = value;
      }
    });

    const platform = process.platform;
    const isWindows = platform === "win32";

    // Platform-specific PATH separator
    const pathSeparator = isWindows ? ";" : ":";

    // Get current PATH
    const currentPath = baseEnv.PATH || "";
    const pathParts = currentPath.split(pathSeparator).filter((p) => p);

    let nodePaths: string[] = [];

    if (isWindows) {
      // Windows: Common Node.js installation paths
      nodePaths = [
        "C:\\Program Files\\nodejs", // Standard installation
        "C:\\Program Files (x86)\\nodejs", // 32-bit installation
        "C:\\nvm4w\\nodejs", // nvm-windows current version
        process.env.NVM_HOME || "", // nvm-windows home
        process.env.NVM_SYMLINK || "", // nvm-windows symlink
        process.env.APPDATA ? `${process.env.APPDATA}\\npm` : "", // npm global
        process.env.ProgramFiles ? `${process.env.ProgramFiles}\\nodejs` : "",
        process.env["ProgramFiles(x86)"]
          ? `${process.env["ProgramFiles(x86)"]}\\nodejs`
          : "",
      ].filter((p) => p); // Remove empty strings
    } else {
      // macOS and Linux: Common Node.js installation paths
      nodePaths = [
        "/usr/local/bin",
        "/usr/bin",
        "/opt/homebrew/bin", // macOS Homebrew
        "/home/linuxbrew/.linuxbrew/bin", // Linux Homebrew
        "/usr/local/share/npm/bin", // npm global
        "/usr/local/lib/node_modules/.bin", // npm global bin
        process.env.HOME ? `${process.env.HOME}/.nvm/current/bin` : "", // nvm
        process.env.HOME ? `${process.env.HOME}/.npm-global/bin` : "", // npm global custom
      ].filter((p) => p);
    }

    // Add Node.js paths that aren't already in PATH
    const enhancedPathParts = [...nodePaths, ...pathParts];
    const uniquePathParts = [...new Set(enhancedPathParts)]; // Remove duplicates

    baseEnv.PATH = uniquePathParts.join(pathSeparator);

    // Set npm config for Unix-like systems
    if (!isWindows) {
      baseEnv.npm_config_prefix = "/usr/local";
    }

    // Add common environment variables that might be missing
    if (!baseEnv.NODE_ENV) {
      baseEnv.NODE_ENV = "development";
    }

    console.log("Enhanced PATH:", baseEnv.PATH);
    console.log("Enhanced environment keys:", Object.keys(baseEnv).length);
    console.log("Node.js paths added to PATH");
    if (!isWindows) {
      console.log("npm_config_prefix set to:", baseEnv.npm_config_prefix);
    }

    return baseEnv;
  }

  getAvailableTools(): Tool[] {
    return [
      {
        name: "execute_command",
        description:
          "Execute a shell command in the workspace directory. Use this to run npm install, create folders with mkdir, delete files/directories with rm/rmdir, or any other terminal commands.\n\n" +
          "⚠️ INTERACTIVE COMMANDS:\n" +
          "If the command requires user input (interactive prompts), you MUST provide:\n" +
          "1. Set 'requiresInput' to true\n" +
          "2. Provide 'inputResponses' array with answers to expected prompts\n\n" +
          "Examples of interactive commands:\n" +
          "- 'npx prisma migrate dev' → needs migration name\n" +
          "- 'git commit' (without -m) → needs commit message\n" +
          "- 'npm init' (without -y) → needs package info\n\n" +
          "For interactive commands, analyze what input is needed and provide it upfront to avoid hanging.",
        input_schema: {
          type: "object",
          properties: {
            command: {
              type: "string",
              description:
                "The shell command to execute (e.g., 'npm install', 'mkdir backend', 'rm -rf dirname')",
            },
            cwd: {
              type: "string",
              description:
                "Optional working directory (relative to workspace root)",
            },
            requiresInput: {
              type: "boolean",
              description:
                "Set to true if this command requires interactive input (prompts for user response). Default: false",
            },
            inputResponses: {
              type: "array",
              description:
                "Array of responses to provide to interactive prompts, in order. Each response will be sent when the command prompts for input.",
              items: {
                type: "string"
              }
            },
          },
          required: ["command"],
        },
      },
      {
        name: "create_file",
        description:
          "Create a new file or update an existing file with specified content at a given path in the workspace.\n\n" +
          "🚨 CRITICAL REQUIREMENT: You MUST provide BOTH 'path' AND 'content' parameters. You CANNOT call this tool with only the path - it will ALWAYS fail.\n\n" +
          "For UPDATING existing files:\n" +
          "1. First, use read_file to read the current file content\n" +
          "2. Modify the content in your memory (add/remove/change lines)\n" +
          "3. Call create_file with BOTH parameters:\n" +
          "   {\n" +
          '     "path": "path/to/file.ts",\n' +
          '     "content": "[THE ENTIRE MODIFIED FILE - ALL LINES, NOT JUST CHANGES]"\n' +
          "   }\n\n" +
          "The 'content' parameter MUST contain the COMPLETE file content, even if the file is 1000+ lines. " +
          "You cannot provide partial updates or omit the content parameter - the tool will reject it.\n\n" +
          "Example for updating prisma/schema.prisma:\n" +
          '1. read_file with path: "prisma/schema.prisma"\n' +
          "2. Modify the User model to add: isManager Boolean @default(false)\n" +
          "3. create_file with path AND the complete modified schema (all 577 lines)",
        input_schema: {
          type: "object",
          properties: {
            path: {
              type: "string",
              description:
                "File path relative to workspace root (e.g., 'backend/src/app.ts') or absolute path",
            },
            content: {
              type: "string",
              description:
                "🚨 REQUIRED: Complete content to write to the file. This MUST be the full file content, not a partial update. " +
                "If updating an existing file, you MUST read it first with read_file, modify it, then provide the COMPLETE modified content here. " +
                "Even for large files (1000+ lines), you MUST include all lines in this parameter. " +
                "This parameter is MANDATORY - calling create_file without it will always fail.",
            },
          },
          required: ["path", "content"],
        },
      },
      {
        name: "read_file",
        description: "Read the contents of a file in the workspace.",
        input_schema: {
          type: "object",
          properties: {
            path: {
              type: "string",
              description:
                "File path relative to workspace root or absolute path",
            },
          },
          required: ["path"],
        },
      },
      {
        name: "list_directory",
        description:
          "List files and directories in a path with intelligent project analysis.\n\n" +
          "This tool returns directory contents AND analyzes project markers to help you:\n" +
          "- Identify project type by examining configuration files\n" +
          "- Detect frameworks and dependencies\n" +
          "- Understand which commands are appropriate for this directory\n\n" +
          "IMPORTANT: Always use this tool to understand a project before running commands!\n" +
          "The analysis helps you choose the correct commands (npm vs yarn, pip vs poetry, etc.)",
        input_schema: {
          type: "object",
          properties: {
            path: {
              type: "string",
              description:
                "Directory path relative to workspace root (empty string for root) or absolute path",
            },
          },
          required: ["path"],
        },
      },
      {
        name: "kill_port",
        description:
          "Kill any process running on a specific port. Useful when you get 'EADDRINUSE' errors.",
        input_schema: {
          type: "object",
          properties: {
            port: {
              type: "number",
              description: "The port number to free up (e.g., 3000, 8080)",
            },
          },
          required: ["port"],
        },
      },
      {
        name: "apply_diff",
        description:
          "Apply unified diff format changes to one or more files. Use this for targeted edits instead of create_file to save tokens.\n\n" +
          "Format: Standard unified diff (git diff format)\n" +
          "Example:\n" +
          "--- a/file.ts\n" +
          "+++ b/file.ts\n" +
          "@@ -10,3 +10,4 @@\n" +
          "   existing line\n" +
          "+ new line\n" +
          "   more existing\n\n" +
          "For large changes (>50 lines) or new files, use create_file instead.",
        input_schema: {
          type: "object",
          properties: {
            diff: {
              type: "string",
              description:
                "Unified diff string containing one or more file changes",
            },
          },
          required: ["diff"],
        },
      },
      {
        name: "morph_edit_file",
        description:
          "Use Morph API to intelligently edit a file based on natural language instructions. " +
          "This is an AI-powered alternative to apply_diff that understands context better.\n\n" +
          "⚠️ IMPORTANT: This tool requires the Morph API key to be configured in settings.\n" +
          "When to use:\n" +
          "- Complex refactoring that's hard to express as a diff\n" +
          "- Natural language instructions like 'add error handling' or 'optimize this function'\n" +
          "- When you want AI to understand the broader context of changes\n\n" +
          "How it works:\n" +
          "1. Reads the current file content\n" +
          "2. Sends instructions to Morph API\n" +
          "3. Receives AI-edited content\n" +
          "4. Applies changes to the file\n\n" +
          "Note: User will be asked to confirm before applying changes.",
        input_schema: {
          type: "object",
          properties: {
            path: {
              type: "string",
              description:
                "File path relative to workspace root or absolute path",
            },
            instructions: {
              type: "string",
              description:
                "Natural language instructions for how to modify the file. " +
                "Be specific about what changes to make. " +
                "Example: 'Add error handling to the fetchData function' or " +
                "'Refactor the User class to use TypeScript interfaces'",
            },
          },
          required: ["path", "instructions"],
        },
      },
    ];
  }

  async executeTool(toolName: string, toolInput: any): Promise<ToolResult> {
    if (!this.workspaceRoot) {
      return {
        success: false,
        error: "No workspace folder open. Please open a folder first.",
      };
    }

    try {
      switch (toolName) {
        case "execute_command":
          return await this.executeCommand(
            toolInput.command,
            toolInput.cwd,
            toolInput.requiresInput,
            toolInput.inputResponses
          );

        case "create_file":
          // Debug logging
          console.log("=== create_file tool call ===");
          console.log("Path:", toolInput.path);
          console.log(
            "Content provided:",
            toolInput.content !== undefined && toolInput.content !== null
          );
          console.log("Content type:", typeof toolInput.content);
          console.log("Content length:", toolInput.content?.length || 0);
          console.log("All input keys:", Object.keys(toolInput || {}));
          console.log("============================");

          if (!toolInput.path) {
            return {
              success: false,
              error:
                "Missing required parameter: 'path'. Please provide the file path where you want to create the file.",
              workingDirectory: this.workspaceRoot,
            };
          }
          if (toolInput.content === undefined || toolInput.content === null) {
            // Enhanced error message with more context
            const errorMsg = `CRITICAL ERROR: Missing required parameter 'content'. 

The create_file tool requires BOTH parameters:
- 'path': "${toolInput.path || "unknown"}"
- 'content': [THE COMPLETE FILE CONTENT - MISSING!]

You called create_file with only the path. This will NOT work.

REQUIRED STEPS TO FIX:
1. Use read_file tool to read "${toolInput.path}" and get its current content
2. Modify the content to add your changes (e.g., add isManager field to User model)
3. Call create_file again with BOTH parameters:
   {
     "path": "${toolInput.path}",
     "content": "[THE ENTIRE MODIFIED FILE CONTENT HERE - ALL LINES, NOT JUST CHANGES]"
   }

The 'content' parameter must contain the COMPLETE file content, not partial updates.
Even for large files, you must include the full content in the 'content' parameter.`;

            console.error("create_file called without content parameter!");
            console.error(
              "Tool input received:",
              JSON.stringify(toolInput, null, 2)
            );

            return {
              success: false,
              error: errorMsg,
              workingDirectory: this.workspaceRoot,
            };
          }

          // Additional check for empty content
          if (
            typeof toolInput.content === "string" &&
            toolInput.content.trim().length === 0
          ) {
            return {
              success: false,
              error: `The 'content' parameter cannot be empty. You provided an empty string for "${toolInput.path}". You must include the complete file content.`,
              workingDirectory: this.workspaceRoot,
            };
          }

          return await this.createFile(toolInput.path, toolInput.content);

        case "read_file":
          return await this.readFile(toolInput.path);

        case "list_directory":
          return await this.listDirectory(toolInput.path);

        case "kill_port":
          return await this.killPort(toolInput.port);

        case "apply_diff":
          if (!toolInput.diff) {
            return {
              success: false,
              error:
                "Missing required parameter: 'diff'. Please provide a unified diff string.",
            };
          }
          return await this.applyDiff(toolInput.diff);

        case "morph_edit_file":
          if (!toolInput.path) {
            return {
              success: false,
              error:
                "Missing required parameter: 'path'. Please provide the file path.",
            };
          }
          if (!toolInput.instructions) {
            return {
              success: false,
              error:
                "Missing required parameter: 'instructions'. Please provide instructions for how to modify the file.",
            };
          }
          return await this.morphEditFile(toolInput.path, toolInput.instructions);

        default:
          return {
            success: false,
            error: `Unknown tool: ${toolName}`,
          };
      }
    } catch (error: any) {
      return {
        success: false,
        error: error.message || "Unknown error occurred",
      };
    }
  }

  /**
   * Check if a command is a long-running server command
   */
  private isLongRunningCommand(command: string): boolean {
    const longRunningPatterns = [
      /npm\s+(start|run\s+.*(start|dev|serve|watch)|serve|dev|watch)/i,
      /ng\s+serve/i,
      /yarn\s+(start|dev|serve)/i,
      /pnpm\s+(start|dev|serve)/i,
      /node\s+.*server/i,
      /python\s+.*server/i,
      /rails\s+server/i,
      /php\s+-S/i,
      /go\s+run.*main/i,
      /cargo\s+run/i,
    ];
    return longRunningPatterns.some((pattern) => pattern.test(command));
  }

  /**
   * Extract URLs from text output
   */
  private extractUrls(text: string): string[] {
    // Match URLs in various formats:
    // - http://localhost:4200/
    // - http://localhost:4200
    // - Local: http://localhost:4200/
    // - ➜  Local:   http://localhost:4200/
    const urlPattern = /https?:\/\/[^\s\)]+/g;
    const matches = text.match(urlPattern);
    if (!matches) {
      return [];
    }
    // Clean up URLs (remove trailing punctuation that might have been captured)
    const cleaned = matches.map((url) => url.replace(/[.,;:!?]+$/, ""));
    return [...new Set(cleaned)];
  }

  private async executeCommand(
    command: string,
    cwd?: string,
    requiresInput?: boolean,
    inputResponses?: string[]
  ): Promise<ToolResult> {
    // Handle interactive commands if specified by LLM
    let executionCommand = command;

    if (requiresInput && inputResponses && inputResponses.length > 0) {
      executionCommand = this.handleInteractiveCommand(command, inputResponses);
      console.log(`Interactive command handling:`);
      console.log(`  Original: ${command}`);
      console.log(`  Modified: ${executionCommand}`);
      console.log(`  Input responses: ${inputResponses.join(", ")}`);
    }

    // Resolve working directory
    const workingDir = cwd
      ? path.join(this.workspaceRoot!, cwd)
      : this.workspaceRoot!;

    // Create directory if it doesn't exist
    if (cwd && !fs.existsSync(workingDir)) {
      try {
        fs.mkdirSync(workingDir, { recursive: true });
      } catch (error: any) {
        return {
          success: false,
          error: `Failed to create directory '${cwd}': ${error.message}`,
        };
      }
    }

    // Show confirmation dialog via chat interface if available
    const cwdInfo = cwd
      ? `Working directory: ${cwd}`
      : "Working directory: workspace root";

    let confirmed = false;
    if (this.chatViewProvider) {
      try {
        const response = await this.chatViewProvider.requestConfirmation(
          "Execute Command",
          cwdInfo,
          command,
          [
            { label: "Execute", value: "execute", style: "primary" },
            { label: "Cancel", value: "cancel" },
          ]
        );
        confirmed = response === "execute";
        console.log(`User confirmation response: ${response}`);
      } catch (error: any) {
        console.error("Failed to get user confirmation:", error);
        // Fallback to modal dialog
        const confirmation = await vscode.window.showWarningMessage(
          `Execute command:\n\n\`${command}\`\n\n${cwdInfo}`,
          { modal: true },
          "Execute",
          "Cancel"
        );
        confirmed = confirmation === "Execute";
      }
    } else {
      // Fallback to modal dialog if chat provider not available
      const confirmation = await vscode.window.showWarningMessage(
        `Execute command:\n\n\`${command}\`\n\n${cwdInfo}`,
        { modal: true },
        "Execute",
        "Cancel"
      );
      confirmed = confirmation === "Execute";
    }

    if (!confirmed) {
      console.log("Command execution was NOT confirmed by user");
      return {
        success: false,
        error: "Command execution cancelled by user. The command was NOT executed.",
      };
    }

    console.log("Command execution confirmed by user, proceeding...");

    // Get or create terminal and show it
    const trackedTerminal = this.getOrCreateTerminal();
    const terminal = trackedTerminal.terminal;

    // Show terminal and give it focus (false = don't preserve focus, give it focus)
    terminal.show(false);

    // Ensure terminal panel is visible by focusing it
    // Small delay to ensure terminal panel is ready before sending commands
    await new Promise((resolve) => setTimeout(resolve, 100));

    // Write header to terminal
    this.terminalManager.writeLineToTerminal(trackedTerminal.id, "");
    this.terminalManager.writeLineToTerminal(
      trackedTerminal.id,
      "🤖 AHC Assistant executing command..."
    );
    if (cwd) {
      this.terminalManager.writeLineToTerminal(
        trackedTerminal.id,
        `📁 Working directory: ${cwd}`
      );
    }
    this.terminalManager.writeLineToTerminal(
      trackedTerminal.id,
      `▶ ${executionCommand}`
    );
    this.terminalManager.writeLineToTerminal(trackedTerminal.id, "");

    // Check if this is a long-running command
    const isLongRunning = this.isLongRunningCommand(executionCommand);

    // Build the actual command to execute
    const fullCommand = executionCommand;

    // For long-running commands, ensure terminal stays visible
    if (isLongRunning) {
      // Show terminal again after a brief moment to ensure it's visible
      setTimeout(() => {
        terminal.show(false);
      }, 500);
    }

    // For long-running commands, return immediately after starting
    if (isLongRunning) {
      // Try to capture initial output with a timeout to detect URLs
      const enhancedEnv = this.getEnhancedEnvironment();
      const shell = this.getShell();
      const adaptedCommand = this.adaptCommandForShell(fullCommand, shell);
      let initialOutput = "";
      let detectedUrls: string[] = [];

      // Execute the full command in the background using exec
      const capturePromise = (async () => {
        try {
          const execResult = await execAsync(adaptedCommand, {
            cwd: workingDir,
            env: enhancedEnv,
            shell: shell,
            maxBuffer: 1024 * 1024 * 10,
          });
          initialOutput = execResult.stdout || execResult.stderr || "";

          // Write output to terminal
          if (execResult.stdout) {
            this.terminalManager.writeToTerminal(trackedTerminal.id, execResult.stdout);
          }
          if (execResult.stderr) {
            this.terminalManager.writeToTerminal(trackedTerminal.id, execResult.stderr);
          }
        } catch (error: any) {
          // For long-running commands, errors are expected when timeout occurs
          initialOutput = error.stdout || error.stderr || "";

          // Write partial output to terminal
          if (error.stdout) {
            this.terminalManager.writeToTerminal(trackedTerminal.id, error.stdout);
          }
          if (error.stderr) {
            this.terminalManager.writeToTerminal(trackedTerminal.id, error.stderr);
          }
        }
      })();

      // Wait up to 10 seconds for initial output (enough to see server start messages)
      const timeoutPromise = new Promise<void>((resolve) => {
        setTimeout(() => resolve(), 10000);
      });

      await Promise.race([capturePromise, timeoutPromise]);

      // Extract URLs from initial output
      if (initialOutput) {
        detectedUrls = this.extractUrls(initialOutput);
      }

      // Build response message
      let outputMessage = `Working directory: ${cwd || "workspace root"}\n\n`;
      outputMessage += `🚀 Started long-running server command in terminal.\n`;
      outputMessage += `Command: ${executionCommand}\n`;
      outputMessage += `The server is running in the terminal - check the terminal output for details.\n\n`;

      if (initialOutput.trim()) {
        // Show first few lines of output
        const lines = initialOutput.split("\n").slice(0, 10).join("\n");
        outputMessage += `Initial output:\n${lines}\n\n`;
        console.log("Long-running command initial output captured:", lines);
      } else {
        console.warn("No initial output captured from long-running command");
        outputMessage += `⚠️ Note: No initial output captured. The command may still be starting.\n`;
        outputMessage += `Check the terminal for live output.\n\n`;
      }

      if (detectedUrls.length > 0) {
        outputMessage += `🌐 Detected URLs:\n`;
        detectedUrls.forEach((url) => {
          outputMessage += `  - ${url}\n`;
        });
        outputMessage += `\n💡 Tip: Click the URLs above or check the terminal for the server address.\n`;

        // Optionally open the first URL in browser
        if (detectedUrls.length > 0) {
          const firstUrl = detectedUrls[0];
          // Open URL in browser after a short delay to let server start
          setTimeout(() => {
            vscode.env.openExternal(vscode.Uri.parse(firstUrl)).then(
              () => {
                console.log(`Opened URL: ${firstUrl}`);
              },
              (err: any) => {
                console.log(`Failed to open URL ${firstUrl}:`, err);
              }
            );
          }, 2000);
        }
      }

      console.log("Long-running command started successfully");
      return {
        success: true,
        output: outputMessage,
        workingDirectory: workingDir,
      };
    }

    // For non-long-running commands, wait for completion as before
    try {
      // Try enhanced environment first
      const enhancedEnv = this.getEnhancedEnvironment();
      const shell = this.getShell();

      const adaptedCommand = this.adaptCommandForShell(fullCommand, shell);

      let execResult;
      try {
        execResult = await execAsync(adaptedCommand, {
          cwd: workingDir,
          env: enhancedEnv, // Use enhanced environment
          shell: shell,
          maxBuffer: 1024 * 1024 * 10, // 10MB buffer
        });
      } catch (error: any) {
        // If enhanced environment fails, try with explicit PATH
        console.log(
          "Enhanced environment failed, trying with explicit PATH..."
        );
        const fallbackEnv = {
          ...enhancedEnv,
          PATH:
            "/usr/local/bin:/usr/bin:/opt/homebrew/bin:/usr/local/share/npm/bin:/usr/local/lib/node_modules/.bin:" +
            (enhancedEnv.PATH || ""),
        };

        execResult = await execAsync(adaptedCommand, {
          cwd: workingDir,
          env: fallbackEnv,
          shell: shell,
          maxBuffer: 1024 * 1024 * 10,
        });
      }

      const { stdout, stderr } = execResult;

      // Write output to terminal
      if (stdout) {
        this.terminalManager.writeToTerminal(trackedTerminal.id, stdout);
      }
      if (stderr) {
        this.terminalManager.writeToTerminal(trackedTerminal.id, stderr);
      }

      // Write success indicator
      this.terminalManager.writeLineToTerminal(trackedTerminal.id, "");
      this.terminalManager.writeLineToTerminal(
        trackedTerminal.id,
        "✅ Command completed successfully"
      );
      this.terminalManager.writeLineToTerminal(trackedTerminal.id, "");

      const output =
        stdout.trim() || stderr.trim() || "Command executed successfully";

      console.log("Command executed successfully");
      console.log("STDOUT:", stdout.substring(0, 200));
      console.log("STDERR:", stderr.substring(0, 200));

      return {
        success: true,
        output: `Working directory: ${cwd || "workspace root"}\n\n${output}`,
        workingDirectory: workingDir,
      };
    } catch (error: any) {
      console.error("Command execution FAILED:", error.message);
      console.error("Error stdout:", error.stdout?.substring(0, 200));
      console.error("Error stderr:", error.stderr?.substring(0, 200));

      // Write error output to terminal
      if (error.stdout) {
        this.terminalManager.writeToTerminal(trackedTerminal.id, error.stdout);
      }
      if (error.stderr) {
        this.terminalManager.writeToTerminal(trackedTerminal.id, error.stderr);
      }

      // Write error indicator to terminal
      this.terminalManager.writeLineToTerminal(trackedTerminal.id, "");
      this.terminalManager.writeLineToTerminal(
        trackedTerminal.id,
        "❌ Command failed"
      );
      this.terminalManager.writeLineToTerminal(trackedTerminal.id, "");

      const errorOutput = [
        error.stdout?.trim(),
        error.stderr?.trim(),
        error.message,
      ]
        .filter(Boolean)
        .join("\n\n");

      // Log terminal output to logs folder (use executionCommand to show what actually ran)
      await this.logTerminalOutput(
        executionCommand,
        error.stdout || "",
        error.stderr || error.message || "",
        workingDir
      );

      return {
        success: false,
        error: `Command failed: ${errorOutput || "Unknown error"}`,
        workingDirectory: workingDir,
      };
    }
  }

  /**
   * Parse unified diff format and extract file changes
   */
  private parseUnifiedDiff(diffString: string): Array<{
    oldPath: string;
    newPath: string;
    hunks: Array<{
      oldStart: number;
      oldCount: number;
      newStart: number;
      newCount: number;
      lines: Array<{
        type: "context" | "deletion" | "addition";
        content: string;
      }>;
    }>;
  }> {
    const files: Array<{
      oldPath: string;
      newPath: string;
      hunks: Array<{
        oldStart: number;
        oldCount: number;
        newStart: number;
        newCount: number;
        lines: Array<{
          type: "context" | "deletion" | "addition";
          content: string;
        }>;
      }>;
    }> = [];

    const lines = diffString.split("\n");
    let i = 0;

    while (i < lines.length) {
      // Look for file header: --- a/path or --- /dev/null
      if (lines[i].startsWith("--- ")) {
        const oldPathMatch = lines[i].match(/^--- (?:a\/)?(.+)$/);
        if (!oldPathMatch) {
          i++;
          continue;
        }

        const oldPath = oldPathMatch[1] === "/dev/null" ? "" : oldPathMatch[1];

        // Next line should be +++ b/path
        i++;
        if (i >= lines.length || !lines[i].startsWith("+++ ")) {
          continue;
        }

        const newPathMatch = lines[i].match(/^\+\+\+ (?:b\/)?(.+)$/);
        if (!newPathMatch) {
          i++;
          continue;
        }

        const newPath = newPathMatch[1] === "/dev/null" ? "" : newPathMatch[1];
        const actualPath = newPath || oldPath; // Use new path if available, otherwise old path

        const hunks: Array<{
          oldStart: number;
          oldCount: number;
          newStart: number;
          newCount: number;
          lines: Array<{
            type: "context" | "deletion" | "addition";
            content: string;
          }>;
        }> = [];

        i++;
        // Parse hunks
        while (i < lines.length && !lines[i].startsWith("--- ")) {
          // Look for hunk header: @@ -start,count +start,count @@
          const hunkMatch = lines[i].match(
            /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/
          );
          if (hunkMatch) {
            const oldStart = parseInt(hunkMatch[1], 10);
            const oldCount = parseInt(hunkMatch[2] || "1", 10);
            const newStart = parseInt(hunkMatch[3], 10);
            const newCount = parseInt(hunkMatch[4] || "1", 10);

            const hunkLines: Array<{
              type: "context" | "deletion" | "addition";
              content: string;
            }> = [];
            i++;

            // Parse hunk lines until next hunk or file header
            while (
              i < lines.length &&
              !lines[i].startsWith("@@ ") &&
              !lines[i].startsWith("--- ")
            ) {
              const line = lines[i];
              if (line.startsWith(" ")) {
                // Context line
                hunkLines.push({ type: "context", content: line.substring(1) });
              } else if (line.startsWith("-")) {
                // Deletion
                hunkLines.push({
                  type: "deletion",
                  content: line.substring(1),
                });
              } else if (line.startsWith("+")) {
                // Addition
                hunkLines.push({
                  type: "addition",
                  content: line.substring(1),
                });
              } else if (line.trim() === "") {
                // Empty line (context)
                hunkLines.push({ type: "context", content: "" });
              } else {
                // Unknown line format, skip
                break;
              }
              i++;
            }

            hunks.push({
              oldStart,
              oldCount,
              newStart,
              newCount,
              lines: hunkLines,
            });
          } else {
            i++;
          }
        }

        if (actualPath) {
          files.push({
            oldPath,
            newPath,
            hunks,
          });
        }
      } else {
        i++;
      }
    }

    return files;
  }

  /**
   * Apply unified diff to files using the 'diff' library
   * This provides more robust and reliable diff parsing and application
   */
  private async applyDiff(diffString: string): Promise<ToolResult> {
    if (!diffString || !diffString.trim()) {
      return {
        success: false,
        error:
          "Diff string is empty or invalid. Please provide a valid unified diff format.",
      };
    }

    console.log("=== apply_diff: Starting (using diff library) ===");
    console.log("Diff string length:", diffString.length);
    console.log("Diff preview (first 500 chars):", diffString.substring(0, 500));

    try {
      // Parse the unified diff using the diff library
      const parsedDiffs = Diff.parsePatch(diffString);

      console.log("Parsed diffs count:", parsedDiffs.length);
      if (parsedDiffs.length > 0) {
        parsedDiffs.forEach((patch, idx) => {
          console.log(`Patch ${idx}: oldFileName="${patch.oldFileName}", newFileName="${patch.newFileName}", hunks=${patch.hunks.length}`);
        });
      }

      if (parsedDiffs.length === 0) {
        return {
          success: false,
          error:
            "No valid file changes found in diff. Please check the diff format.\n\n" +
            "Expected format:\n" +
            "--- a/file.ts\n" +
            "+++ b/file.ts\n" +
            "@@ -10,3 +10,4 @@\n" +
            "   existing line\n" +
            "+ new line\n" +
            "   more existing",
        };
      }

      const results: string[] = [];
      let totalAdded = 0;
      let totalRemoved = 0;

      for (const patch of parsedDiffs) {
        // Get file path, removing a/ or b/ prefix if present
        const oldFileName = patch.oldFileName?.replace(/^[ab]\//, '');
        const newFileName = patch.newFileName?.replace(/^[ab]\//, '');
        const filePath = newFileName || oldFileName;

        if (!filePath) {
          results.push(`⚠️  Skipped: Invalid file path in diff`);
          continue;
        }

        // Resolve full path
        const fullPath = path.isAbsolute(filePath)
          ? filePath
          : path.join(this.workspaceRoot!, filePath);

        console.log(`Processing file: "${filePath}"`);
        console.log(`Full path: "${fullPath}"`);
        console.log(`Workspace root: "${this.workspaceRoot}"`);

        // Check if file exists
        const fileExists = fs.existsSync(fullPath);
        console.log(`File exists: ${fileExists}`);

        if (!fileExists) {
          console.error(`❌ File not found at: ${fullPath}`);
          console.error(`   Workspace root: ${this.workspaceRoot}`);
          console.error(`   Relative path: ${filePath}`);

          // Check if file might exist in parent directory
          const parentPath = path.join(this.workspaceRoot!, '..', filePath);
          const existsInParent = fs.existsSync(parentPath);
          if (existsInParent) {
            console.warn(`   ⚠️ File FOUND in parent directory: ${parentPath}`);
            console.warn(`   💡 Using parent directory path automatically`);
            // Return error with suggestion to use correct workspace
            return {
              success: false,
              error: `File not found at workspace path: ${fullPath}\n\n` +
                `However, the file EXISTS at: ${parentPath}\n\n` +
                `🔧 SOLUTION:\n` +
                `The issue is that your VSCode workspace is set to:\n` +
                `  ${this.workspaceRoot}\n\n` +
                `But the file you're trying to modify is in the parent directory:\n` +
                `  ${parentPath}\n\n` +
                `To fix this:\n` +
                `1. Close this VSCode window\n` +
                `2. Open VSCode with the parent folder: ${path.dirname(this.workspaceRoot!)}\n` +
                `3. Try the operation again\n\n` +
                `OR use an absolute path in the diff instead of a relative path.`
            };
          } else {
            // File doesn't exist anywhere - check if it's a new file creation
            if (oldFileName === '/dev/null' || !oldFileName) {
              console.log(`   Creating new file: ${filePath}`);
            } else {
              console.error(`   ❌ File not found in workspace or parent directory`);
              return {
                success: false,
                error: `File not found: ${filePath}. Cannot apply diff to non-existent file.`
              };
            }
          }
        }

        // Read current file content (or empty string for new files)
        let originalContent = "";
        if (fileExists) {
          originalContent = fs.readFileSync(fullPath, "utf-8");
        }

        console.log(`Original content length: ${originalContent.length} bytes`);

        // Apply the patch using the diff library
        const patchResult = Diff.applyPatch(originalContent, patch);

        if (patchResult === false) {
          console.error(`❌ Failed to apply patch to ${filePath}`);

          // Increment failure count and provide a structured retry/fallback plan
          this.applyDiffFailureCount += 1;
          const attempt = this.applyDiffFailureCount;
          const retryLimit = 3;

          if (attempt < retryLimit) {
            return {
              success: false,
              error:
                `apply_diff failed to match the current file content (attempt ${attempt}/${retryLimit}). ` +
                `Please re-run read_file to get fresh context and regenerate the diff with accurate surrounding lines (include 3-5 unchanged lines).`,
            };
          }

          // After repeated failures, suggest switching away from apply_diff
          const fallbackMsg =
            `apply_diff failed ${attempt} times. Please switch to 'morph_edit_file' with clear instructions ` +
            `or, if Morph is unavailable, use 'create_file' with the full updated file content.`;
          return {
            success: false,
            error: fallbackMsg,
          };
        }

        const newContent = patchResult as string;
        console.log(`Patched content length: ${newContent.length} bytes`);

        // Calculate statistics
        const oldLines = originalContent.split('\n');
        const newLines = newContent.split('\n');
        const fileAdded = Math.max(0, newLines.length - oldLines.length);
        const fileRemoved = Math.max(0, oldLines.length - newLines.length);

        totalAdded += fileAdded;
        totalRemoved += fileRemoved;

        console.log(`File changes: +${fileAdded} -${fileRemoved}`);

        // Create directory if needed
        const dir = path.dirname(fullPath);
        if (!fs.existsSync(dir)) {
          console.log(`Creating directory: ${dir}`);
          fs.mkdirSync(dir, { recursive: true });
        }

        // Write file
        console.log(`Writing file: ${fullPath}`);
        console.log(`New content length: ${newContent.length} bytes`);
        console.log(`New content preview (first 500 chars):`, newContent.substring(0, 500));

        try {
          fs.writeFileSync(fullPath, newContent, "utf-8");
          console.log(`✅ File written successfully`);

          // Verify file was written
          const verifyContent = fs.readFileSync(fullPath, "utf-8");
          console.log(`Verification: File size on disk: ${verifyContent.length} bytes`);
          if (verifyContent === newContent) {
            console.log(`✅ Verification passed: Content matches`);
          } else {
            console.error(`❌ Verification failed: Content mismatch!`);
            console.error(`Expected ${newContent.length} bytes, got ${verifyContent.length} bytes`);
          }
        } catch (writeError: any) {
          console.error(`❌ Failed to write file: ${writeError.message}`);
          throw writeError;
        }

        // Open file in editor
        try {
          const document = await vscode.workspace.openTextDocument(fullPath);
          await vscode.window.showTextDocument(document);
          console.log(`Opened file in editor`);
        } catch (error) {
          console.warn(`Could not open file in editor:`, error);
          // Ignore errors opening file
        }

        results.push(`✅ ${filePath}: +${fileAdded} -${fileRemoved}`);
      }

      // Reset failure counter on success
      this.applyDiffFailureCount = 0;

      return {
        success: true,
        output: `Applied diff to ${parsedDiffs.length} file(s):\n${results.join(
          "\n"
        )}\n\nTotal: +${totalAdded} -${totalRemoved}`,
      };
    } catch (error: any) {
      console.error(`❌ Error in applyDiff:`, error);
      return {
        success: false,
        error:
          `Failed to apply diff: ${error.message}\n\n` +
          "Please ensure the diff is in unified diff format (git diff format).\n" +
          "Example:\n" +
          "--- a/file.ts\n" +
          "+++ b/file.ts\n" +
          "@@ -10,3 +10,4 @@\n" +
          "   existing line\n" +
          "+ new line\n" +
          "   more existing",
      };
    }
  }

  private async createFile(
    filePath: string,
    content: string
  ): Promise<ToolResult> {
    // Validate content is provided
    if (content === undefined || content === null) {
      return {
        success: false,
        error:
          "Content parameter is required but was not provided. Cannot create file without content.",
        workingDirectory: this.workspaceRoot,
      };
    }

    // Handle both relative and absolute paths
    const fullPath = path.isAbsolute(filePath)
      ? filePath
      : path.join(this.workspaceRoot!, filePath);
    const dir = path.dirname(fullPath);

    // Check if file exists
    const fileExists = fs.existsSync(fullPath);
    const actionType = fileExists ? "overwrite" : "create";

    // Request user confirmation before making changes
    if (!this.chatViewProvider) {
      console.error("Chat provider not initialized for file creation confirmation");
      return {
        success: false,
        error: "Chat provider not initialized. Cannot request confirmation.",
        workingDirectory: this.workspaceRoot,
      };
    }

    let response: string;
    try {
      response = await this.chatViewProvider.requestConfirmation(
        `Confirm File ${fileExists ? "Update" : "Creation"}`,
        `Do you want to ${actionType} the file: ${filePath}?`,
        content.substring(0, 500) + (content.length > 500 ? "\n\n... (truncated)" : ""),
        [
          { label: "Yes", value: "yes", style: "primary" },
          { label: "No", value: "no", style: "danger" },
          { label: "Add Something", value: "custom", style: "secondary" },
        ]
      );
      console.log(`User confirmation response for file ${actionType}: ${response}`);
    } catch (error: any) {
      console.error("Failed to get user confirmation for file operation:", error);
      return {
        success: false,
        error: `Failed to get user confirmation: ${error.message}. File NOT ${actionType}d.`,
        workingDirectory: this.workspaceRoot,
      };
    }

    if (response === "no") {
      console.log(`User cancelled file ${actionType} for: ${filePath}`);
      return {
        success: false,
        error: `File operation cancelled by user. File was NOT ${actionType}d.`,
        workingDirectory: this.workspaceRoot,
      };
    }

    if (response === "custom") {
      // Ask user for custom input
      const customInput = await vscode.window.showInputBox({
        prompt: "What would you like to add or modify?",
        placeHolder: "Enter your custom changes...",
      });

      if (!customInput) {
        return {
          success: false,
          error: "File operation cancelled - no custom input provided",
          workingDirectory: this.workspaceRoot,
        };
      }

      // Return the custom input so the AI can process it
      return {
        success: false,
        error: `User requested custom changes: "${customInput}". Please incorporate this feedback and try again.`,
        workingDirectory: this.workspaceRoot,
      };
    }

    // User said "yes", proceed with file creation/update
    // Create directory if it doesn't exist
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    try {
      fs.writeFileSync(fullPath, content, "utf-8");
      console.log(`File ${actionType}d successfully: ${fullPath}`);
      console.log(`File size: ${content.length} bytes`);
    } catch (error: any) {
      console.error(`Failed to write file ${fullPath}:`, error);
      return {
        success: false,
        error: `Failed to write file: ${error.message}. File was NOT ${actionType}d.`,
        workingDirectory: this.workspaceRoot,
      };
    }

    // Open the file in editor
    try {
      const document = await vscode.workspace.openTextDocument(fullPath);
      await vscode.window.showTextDocument(document);
      console.log(`Opened file in editor: ${fullPath}`);
    } catch (error: any) {
      console.warn(`File created but failed to open in editor: ${error.message}`);
    }

    return {
      success: true,
      output: `✅ File ${actionType}d successfully: ${filePath}\nFull path: ${fullPath}\nSize: ${content.length} bytes`,
    };
  }

  private async readFile(filePath: string): Promise<ToolResult> {
    // Handle both relative and absolute paths
    const fullPath = path.isAbsolute(filePath)
      ? filePath
      : path.join(this.workspaceRoot!, filePath);

    if (!fs.existsSync(fullPath)) {
      return {
        success: false,
        error: `File not found: ${filePath}`,
      };
    }

    const content = fs.readFileSync(fullPath, "utf-8");

    return {
      success: true,
      output: content,
    };
  }

  private async listDirectory(dirPath: string): Promise<ToolResult> {
    // Handle both relative and absolute paths
    let fullPath: string;
    if (path.isAbsolute(dirPath)) {
      fullPath = dirPath;
    } else {
      fullPath = dirPath
        ? path.join(this.workspaceRoot!, dirPath)
        : this.workspaceRoot!;
    }

    if (!fs.existsSync(fullPath)) {
      return {
        success: false,
        error: `Directory not found: ${dirPath}`,
      };
    }

    const items = fs.readdirSync(fullPath, { withFileTypes: true });

    // Build basic directory listing
    let output = `📁 Directory: ${dirPath || "workspace root"}\nPath: ${fullPath}\n\n`;
    output += "Files and Directories:\n";
    output += items
      .map((item) => {
        const type = item.isDirectory() ? "DIR " : "FILE";
        return `  ${type}: ${item.name}`;
      })
      .join("\n");

    // Analyze project markers intelligently
    const fileNames = items.map(item => item.name);
    const analysis: string[] = [];

    analysis.push("\n\n🔍 Intelligent Analysis:");

    // Detect configuration files
    const configFiles = fileNames.filter(name =>
      name.endsWith(".json") ||
      name.endsWith(".yml") ||
      name.endsWith(".yaml") ||
      name.endsWith(".toml") ||
      name.endsWith(".ini") ||
      name.endsWith(".config.js") ||
      name === "Makefile" ||
      name === "Dockerfile"
    );

    if (configFiles.length > 0) {
      analysis.push("\n📋 Configuration Files Found:");
      configFiles.forEach(file => {
        analysis.push(`  - ${file}`);

        // Provide context for key files
        if (file === "package.json") {
          analysis.push("    → Node.js project detected");

          // Check lock files for package manager
          if (fileNames.includes("package-lock.json")) {
            analysis.push("    → Package Manager: npm (package-lock.json found)");
          } else if (fileNames.includes("yarn.lock")) {
            analysis.push("    → Package Manager: yarn (yarn.lock found)");
          } else if (fileNames.includes("pnpm-lock.yaml")) {
            analysis.push("    → Package Manager: pnpm (pnpm-lock.yaml found)");
          }
        } else if (file === "requirements.txt" || file === "pyproject.toml") {
          analysis.push("    → Python project detected");
        } else if (file === "Cargo.toml") {
          analysis.push("    → Rust project detected (use: cargo build, cargo run)");
        } else if (file === "go.mod") {
          analysis.push("    → Go project detected (use: go build, go run)");
        } else if (file === "pom.xml") {
          analysis.push("    → Java/Maven project detected (use: mvn clean install)");
        } else if (file === "build.gradle" || file === "build.gradle.kts") {
          analysis.push("    → Java/Gradle project detected (use: gradle build)");
        } else if (file === "composer.json") {
          analysis.push("    → PHP project detected (use: composer install)");
        } else if (file === "Gemfile") {
          analysis.push("    → Ruby project detected (use: bundle install)");
        } else if (file === "Dockerfile") {
          analysis.push("    → Docker configuration found (use: docker build)");
        } else if (file === "docker-compose.yml" || file === "docker-compose.yaml") {
          analysis.push("    → Docker Compose found (use: docker-compose up)");
        }
      });
    }

    // Detect project directories
    const projectDirs = items.filter(item => item.isDirectory()).map(item => item.name);
    const knownDirs = projectDirs.filter(dir =>
      ["src", "dist", "build", "node_modules", "public", "test", "tests",
        "__pycache__", "venv", ".venv", "target", "bin", "obj", "prisma"].includes(dir)
    );

    if (knownDirs.length > 0) {
      analysis.push("\n📂 Project Directories:");
      knownDirs.forEach(dir => {
        if (dir === "src") {
          analysis.push(`  - ${dir}/ → Source code directory`);
        } else if (dir === "dist" || dir === "build") {
          analysis.push(`  - ${dir}/ → Build output directory`);
        } else if (dir === "node_modules") {
          analysis.push(`  - ${dir}/ → Node.js dependencies installed`);
        } else if (dir === "venv" || dir === ".venv") {
          analysis.push(`  - ${dir}/ → Python virtual environment`);
        } else if (dir === "prisma") {
          analysis.push(`  - ${dir}/ → Prisma ORM detected (use: npx prisma)`);
        } else if (dir === "test" || dir === "tests") {
          analysis.push(`  - ${dir}/ → Test files directory`);
        } else {
          analysis.push(`  - ${dir}/`);
        }
      });
    }

    // Framework-specific files detection
    const frameworkFiles = [];
    if (fileNames.includes("next.config.js") || fileNames.includes("next.config.mjs")) {
      frameworkFiles.push("Next.js (use: npm run dev, npm run build)");
    }
    if (fileNames.includes("angular.json")) {
      frameworkFiles.push("Angular (use: ng serve, ng build)");
    }
    if (fileNames.includes("nest-cli.json")) {
      frameworkFiles.push("NestJS (use: npm run start:dev)");
    }
    if (fileNames.includes("vue.config.js")) {
      frameworkFiles.push("Vue.js (use: npm run serve)");
    }
    if (fileNames.includes("svelte.config.js")) {
      frameworkFiles.push("Svelte (use: npm run dev)");
    }
    if (fileNames.includes("manage.py")) {
      frameworkFiles.push("Django (use: python manage.py runserver)");
    }
    if (fileNames.includes("artisan")) {
      frameworkFiles.push("Laravel (use: php artisan serve)");
    }

    if (frameworkFiles.length > 0) {
      analysis.push("\n🚀 Framework Detected:");
      frameworkFiles.forEach(fw => analysis.push(`  - ${fw}`));
    }

    // Suggest next actions
    analysis.push("\n💡 Suggested Actions:");
    if (fileNames.includes("package.json")) {
      analysis.push("  1. Read package.json to see available scripts and dependencies");
      analysis.push("  2. Check if node_modules exists before running install");
    }
    if (fileNames.includes("requirements.txt")) {
      analysis.push("  1. Read requirements.txt to see Python dependencies");
      analysis.push("  2. Check for virtual environment activation");
    }
    if (fileNames.includes("prisma")) {
      analysis.push("  1. List files in prisma/ directory to see schema files");
      analysis.push("  2. Use 'npx prisma migrate dev' for database migrations");
    }

    output += analysis.join("\n");

    return {
      success: true,
      output: output || "Directory is empty",
    };
  }

  private async killPort(port: number): Promise<ToolResult> {
    // Show confirmation dialog via chat interface if available
    let confirmed = false;
    if (this.chatViewProvider) {
      const response = await this.chatViewProvider.requestConfirmation(
        "Kill Process",
        `This will terminate any application running on port ${port}.`,
        `Port: ${port}`,
        [
          { label: "Kill Process", value: "kill", style: "danger" },
          { label: "Cancel", value: "cancel" },
        ]
      );
      confirmed = response === "kill";
    } else {
      // Fallback to modal dialog if chat provider not available
      const confirmation = await vscode.window.showWarningMessage(
        `Kill process on port ${port}?\n\nThis will terminate any application running on port ${port}.`,
        { modal: true },
        "Kill Process",
        "Cancel"
      );
      confirmed = confirmation === "Kill Process";
    }

    if (!confirmed) {
      return {
        success: false,
        error: "User cancelled port kill operation",
      };
    }

    try {
      // Use enhanced environment with Node.js paths
      const enhancedEnv = this.getEnhancedEnvironment();

      // Platform-specific command to kill process on port
      let command: string;
      if (process.platform === "win32") {
        // Windows
        command = `FOR /F "tokens=5" %P IN ('netstat -ano ^| findstr :${port}') DO TaskKill /PID %P /F`;
      } else {
        // macOS/Linux
        command = `lsof -ti:${port} | xargs kill -9`;
      }

      // Build full command with visual feedback
      const fullCommand = `echo "🔪 Killing process on port ${port}..." && ${command} && echo "✅ Port ${port} is now free"`;
      const shell = this.getShell();
      const adaptedCommand = this.adaptCommandForShell(fullCommand, shell);

      const { stdout, stderr } = await execAsync(adaptedCommand, {
        env: enhancedEnv, // Use enhanced environment
        shell: shell,
        maxBuffer: 1024 * 1024,
      });

      const output = stdout.trim() || stderr.trim();

      // Show in terminal
      const trackedTerminal = this.getOrCreateTerminal();
      const terminal = trackedTerminal.terminal;
      terminal.show(false); // Show terminal and give it focus

      return {
        success: true,
        output: `Successfully killed process on port ${port}\n${output || "No output from command"
          }`,
      };
    } catch (error: any) {
      // If no process found, that's actually success
      if (
        error.code === 1 ||
        error.message.includes("No such process") ||
        error.stdout === ""
      ) {
        return {
          success: true,
          output: `Port ${port} is already free (no process found)`,
        };
      }

      return {
        success: false,
        error: `Failed to kill process on port ${port}: ${error.message}`,
      };
    }
  }

  /**
   * Edit a file using Morph API with natural language instructions
   */
  private async morphEditFile(
    filePath: string,
    instructions: string
  ): Promise<ToolResult> {
    // Check if Morph API is configured
    if (!this.morphService.isConfigured()) {
      return {
        success: false,
        error:
          "Morph API is not configured. Please set 'aiAssistant.morphApiKey' in VSCode settings.\n\n" +
          "Get your API key at: https://morphllm.com\n\n" +
          "Alternative: Use the 'apply_diff' tool for local diff-based editing.",
        workingDirectory: this.workspaceRoot,
      };
    }

    // Handle both relative and absolute paths
    const fullPath = path.isAbsolute(filePath)
      ? filePath
      : path.join(this.workspaceRoot!, filePath);

    // Check if file exists
    if (!fs.existsSync(fullPath)) {
      return {
        success: false,
        error: `File not found: ${filePath}`,
        workingDirectory: this.workspaceRoot,
      };
    }

    // Read current file content
    let currentContent: string;
    try {
      currentContent = fs.readFileSync(fullPath, "utf-8");
    } catch (error: any) {
      return {
        success: false,
        error: `Failed to read file: ${error.message}`,
        workingDirectory: this.workspaceRoot,
      };
    }

    // Show confirmation dialog with instructions
    let confirmed = false;
    if (this.chatViewProvider) {
      try {
        const response = await this.chatViewProvider.requestConfirmation(
          "Morph Edit File",
          `Use Morph API to edit: ${filePath}`,
          `Instructions: ${instructions}\n\nCurrent file size: ${currentContent.length} bytes`,
          [
            { label: "Edit with Morph", value: "morph", style: "primary" },
            { label: "Cancel", value: "cancel" },
          ]
        );
        confirmed = response === "morph";
      } catch (error: any) {
        console.error("Failed to get user confirmation:", error);
        // Fallback to modal dialog
        const confirmation = await vscode.window.showWarningMessage(
          `Use Morph API to edit file:\n\n${filePath}\n\nInstructions: ${instructions}`,
          { modal: true },
          "Edit with Morph",
          "Cancel"
        );
        confirmed = confirmation === "Edit with Morph";
      }
    } else {
      // Fallback to modal dialog
      const confirmation = await vscode.window.showWarningMessage(
        `Use Morph API to edit file:\n\n${filePath}\n\nInstructions: ${instructions}`,
        { modal: true },
        "Edit with Morph",
        "Cancel"
      );
      confirmed = confirmation === "Edit with Morph";
    }

    if (!confirmed) {
      console.log("Morph edit cancelled by user");
      return {
        success: false,
        error: "Morph edit cancelled by user. File was NOT modified.",
        workingDirectory: this.workspaceRoot,
      };
    }

    console.log("Morph edit confirmed by user, proceeding...");

    // Call Morph API to edit the file
    try {
      const editedContent = await this.morphService.editFile(
        filePath,
        currentContent,
        instructions
      );

      // Write the edited content back to the file
      fs.writeFileSync(fullPath, editedContent, "utf-8");

      // Open the file in editor
      try {
        const document = await vscode.workspace.openTextDocument(fullPath);
        await vscode.window.showTextDocument(document);
      } catch (error: any) {
        console.warn(`File edited but failed to open in editor: ${error.message}`);
      }

      return {
        success: true,
        output: `✅ File edited successfully using Morph API: ${filePath}\nFull path: ${fullPath}\nInstructions applied: ${instructions}`,
        workingDirectory: this.workspaceRoot,
      };
    } catch (error: any) {
      console.error(`Morph API error:`, error);
      return {
        success: false,
        error: `Morph API failed to edit file: ${error.message}\n\nTip: Check your API key and network connection. Alternatively, use 'apply_diff' tool.`,
        workingDirectory: this.workspaceRoot,
      };
    }
  }
}
