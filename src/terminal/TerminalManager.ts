import * as vscode from "vscode";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

/**
 * Represents a tracked terminal with its metadata
 */
export interface TrackedTerminal {
  terminal: vscode.Terminal;
  id: string;
  createdAt: Date;
  command?: string;
  output: string[];
  pty?: CustomPty;
}

/**
 * Custom Pty to write command output to terminal
 */
class CustomPty implements vscode.Pseudoterminal {
  private writeEmitter = new vscode.EventEmitter<string>();
  onDidWrite: vscode.Event<string> = this.writeEmitter.event;
  private closeEmitter = new vscode.EventEmitter<number>();
  onDidClose: vscode.Event<number> = this.closeEmitter.event;

  open(_initialDimensions: vscode.TerminalDimensions | undefined): void {
    // Terminal opened
  }

  close(): void {
    // Terminal closed
  }

  /**
   * Write text to the terminal
   */
  write(text: string): void {
    this.writeEmitter.fire(text);
  }

  /**
   * Write line to the terminal with newline
   */
  writeLine(text: string): void {
    this.writeEmitter.fire(text + '\r\n');
  }

  /**
   * Close the terminal
   */
  dispose(): void {
    this.closeEmitter.fire(0);
  }
}

/**
 * Manages all terminals created by the extension
 * - Tracks terminal creation and disposal
 * - Captures terminal output
 * - Provides terminal list for UI
 */
export class TerminalManager {
  private terminals: Map<string, TrackedTerminal> = new Map();
  private terminalIdCounter = 0;
  private outputListeners: Map<string, vscode.Disposable> = new Map();

  constructor() {
    // Listen for terminal close events
    vscode.window.onDidCloseTerminal((closedTerminal) => {
      this.removeTerminal(closedTerminal);
    });
  }

  /**
   * Create a new terminal and track it
   */
  public createTerminal(
    name: string,
    _cwd?: string,
    command?: string
  ): TrackedTerminal {
    const terminalId = `terminal-${this.terminalIdCounter++}`;

    // Create custom Pty for output control
    const pty = new CustomPty();

    const terminal = vscode.window.createTerminal({
      name: `${name} #${this.terminalIdCounter}`,
      pty,
    });

    const tracked: TrackedTerminal = {
      terminal,
      id: terminalId,
      createdAt: new Date(),
      command,
      output: [],
      pty,
    };

    this.terminals.set(terminalId, tracked);

    // Set up output capture if available
    this.setupOutputCapture(tracked);

    return tracked;
  }

  /**
   * Get or create a terminal with a specific name
   * Reuses existing terminal if found, otherwise creates new one
   */
  public getOrCreateTerminal(
    name: string,
    cwd?: string
  ): TrackedTerminal {
    // Try to find existing terminal with this name pattern
    for (const tracked of this.terminals.values()) {
      if (tracked.terminal.name.startsWith(name)) {
        return tracked;
      }
    }

    // Create new terminal if none found
    return this.createTerminal(name, cwd);
  }

  /**
   * Get all tracked terminals
   */
  public getAllTerminals(): TrackedTerminal[] {
    return Array.from(this.terminals.values());
  }

  /**
   * Get terminal by ID
   */
  public getTerminalById(id: string): TrackedTerminal | undefined {
    return this.terminals.get(id);
  }

  /**
   * Remove a terminal from tracking
   */
  private removeTerminal(terminal: vscode.Terminal): void {
    for (const [id, tracked] of this.terminals.entries()) {
      if (tracked.terminal === terminal) {
        this.terminals.delete(id);

        // Clean up output listener if exists
        const listener = this.outputListeners.get(id);
        if (listener) {
          listener.dispose();
          this.outputListeners.delete(id);
        }

        break;
      }
    }
  }

  /**
   * Set up output capture for a terminal
   * Note: VS Code doesn't provide direct terminal output capture API,
   * so we use writeEmitter if creating custom terminals
   */
  private setupOutputCapture(tracked: TrackedTerminal): void {
    // For now, we'll track commands sent to the terminal
    // Full output capture would require a custom pty
    // This is a placeholder for future enhancement
  }

  /**
   * Get the appropriate shell based on platform
   * On Windows: Let Node.js use default shell (most reliable)
   * On macOS/Linux: Use bash
   */
  private getShell(): string | undefined {
    const platform = process.platform;

    // Windows - Return undefined to let Node.js use the default shell
    // This automatically uses cmd.exe with full PATH access (most reliable on Windows)
    if (platform === "win32") {
      return undefined;
    }

    // macOS and Linux
    return "/bin/bash";
  }

  /**
   * Execute a command using child_process exec (not sendText)
   */
  public async executeCommand(
    terminalId: string,
    command: string,
    show: boolean = true,
    cwd?: string
  ): Promise<{ stdout: string; stderr: string }> {
    const tracked = this.terminals.get(terminalId);
    if (!tracked) {
      throw new Error(`Terminal ${terminalId} not found`);
    }

    if (show) {
      tracked.terminal.show(true);
    }

    // Get platform-appropriate shell
    const shell = this.getShell();

    // Execute command using exec instead of sendText
    const result = await execAsync(command, {
      cwd: cwd,
      shell: shell,
      maxBuffer: 1024 * 1024 * 10, // 10MB buffer
    });

    // Track the command and output
    tracked.output.push(`$ ${command}`);
    tracked.output.push(result.stdout || result.stderr || "");
    tracked.command = command;

    return result;
  }

  /**
   * Write text to a terminal's Pty
   */
  public writeToTerminal(terminalId: string, text: string): void {
    const tracked = this.terminals.get(terminalId);
    if (tracked && tracked.pty) {
      tracked.pty.write(text);
      tracked.output.push(text);
    }
  }

  /**
   * Write line to a terminal's Pty
   */
  public writeLineToTerminal(terminalId: string, text: string): void {
    const tracked = this.terminals.get(terminalId);
    if (tracked && tracked.pty) {
      tracked.pty.writeLine(text);
      tracked.output.push(text);
    }
  }

  /**
   * Show a terminal
   */
  public showTerminal(terminalId: string, preserveFocus: boolean = false): void {
    const tracked = this.terminals.get(terminalId);
    if (tracked) {
      tracked.terminal.show(!preserveFocus);
    }
  }

  /**
   * Get terminal count
   */
  public getTerminalCount(): number {
    return this.terminals.size;
  }

  /**
   * Dispose all tracked terminals
   */
  public disposeAll(): void {
    for (const tracked of this.terminals.values()) {
      tracked.terminal.dispose();
    }
    this.terminals.clear();

    // Clean up all listeners
    for (const listener of this.outputListeners.values()) {
      listener.dispose();
    }
    this.outputListeners.clear();
  }

  /**
   * Get terminal summary for display
   */
  public getTerminalSummaries(): Array<{
    id: string;
    name: string;
    createdAt: Date;
    lastCommand?: string;
  }> {
    return Array.from(this.terminals.values()).map((tracked) => ({
      id: tracked.id,
      name: tracked.terminal.name,
      createdAt: tracked.createdAt,
      lastCommand: tracked.command,
    }));
  }
}
