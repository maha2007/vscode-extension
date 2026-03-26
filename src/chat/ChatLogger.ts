import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";

// Get extension version from package.json
function getExtensionVersion(): string {
  try {
    // Try multiple possible paths for package.json
    const possiblePaths = [
      path.join(__dirname, "../../package.json"), // From compiled out/ directory
      path.join(__dirname, "../package.json"),   // Alternative path
      path.join(process.cwd(), "package.json"),  // Current working directory
    ];
    
    for (const packageJsonPath of possiblePaths) {
      if (fs.existsSync(packageJsonPath)) {
        const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, "utf-8"));
        return packageJson.version || "unknown";
      }
    }
  } catch (error) {
    console.error("Failed to read package.json for version:", error);
  }
  return "unknown";
}

/**
 * Type definitions for subtask logging
 */
export interface ConversationSubtaskData {
  userMessage: string;
  aiResponse: string;
  context?: string;
  fileName?: string;
  language?: string;
  llmMessages?: any[]; // Full message array sent to LLM
  llmRawResponse?: any; // Raw response object from LLM (with metadata)
  provider?: string; // OpenAI or Claude
  model?: string; // Model used
  toolExecutions?: ToolSubtaskData[]; // Tool executions that occurred during this conversation
}

export interface ToolSubtaskData {
  toolName: string;
  toolArgs: any;
  userApproved: boolean;
  success: boolean;
  output?: string;
  error?: string;
  aiFollowUp?: string;
  workingDirectory?: string; // Where the command was executed
}

/**
 * Enhanced chat logger with prompt-based organization and subtask tracking
 */
export class ChatLogger {
  private logsRoot: string;
  private promptsIndexPath: string;
  private promptCounterPath: string;
  private currentPromptNumber: number = 0;
  private currentPromptFolder: string = "";
  private currentStepNumber: number = 0; // Step counter for nnn-taskType.md naming
  private currentSubtaskNumber: number = 0; // Legacy counter for backward compatibility
  private currentSubtaskFile: string = ""; // Track current subtask file for incremental updates (legacy)
  private isFinalized: boolean = false; // Track if current subtask has been finalized

  constructor() {
    const wsRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!wsRoot) {
      throw new Error("No workspace folder found for logging");
    }

    this.logsRoot = path.join(wsRoot, "logs");
    this.promptsIndexPath = path.join(this.logsRoot, "prompts.md");
    this.promptCounterPath = path.join(this.logsRoot, ".prompt-counter.json");

    // Ensure logs directory exists
    this.ensureDirectory(this.logsRoot);

    // Load or initialize prompt counter
    this.loadPromptCounter();

    console.log("ChatLogger initialized:");
    console.log("  Logs root:", this.logsRoot);
    console.log("  Current prompt number:", this.currentPromptNumber);
  }

  /**
   * Start a new prompt conversation
   */
  public startNewPrompt(userMessage: string): void {
    // Increment prompt number
    this.currentPromptNumber++;
    this.currentStepNumber = 0; // Reset step counter for new prompt
    this.currentSubtaskNumber = 0; // Legacy counter

    // Create prompt folder (e.g., prompt001)
    const promptFolderName = this.formatPromptFolder(this.currentPromptNumber);
    this.currentPromptFolder = path.join(this.logsRoot, promptFolderName);
    this.ensureDirectory(this.currentPromptFolder);

    // Update prompts index
    this.updatePromptsIndex(userMessage);

    // Save updated counter
    this.savePromptCounter();

    console.log(`Started new prompt ${promptFolderName}: "${userMessage}"`);
  }

  /**
   * Start logging a conversation (BEFORE execution) - logs user request
   * Includes full conversation history if available
   */
  public startConversationLog(data: {
    userMessage: string;
    context?: string;
    fileName?: string;
    language?: string;
    llmMessages?: any[];
    provider?: string;
    model?: string;
    systemPrompt?: string;
    tools?: any[];
  }): void {
    if (!this.currentPromptFolder) {
      console.warn("No active prompt folder. Call startNewPrompt() first.");
      return;
    }

    // Create separate file for user prompt
    this.currentStepNumber++;
    const promptFile = this.getStepFilePath(this.currentStepNumber, "prompt");

    const extensionVersion = getExtensionVersion();
    const timestamp = new Date().toISOString();
    let content = `# Step ${this.padNumber(this.currentStepNumber, 3)}: User Prompt\n\n`;

    // Metadata section
    content += `## Metadata\n\n`;
    content += `| Property | Value |\n`;
    content += `|----------|-------|\n`;
    content += `| Type | User Message |\n`;
    content += `| Timestamp | ${timestamp} |\n`;
    content += `| Extension Version | ${extensionVersion} |\n`;
    if (data.provider) {
      content += `| Provider | ${data.provider} |\n`;
    }
    if (data.model) {
      content += `| Model | ${data.model} |\n`;
    }
    content += `\n`;

    content += `---\n\n`;
    content += `## User Message\n\n`;
    content += `${data.userMessage}\n\n`;

    // Context section with improved formatting
    if (data.context || data.fileName || data.language) {
      content += `---\n\n`;
      content += `## Context Information\n\n`;
      if (data.fileName || data.language) {
        content += `| Property | Value |\n`;
        content += `|----------|-------|\n`;
        if (data.fileName) content += `| File | \`${data.fileName}\` |\n`;
        if (data.language) content += `| Language | ${data.language} |\n`;
        content += `\n`;
      }
      if (data.context) {
        content += `### Selected Code\n\n`;
        content += `\`\`\`${data.language || "text"}\n${data.context}\n\`\`\`\n\n`;
      }
    }

    // Add system prompt if provided
    if (data.systemPrompt) {
      content += `---\n\n`;
      content += `## System Prompt\n\n`;
      content += `\`\`\`text\n${data.systemPrompt}\n\`\`\`\n\n`;
    }

    // Add tool definitions if provided
    if (data.tools && data.tools.length > 0) {
      content += `---\n\n`;
      content += `## Available Tools\n\n`;
      content += `**Total Tools:** ${data.tools.length}\n\n`;

      data.tools.forEach((tool, index) => {
        content += `### ${index + 1}. \`${tool.name}\`\n\n`;
        content += `${tool.description}\n\n`;

        if (tool.input_schema) {
          content += `<details>\n<summary>Input Schema</summary>\n\n`;
          content += `\`\`\`json\n${JSON.stringify(tool.input_schema, null, 2)}\n\`\`\`\n\n`;
          content += `</details>\n\n`;
        }
      });
    }

    // Add conversation history if this is a continuing conversation
    if (data.llmMessages && data.llmMessages.length > 1) {
      content += `---\n\n`;
      content += `## Conversation History (Raw JSON)\n\n`;
      content += `**Total Messages:** ${data.llmMessages.length}\n\n`;

      // Show message flow summary
      const messageRoles = data.llmMessages.map((msg: any) => msg.role);
      content += `**Message Flow:** ${messageRoles.join(' → ')}\n\n`;

      // Show only raw JSON format
      content += `\`\`\`json\n${JSON.stringify(data.llmMessages.slice(0, -1), null, 2)}\n\`\`\`\n\n`;
    }

    content += `---\n`;

    this.writeFile(promptFile, content);
    console.log(`Logged step ${this.currentStepNumber}: prompt`);

    // Keep legacy file for backward compatibility (will be updated incrementally)
    this.currentSubtaskNumber++;
    this.currentSubtaskFile = this.getSubtaskFilePath(this.currentSubtaskNumber);
    this.isFinalized = false;
    
    // Initialize legacy file with basic content
    const legacyContent = this.formatConversationStart(this.currentSubtaskNumber, data);
    this.writeFile(this.currentSubtaskFile, legacyContent);
  }

  /**
   * Log LLM request - creates separate file with metadata only
   * Note: Full message content is already logged in the prompt file
   */
  public logLLMRequest(requestType: "initial" | "continuation", requestData: {
    model: string;
    max_tokens?: number;
    temperature?: number;
    messages: any[];
    tools_count?: number;
    system_prompt_length?: number;
  }): void {
    if (!this.currentPromptFolder) {
      console.warn("No active prompt folder. Call startNewPrompt() first.");
      return;
    }

    this.currentStepNumber++;
    const requestFile = this.getStepFilePath(this.currentStepNumber, `llm-request-${requestType}`);

    const timestamp = new Date().toISOString();
    const requestTypeTitle = requestType === "initial" ? "Initial" : "Continuation";
    let content = `# Step ${this.padNumber(this.currentStepNumber, 3)}: LLM Request (${requestTypeTitle})\n\n`;

    // Metadata section
    content += `## Metadata\n\n`;
    content += `| Property | Value |\n`;
    content += `|----------|-------|\n`;
    content += `| Type | LLM Request (${requestTypeTitle}) |\n`;
    content += `| Timestamp | ${timestamp} |\n`;
    content += `\n`;

    content += `---\n\n`;
    content += `## Request Parameters\n\n`;

    content += `| Parameter | Value |\n`;
    content += `|-----------|-------|\n`;
    content += `| Model | \`${requestData.model}\` |\n`;
    content += `| Max Tokens | ${requestData.max_tokens || 'default'} |\n`;
    content += `| Temperature | ${requestData.temperature || 'default'} |\n`;
    if (requestData.system_prompt_length !== undefined) {
      content += `| System Prompt Length | ${requestData.system_prompt_length} chars |\n`;
    }
    content += `| Messages Count | ${requestData.messages.length} |\n`;
    content += `| Tools Available | ${requestData.tools_count || 0} |\n`;
    content += `\n`;

    // For initial requests, note that full content is in prompt file
    if (requestType === "initial") {
      content += `> **Note:** Full message content is logged in the prompt file to avoid duplication.\n\n`;
    }

    // For continuation requests, show full conversation history (important for debugging)
    if (requestType === "continuation" && requestData.messages.length > 0) {
      content += `---\n\n`;
      content += `## Conversation History (Raw JSON)\n\n`;

      // Show message flow summary
      const messageRoles = requestData.messages.map((msg: any) => msg.role);
      content += `**Message Flow:** ${messageRoles.join(' → ')}\n`;
      content += `**Total Messages:** ${requestData.messages.length}\n\n`;

      // Show only raw JSON format
      content += `\`\`\`json\n${JSON.stringify(requestData.messages, null, 2)}\n\`\`\`\n\n`;
    }

    content += `---\n`;

    this.writeFile(requestFile, content);
    console.log(`Logged step ${this.currentStepNumber}: llm-request-${requestType}`);
  }

  /**
   * Log LLM response (as it streams or after completion) - creates separate file
   */
  public logLLMResponse(responseText: string, rawResponse?: any): void {
    if (!this.currentPromptFolder) {
      console.warn("No active prompt folder. Call startNewPrompt() first.");
      return;
    }

    // Create separate file for LLM response
    this.currentStepNumber++;
    const responseFile = this.getStepFilePath(this.currentStepNumber, "response");

    const timestamp = new Date().toISOString();
    let content = `# Step ${this.padNumber(this.currentStepNumber, 3)}: LLM Response\n\n`;

    // Metadata section
    content += `## Metadata\n\n`;
    content += `| Property | Value |\n`;
    content += `|----------|-------|\n`;
    content += `| Type | AI Response |\n`;
    content += `| Timestamp | ${timestamp} |\n`;
    if (rawResponse?.model) {
      content += `| Model | \`${rawResponse.model}\` |\n`;
    }
    if (rawResponse?.stop_reason) {
      content += `| Stop Reason | ${rawResponse.stop_reason} |\n`;
    }
    content += `\n`;

    content += `---\n\n`;
    content += `## Response Text\n\n`;

    if (responseText && responseText.trim() && responseText !== "(No text response)") {
      content += `${responseText}\n\n`;
    } else {
      content += `> _(No text response from AI)_\n\n`;
    }

    if (rawResponse) {
      // Check for tool use
      const toolUses = rawResponse.content && Array.isArray(rawResponse.content)
        ? rawResponse.content.filter((block: any) => block.type === "tool_use")
        : [];

      if (toolUses.length > 0) {
        content += `---\n\n`;
        content += `## Tool Calls Requested\n\n`;
        content += `The AI requested ${toolUses.length} tool call(s):\n\n`;

        toolUses.forEach((toolUse: any, index: number) => {
          content += `### ${index + 1}. \`${toolUse.name}\`\n\n`;
          content += `**Tool ID:** \`${toolUse.id}\`\n\n`;
          content += `**Arguments:**\n\n`;
          content += `\`\`\`json\n${JSON.stringify(toolUse.input, null, 2)}\n\`\`\`\n\n`;
        });
      }

      // Add simplified metadata (without duplicating tool content)
      const simplifiedMetadata: any = {
        model: rawResponse.model,
        stop_reason: rawResponse.stop_reason,
        usage: rawResponse.usage,
      };

      // Only add basic tool info (names/IDs) without full content
      if (toolUses.length > 0) {
        simplifiedMetadata.tool_calls_summary = toolUses.map((t: any) => ({
          name: t.name,
          id: t.id,
        }));
      }

      content += `---\n\n`;
      content += `<details>\n<summary>Response Metadata</summary>\n\n`;
      content += `\`\`\`json\n${JSON.stringify(simplifiedMetadata, null, 2)}\n\`\`\`\n\n`;
      content += `> **Note:** Full tool call details are shown in the "Tool Calls Requested" section above.\n\n`;
      content += `</details>\n\n`;
    }

    content += `---\n`;

    this.writeFile(responseFile, content);
    console.log(`Logged step ${this.currentStepNumber}: response`);
  }

  /**
   * Log tool call request (BEFORE execution) - creates separate file
   */
  public logToolCallRequest(toolName: string, toolArgs: any, rawToolCall?: any): void {
    if (!this.currentPromptFolder) {
      console.warn("No active prompt folder. Call startNewPrompt() first.");
      return;
    }

    // Create separate file for tool call
    this.currentStepNumber++;
    const toolNameFormatted = toolName.replace(/_/g, "-"); // create_file -> create-file
    const toolFile = this.getStepFilePath(this.currentStepNumber, toolNameFormatted);

    const timestamp = new Date().toISOString();
    let content = `# Step ${this.padNumber(this.currentStepNumber, 3)}: Tool Call - \`${toolName}\`\n\n`;

    // Metadata section
    content += `## Metadata\n\n`;
    content += `| Property | Value |\n`;
    content += `|----------|-------|\n`;
    content += `| Type | Tool Request |\n`;
    content += `| Tool Name | \`${toolName}\` |\n`;
    content += `| Timestamp | ${timestamp} |\n`;

    // Add tool-specific metadata
    const argKeys = Object.keys(toolArgs || {});
    if (argKeys.length > 0) {
      content += `| Arguments Count | ${argKeys.length} |\n`;
    }

    content += `\n`;

    content += `---\n\n`;
    content += `## Tool Arguments\n\n`;

    // Special handling for different tool types
    if (toolName === "execute_command" && toolArgs?.command) {
      content += `### Command\n\n`;
      content += `\`\`\`bash\n${toolArgs.command}\n\`\`\`\n\n`;
      if (toolArgs.workingDirectory) {
        content += `**Working Directory:** \`${toolArgs.workingDirectory}\`\n\n`;
      }
    } else if (toolName === "create_file" && toolArgs?.path && toolArgs?.content !== undefined) {
      content += `**File Path:** \`${toolArgs.path}\`\n\n`;
      content += `**Content Length:** ${toolArgs.content?.length || 0} characters\n\n`;
      content += `### File Content\n\n`;
      const fileExt = toolArgs.path.split('.').pop() || 'text';
      content += `\`\`\`${fileExt}\n${toolArgs.content}\n\`\`\`\n\n`;
    } else if (toolName === "read_file" && toolArgs?.path) {
      content += `**File Path:** \`${toolArgs.path}\`\n\n`;
    } else if (toolName === "apply_diff" && toolArgs?.diff) {
      content += `**Diff Length:** ${toolArgs.diff.length} characters\n\n`;
      content += `### Diff Preview\n\n`;
      content += `\`\`\`diff\n${toolArgs.diff.substring(0, 500)}${toolArgs.diff.length > 500 ? '\n... (truncated)' : ''}\n\`\`\`\n\n`;
    } else {
      // Generic JSON format for other tools
      content += `\`\`\`json\n${JSON.stringify(toolArgs, null, 2)}\n\`\`\`\n\n`;
    }

    // Add raw tool call in collapsible section if available
    if (rawToolCall) {
      content += `---\n\n`;
      content += `<details>\n<summary>Raw Tool Call (from LLM)</summary>\n\n`;
      content += `\`\`\`json\n${JSON.stringify(rawToolCall, null, 2)}\n\`\`\`\n\n`;
      content += `</details>\n\n`;
    }

    content += `---\n`;

    this.writeFile(toolFile, content);
    console.log(`Logged step ${this.currentStepNumber}: ${toolNameFormatted}`);
  }

  /**
   * Update conversation log with tool execution result (AFTER each tool completes) - creates separate file
   */
  public updateConversationLogWithTool(tool: ToolSubtaskData): void {
    if (!this.currentPromptFolder) {
      console.warn("No active prompt folder. Call startNewPrompt() first.");
      return;
    }

    // Create separate file for tool response
    this.currentStepNumber++;
    const toolNameFormatted = tool.toolName.replace(/_/g, "-"); // create_file -> create-file
    const toolResponseFile = this.getStepFilePath(this.currentStepNumber, `${toolNameFormatted}-response`);

    const timestamp = new Date().toISOString();
    let content = `# Step ${this.padNumber(this.currentStepNumber, 3)}: Tool Response - \`${tool.toolName}\`\n\n`;

    // Metadata section
    content += `## Metadata\n\n`;
    content += `| Property | Value |\n`;
    content += `|----------|-------|\n`;
    content += `| Type | Tool Response |\n`;
    content += `| Tool Name | \`${tool.toolName}\` |\n`;
    content += `| Timestamp | ${timestamp} |\n`;
    content += `| Status | ${tool.success ? "✅ Success" : "❌ Failed"} |\n`;
    if (tool.workingDirectory) {
      content += `| Working Directory | \`${tool.workingDirectory}\` |\n`;
    }
    content += `\n`;

    content += `---\n\n`;

    if (tool.success && tool.output) {
      content += `## Output\n\n`;

      // Special formatting for execute_command output
      if (tool.toolName === "execute_command") {
        content += `\`\`\`bash\n${tool.output}\n\`\`\`\n\n`;
      }
      // Special formatting for apply_diff output
      else if (tool.toolName === "apply_diff") {
        const lines = tool.output.split('\n');
        const fileChanges = lines.filter(line => line.includes('✅'));

        if (fileChanges.length > 0) {
          content += `### Files Modified\n\n`;
          fileChanges.forEach(change => {
            content += `- ${change.replace('✅ ', '')}\n`;
          });
          content += `\n`;
        }

        content += `<details>\n<summary>Full Output</summary>\n\n`;
        content += `\`\`\`text\n${tool.output}\n\`\`\`\n\n`;
        content += `</details>\n\n`;
      }
      // Special formatting for read_file output
      else if (tool.toolName === "read_file") {
        content += `\`\`\`text\n${tool.output}\n\`\`\`\n\n`;
      }
      // Special formatting for create_file output
      else if (tool.toolName === "create_file") {
        content += `${tool.output}\n\n`;
      } else {
        content += `\`\`\`text\n${tool.output}\n\`\`\`\n\n`;
      }
    } else if (!tool.success && tool.error) {
      content += `## Error\n\n`;

      // Special formatting for terminal command errors
      if (tool.toolName === "execute_command") {
        const commandFailedMatch = tool.error.match(/Command failed: ([\s\S]*)/);

        if (commandFailedMatch) {
          content += `\`\`\`bash\n${commandFailedMatch[1]}\n\`\`\`\n\n`;
        } else {
          content += `\`\`\`bash\n${tool.error}\n\`\`\`\n\n`;
        }

        content += `> **Troubleshooting:** Check the command syntax, working directory, and ensure required dependencies are installed.\n\n`;
      } else {
        content += `\`\`\`text\n${tool.error}\n\`\`\`\n\n`;
      }
    }

    content += `---\n`;

    this.writeFile(toolResponseFile, content);
    console.log(`Logged step ${this.currentStepNumber}: ${toolNameFormatted}-response`);

    // Also update legacy file for backward compatibility
    if (this.currentSubtaskFile) {
      let legacyContent = `## Step: Tool Call Response\n\n`;
      legacyContent += `**Timestamp:** ${timestamp}\n\n`;
      legacyContent += `**Tool Name:** \`${tool.toolName}\`\n\n`;
      legacyContent += `**Status:** ${tool.success ? "✅ Success" : "❌ Failed"}\n\n`;
      if (tool.success && tool.output) {
        legacyContent += `**Output:**\n\n\`\`\`\n${tool.output}\n\`\`\`\n\n`;
      } else if (!tool.success && tool.error) {
        legacyContent += `**Error:**\n\n\`\`\`\n${tool.error}\n\`\`\`\n\n`;
      }
      if (tool.workingDirectory) {
        legacyContent += `**Working Directory:** \`${tool.workingDirectory}\`\n\n`;
      }
      legacyContent += `---\n\n`;
      this.appendToFileInternal(this.currentSubtaskFile, legacyContent);
    }
  }

  /**
   * Finalize conversation log with AI response and completion status
   * Creates a summary file with the final status
   */
  public finalizeConversationLog(data: {
    aiResponse: string;
    toolExecutions?: ToolSubtaskData[];
    success: boolean;
    error?: string;
    llmRawResponse?: any;
  }): void {
    if (!this.currentPromptFolder) {
      console.warn("No active prompt folder. Call startNewPrompt() first.");
      return;
    }

    // Prevent double finalization
    if (this.isFinalized) {
      console.warn(`Conversation log already finalized. Skipping.`);
      return;
    }

    // Create final summary file
    this.currentStepNumber++;
    const summaryFile = this.getStepFilePath(this.currentStepNumber, "summary");

    const timestamp = new Date().toISOString();
    let content = `# Step ${this.padNumber(this.currentStepNumber, 3)}: Conversation Summary\n\n`;

    // Metadata section
    content += `## Metadata\n\n`;
    content += `| Property | Value |\n`;
    content += `|----------|-------|\n`;
    content += `| Type | Final Summary |\n`;
    content += `| Status | ${data.success ? "✅ Completed Successfully" : "❌ Failed or Interrupted"} |\n`;
    content += `| Timestamp | ${timestamp} |\n`;
    if (data.toolExecutions && data.toolExecutions.length > 0) {
      const successfulTools = data.toolExecutions.filter(t => t.success).length;
      const failedTools = data.toolExecutions.filter(t => !t.success).length;
      content += `| Tools Executed | ${data.toolExecutions.length} (✅ ${successfulTools} / ❌ ${failedTools}) |\n`;
    }
    content += `\n`;

    content += `---\n\n`;

    // Final AI Response Summary
    content += `## Final AI Response\n\n`;
    if (data.aiResponse && data.aiResponse.trim() && !data.aiResponse.startsWith("(No text response")) {
      content += `${data.aiResponse}\n\n`;
    } else if (data.toolExecutions && data.toolExecutions.length > 0) {
      content += `> _(The AI executed ${data.toolExecutions.length} tool(s) but did not provide explanatory text)_\n\n`;
    } else {
      content += `> _(No response generated)_\n\n`;
    }

    // Error details if failed
    if (!data.success && data.error) {
      content += `---\n\n`;
      content += `## Error Details\n\n`;
      content += `\`\`\`text\n${data.error}\n\`\`\`\n\n`;
    }

    // Tool Execution Summary
    if (data.toolExecutions && data.toolExecutions.length > 0) {
      content += `---\n\n`;
      content += `## Tool Execution Summary\n\n`;

      const successfulTools = data.toolExecutions.filter(t => t.success);
      const failedTools = data.toolExecutions.filter(t => !t.success);

      if (successfulTools.length > 0) {
        content += `### ✅ Successful Tools (${successfulTools.length})\n\n`;
        successfulTools.forEach((tool, index) => {
          content += `${index + 1}. \`${tool.toolName}\`\n`;
        });
        content += `\n`;
      }

      if (failedTools.length > 0) {
        content += `### ❌ Failed Tools (${failedTools.length})\n\n`;
        failedTools.forEach((tool, index) => {
          content += `${index + 1}. \`${tool.toolName}\``;
          if (tool.error) {
            content += ` - ${tool.error.split('\n')[0]}\n`;
          } else {
            content += `\n`;
          }
        });
        content += `\n`;
      }
    }

    // Debugging Information in collapsible section
    if (data.llmRawResponse) {
      content += `---\n\n`;
      content += `<details>\n<summary>Debugging Information</summary>\n\n`;
      content += `**AI Response Length:** ${data.aiResponse?.length || 0} characters\n\n`;
      content += `**Response Empty:** ${!data.aiResponse || data.aiResponse.trim().length === 0 ? "Yes" : "No"}\n\n`;
      content += `**LLM Raw Response Metadata:**\n\n`;
      content += `\`\`\`json\n${JSON.stringify(data.llmRawResponse, null, 2)}\n\`\`\`\n\n`;
      content += `</details>\n\n`;
    }

    content += `---\n`;

    this.writeFile(summaryFile, content);
    console.log(`Logged step ${this.currentStepNumber}: summary`);

    // Mark as finalized
    this.isFinalized = true;
    this.currentSubtaskFile = "";
  }

  /**
   * Check if current conversation log has been finalized
   */
  public isCurrentLogFinalized(): boolean {
    return this.isFinalized;
  }

  /**
   * Get current subtask file path (for external logging)
   */
  public getCurrentSubtaskFile(): string {
    return this.currentSubtaskFile;
  }

  /**
   * Log a conversation subtask (user message + AI response) - legacy method for backward compatibility
   */
  public logConversationSubtask(data: ConversationSubtaskData): void {
    if (!this.currentPromptFolder) {
      console.warn("No active prompt folder. Call startNewPrompt() first.");
      return;
    }

    this.currentSubtaskNumber++;
    const subtaskFile = this.getSubtaskFilePath(this.currentSubtaskNumber);

    const content = this.formatConversationSubtask(
      this.currentSubtaskNumber,
      data
    );

    this.writeFile(subtaskFile, content);
    console.log(`Logged conversation subtask ${this.currentSubtaskNumber}`);
  }

  /**
   * Log a tool execution subtask
   */
  public logToolSubtask(data: ToolSubtaskData): void {
    if (!this.currentPromptFolder) {
      console.warn("No active prompt folder. Call startNewPrompt() first.");
      return;
    }

    this.currentSubtaskNumber++;
    const subtaskFile = this.getSubtaskFilePath(this.currentSubtaskNumber);

    const content = this.formatToolSubtask(this.currentSubtaskNumber, data);

    this.writeFile(subtaskFile, content);
    console.log(`Logged tool subtask ${this.currentSubtaskNumber}`);
  }

  /**
   * Get current prompt folder path
   */
  public getCurrentPromptFolder(): string {
    return this.currentPromptFolder;
  }

  /**
   * Get current prompt number
   */
  public getCurrentPromptNumber(): number {
    return this.currentPromptNumber;
  }

  /**
   * Get current subtask number (legacy)
   */
  public getCurrentSubtaskNumber(): number {
    return this.currentSubtaskNumber;
  }

  /**
   * Get current step number
   */
  public getCurrentStepNumber(): number {
    return this.currentStepNumber;
  }

  // ======================== PRIVATE METHODS ========================

  /**
   * Format conversation start (BEFORE execution) - logs user request
   * Includes conversation history if available
   */
  private formatConversationStart(
    subtaskNum: number,
    data: {
      userMessage: string;
      context?: string;
      fileName?: string;
      language?: string;
      llmMessages?: any[];
      provider?: string;
      model?: string;
    }
  ): string {
    const timestamp = new Date().toISOString();
    const extensionVersion = getExtensionVersion();
    let content = `# Subtask ${this.padNumber(subtaskNum, 4)}\n`;
    content += `**Type:** User Message + AI Response\n`;
    content += `**Status:** ⏳ In Progress\n`;
    content += `**Started:** ${timestamp}\n`;
    content += `**Extension Version:** ${extensionVersion}\n`;

    // Add provider/model info if available
    if (data.provider) {
      content += `**Provider:** ${data.provider}\n`;
    }
    if (data.model) {
      content += `**Model:** ${data.model}\n`;
    }

    content += `\n---\n\n`;

    // Input section
    content += `## Input: User Message\n\n`;
    content += `${data.userMessage}\n\n`;

    if (data.context || data.fileName || data.language) {
      content += `**Context:**\n`;
      if (data.fileName) content += `- File: ${data.fileName}\n`;
      if (data.language) content += `- Language: ${data.language}\n`;
      if (data.context) {
        content += `\n\`\`\`${data.language || ""}\n${data.context}\n\`\`\`\n`;
      }
      content += `\n`;
    }

    content += `---\n\n`;

    // Note: LLM Request Messages are logged separately via logLLMRequest() method
    // to avoid double logging

    // Tool Executions section (will be updated incrementally)
    content += `## Tool Executions\n\n`;
    content += `_Tool calls and responses will be logged here as they occur..._\n\n`;

    return content;
  }

  /**
   * Format tool execution for incremental update
   */
  private formatToolExecutionForUpdate(tool: ToolSubtaskData): string {
    let content = `### Tool: ${tool.toolName}\n\n`;
    content += `**Executed:** ${new Date().toISOString()}\n\n`;
    content += `**Arguments:**\n\`\`\`json\n${JSON.stringify(tool.toolArgs, null, 2)}\n\`\`\`\n\n`;
    content += `**User Approved:** ${tool.userApproved ? "Yes" : "No"}\n`;

    if (tool.workingDirectory) {
      content += `**Working Directory:** \`${tool.workingDirectory}\`\n`;
    }

    content += `\n**Status:** ${tool.success ? "✅ Success" : "❌ Failed"}\n\n`;

    if (tool.success && tool.output) {
      content += `**Output:**\n\`\`\`\n${tool.output}\n\`\`\`\n\n`;
    } else if (!tool.success && tool.error) {
      content += `**Error:**\n\`\`\`\n${tool.error}\n\`\`\`\n\n`;
    }

    content += `---\n\n`;

    return content;
  }

  /**
   * Format conversation finalization (AFTER execution completes)
   */
  private formatConversationFinalization(data: {
    aiResponse: string;
    toolExecutions?: ToolSubtaskData[];
    success: boolean;
    error?: string;
    llmRawResponse?: any;
  }): string {
    const timestamp = new Date().toISOString();
    let content = `---\n\n`;

    // Output section - Always show AI response, even if empty
    content += `## Output: AI Response\n\n`;
    if (data.aiResponse && data.aiResponse.trim() && !data.aiResponse.startsWith("(No text response")) {
      // Normal response with content
      content += `${data.aiResponse}\n\n`;
    } else if (data.toolExecutions && data.toolExecutions.length > 0) {
      // Tool-only response - explain what happened
      content += `**AI Response:** ${data.aiResponse || "(No text response from AI)"}\n\n`;
      content += `**Note:** The AI executed ${data.toolExecutions.length} tool(s) but did not provide explanatory text.\n\n`;
      content += `**Tool Execution Summary:**\n`;
      data.toolExecutions.forEach((tool, index) => {
        content += `${index + 1}. **${tool.toolName}**: ${tool.success ? "✅ Success" : "❌ Failed"}`;
        if (!tool.success && tool.error) {
          content += ` - ${tool.error}`;
        }
        content += `\n`;
      });
      content += `\n`;
    } else {
      // Empty response
      content += `${data.aiResponse || "(No response generated)"}\n\n`;
    }

    if (!data.success) {
      content += `⚠️ **Response incomplete due to error**\n\n`;
    }

    // Status section
    content += `---\n\n`;
    content += `## Execution Status\n\n`;
    if (data.success) {
      content += `**Status:** ✅ Completed Successfully\n`;
    } else {
      content += `**Status:** ❌ Failed or Interrupted\n`;
      if (data.error) {
        content += `**Error:** ${data.error}\n`;
      }
    }
    content += `**Completed:** ${timestamp}\n\n`;

    // Add debugging information
    content += `---\n\n`;
    content += `## Debugging Information\n\n`;
    content += `**Total Tool Executions:** ${data.toolExecutions?.length || 0}\n`;
    if (data.toolExecutions && data.toolExecutions.length > 0) {
      const successfulTools = data.toolExecutions.filter(t => t.success).length;
      const failedTools = data.toolExecutions.filter(t => !t.success).length;
      content += `- ✅ Successful: ${successfulTools}\n`;
      content += `- ❌ Failed: ${failedTools}\n\n`;
      
      if (failedTools > 0) {
        content += `**Failed Tool Details:**\n`;
        data.toolExecutions
          .filter(t => !t.success)
          .forEach((tool, index) => {
            content += `\n### Failed Tool ${index + 1}: ${tool.toolName}\n`;
            content += `- **Arguments:** \`${JSON.stringify(tool.toolArgs)}\`\n`;
            content += `- **Error:** ${tool.error || "Unknown error"}\n`;
            if (tool.workingDirectory) {
              content += `- **Working Directory:** \`${tool.workingDirectory}\`\n`;
            }
          });
        content += `\n`;
      }
    }
    content += `**AI Response Length:** ${data.aiResponse?.length || 0} characters\n`;
    content += `**Response Empty:** ${!data.aiResponse || data.aiResponse.trim().length === 0 ? "Yes" : "No"}\n\n`;

    // Add response metadata if available
    if (data.llmRawResponse) {
      content += `---\n\n`;
      content += `## LLM Response Metadata\n\n`;
      content += `\`\`\`json\n${JSON.stringify(
        data.llmRawResponse,
        null,
        2
      )}\n\`\`\`\n\n`;
    }

    content += `---\n`;

    return content;
  }

  /**
   * Format conversation subtask as markdown (legacy method)
   */
  private formatConversationSubtask(
    subtaskNum: number,
    data: ConversationSubtaskData
  ): string {
    const timestamp = new Date().toISOString();
    let content = `# Subtask ${this.padNumber(subtaskNum, 4)}\n`;
    content += `**Type:** User Message + AI Response\n`;
    content += `**Timestamp:** ${timestamp}\n`;

    // Add provider/model info if available
    if (data.provider) {
      content += `**Provider:** ${data.provider}\n`;
    }
    if (data.model) {
      content += `**Model:** ${data.model}\n`;
    }

    content += `\n---\n\n`;

    // Input section
    content += `## Input: User Message\n\n`;
    content += `${data.userMessage}\n\n`;

    if (data.context || data.fileName || data.language) {
      content += `**Context:**\n`;
      if (data.fileName) content += `- File: ${data.fileName}\n`;
      if (data.language) content += `- Language: ${data.language}\n`;
      if (data.context) {
        content += `\n\`\`\`${data.language || ""}\n${data.context}\n\`\`\`\n`;
      }
      content += `\n`;
    }

    content += `---\n\n`;

    // Output section
    content += `## Output: AI Response\n\n`;
    content += `${data.aiResponse}\n\n`;

    // Add tool executions if any occurred during this conversation
    if (data.toolExecutions && data.toolExecutions.length > 0) {
      content += `---\n\n`;
      content += `## Tool Executions\n\n`;

      for (let i = 0; i < data.toolExecutions.length; i++) {
        const tool = data.toolExecutions[i];
        content += `### Tool ${i + 1}: ${tool.toolName}\n\n`;
        content += `**Arguments:**\n\`\`\`json\n${JSON.stringify(tool.toolArgs, null, 2)}\n\`\`\`\n\n`;
        content += `**User Approved:** ${tool.userApproved ? "Yes" : "No"}\n`;

        if (tool.workingDirectory) {
          content += `**Working Directory:** \`${tool.workingDirectory}\`\n`;
        }

        content += `\n**Status:** ${tool.success ? "✅ Success" : "❌ Failed"}\n\n`;

        if (tool.success && tool.output) {
          content += `**Output:**\n\`\`\`\n${tool.output}\n\`\`\`\n\n`;
        } else if (!tool.success && tool.error) {
          content += `**Error:**\n\`\`\`\n${tool.error}\n\`\`\`\n\n`;
        }
      }
    }

    // Add LLM request/response details if available
    if (data.llmMessages && data.llmMessages.length > 0) {
      content += `---\n\n`;
      content += `## LLM Request/Response Details\n\n`;
      content += `**Request Messages:**\n\n`;
      content += `\`\`\`json\n${JSON.stringify(
        data.llmMessages,
        null,
        2
      )}\n\`\`\`\n\n`;

      if (data.llmRawResponse) {
        content += `**Response Metadata:**\n\n`;
        content += `\`\`\`json\n${JSON.stringify(
          data.llmRawResponse,
          null,
          2
        )}\n\`\`\`\n\n`;
      }
    }

    content += `---\n`;

    return content;
  }

  /**
   * Format tool execution subtask as markdown
   */
  private formatToolSubtask(
    subtaskNum: number,
    data: ToolSubtaskData
  ): string {
    const timestamp = new Date().toISOString();
    let content = `# Subtask ${this.padNumber(subtaskNum, 4)}\n`;
    content += `**Type:** Tool Execution\n`;
    content += `**Tool:** ${data.toolName}\n`;
    content += `**Timestamp:** ${timestamp}\n\n`;
    content += `---\n\n`;

    // Input section
    content += `## Input: Tool Arguments\n\n`;
    content += `\`\`\`json\n${JSON.stringify(data.toolArgs, null, 2)}\n\`\`\`\n\n`;
    content += `**User Approved:** ${data.userApproved ? "Yes" : "No"}\n`;

    // Add working directory if available
    if (data.workingDirectory) {
      content += `\n**Working Directory:** \`${data.workingDirectory}\`\n`;
    }

    content += `\n---\n\n`;

    // Output section
    content += `## Output: Tool Result\n\n`;
    content += `**Status:** ${data.success ? "✅ Success" : "❌ Failed"}\n\n`;

    if (data.success && data.output) {
      content += `\`\`\`\n${data.output}\n\`\`\`\n\n`;
    } else if (!data.success && data.error) {
      content += `**Error:**\n\`\`\`\n${data.error}\n\`\`\`\n\n`;
    }

    if (data.aiFollowUp) {
      content += `**AI Follow-up:**\n\n${data.aiFollowUp}\n\n`;
    }

    content += `---\n`;

    return content;
  }

  /**
   * Update prompts.md index file
   */
  private updatePromptsIndex(promptText: string): void {
    // Truncate long prompts for index
    const truncatedPrompt =
      promptText.length > 80
        ? promptText.substring(0, 77) + "..."
        : promptText;

    const promptLine = `- ${this.formatPromptFolder(
      this.currentPromptNumber
    )}: ${truncatedPrompt}\n`;

    // Initialize file if it doesn't exist
    if (!fs.existsSync(this.promptsIndexPath)) {
      const header = `# Chat Prompts Index\n\n`;
      this.writeFile(this.promptsIndexPath, header);
    }

    // Append new prompt
    this.appendToFile(this.promptsIndexPath, promptLine);
  }

  /**
   * Load prompt counter from file
   */
  private loadPromptCounter(): void {
    if (fs.existsSync(this.promptCounterPath)) {
      try {
        const data = fs.readFileSync(this.promptCounterPath, "utf-8");
        const counter = JSON.parse(data);
        this.currentPromptNumber = counter.lastPromptNumber || 0;
      } catch (error) {
        console.error("Failed to load prompt counter:", error);
        this.currentPromptNumber = 0;
      }
    } else {
      this.currentPromptNumber = 0;
    }
  }

  /**
   * Save prompt counter to file
   */
  private savePromptCounter(): void {
    const data = {
      lastPromptNumber: this.currentPromptNumber,
      lastUpdated: new Date().toISOString(),
    };

    try {
      fs.writeFileSync(
        this.promptCounterPath,
        JSON.stringify(data, null, 2),
        "utf-8"
      );
    } catch (error) {
      console.error("Failed to save prompt counter:", error);
    }
  }

  /**
   * Format prompt folder name (e.g., prompt001)
   */
  private formatPromptFolder(promptNum: number): string {
    return `prompt${this.padNumber(promptNum, 3)}`;
  }

  /**
   * Get step file path with nnn-taskType.md naming convention
   */
  private getStepFilePath(stepNum: number, taskType: string): string {
    const filename = `${this.padNumber(stepNum, 3)}-${taskType}.md`;
    return path.join(this.currentPromptFolder, filename);
  }

  /**
   * Get subtask file path (legacy method for backward compatibility)
   */
  private getSubtaskFilePath(subtaskNum: number): string {
    const filename = `subtask${this.padNumber(subtaskNum, 4)}.md`;
    return path.join(this.currentPromptFolder, filename);
  }

  /**
   * Zero-pad a number
   */
  private padNumber(num: number, width: number): string {
    return String(num).padStart(width, "0");
  }

  /**
   * Add preview frontmatter to markdown content
   * This helps markdown viewers open files in preview mode by default
   */
  private addPreviewFrontmatter(content: string, title: string): string {
    const frontmatter = `---
preview: true
title: "${title}"
---

`;
    return frontmatter + content;
  }

  /**
   * Ensure directory exists
   */
  private ensureDirectory(dirPath: string): void {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  }

  /**
   * Write file with automatic preview frontmatter for .md files
   */
  private writeFile(filePath: string, content: string): void {
    try {
      let finalContent = content;

      // Add frontmatter to markdown files for preview mode
      if (filePath.endsWith('.md')) {
        const fileName = path.basename(filePath, '.md');
        const title = fileName.replace(/-/g, ' ').replace(/^\d+\s*/, ''); // Remove leading numbers
        finalContent = this.addPreviewFrontmatter(content, title);
      }

      fs.writeFileSync(filePath, finalContent, "utf-8");
    } catch (error) {
      console.error(`Failed to write file ${filePath}:`, error);
    }
  }

  /**
   * Append to file (private method)
   */
  private appendToFileInternal(filePath: string, content: string): void {
    try {
      fs.appendFileSync(filePath, content, "utf-8");
    } catch (error) {
      console.error(`Failed to append to file ${filePath}:`, error);
    }
  }

  /**
   * Append to file (public method for external use)
   */
  public appendToFile(filePath: string, content: string): void {
    this.appendToFileInternal(filePath, content);
  }
}
