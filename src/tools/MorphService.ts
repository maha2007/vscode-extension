import * as vscode from "vscode";
import * as https from "https";
import * as http from "http";
import OpenAI from "openai";

/**
 * Service for AI-powered file editing. This implementation uses the active
 * provider preference: Claude (Anthropic) or OpenAI. Gemini/other providers
 * are currently not supported for edit operations.
 */
export class MorphService {
  private provider: string;
  private claudeApiKey: string | undefined;
  private claudeModel: string;
  private openaiApiKey: string | undefined;
  private openaiModel: string;
  private apiEndpoint = "https://api.anthropic.com/v1/messages";

  constructor() {
    this.loadConfig();
  }

  /**
   * Load API key and model from VSCode configuration
   */
  private loadConfig(): void {
    const config = vscode.workspace.getConfiguration("aiAssistant");
    this.provider = (config.get<string>("provider") || "openai").toLowerCase();
    this.claudeApiKey = config.get<string>("claudeApiKey");
    this.claudeModel =
      config.get<string>("claudeModel") || "claude-3-5-sonnet-20240620";
    this.openaiApiKey = config.get<string>("openaiApiKey");
    this.openaiModel = config.get<string>("openaiModel") || "gpt-4o-mini";
  }

  /**
   * Check if the active provider is configured for edit operations
   */
  public isConfigured(): boolean {
    this.loadConfig(); // Reload in case it changed
    if (this.provider === "claude" || this.provider === "anthropic") {
      return !!this.claudeApiKey && this.claudeApiKey.trim().length > 0;
    }
    if (this.provider === "openai") {
      return !!this.openaiApiKey && this.openaiApiKey.trim().length > 0;
    }
    // Unsupported provider for edits
    return false;
  }

  /**
   * Make HTTP request to Claude Messages API
   */
  private makeRequest(
    method: string,
    endpoint: string,
    data: any
  ): Promise<any> {
    return new Promise((resolve, reject) => {
      const url = new URL(endpoint);
      const isHttps = url.protocol === "https:";
      const httpModule = isHttps ? https : http;

      const postData = JSON.stringify(data);

      // Log request details
      console.log("\n=== CLAUDE EDIT REQUEST ===");
      console.log(`Endpoint: ${method} ${endpoint}`);
      console.log(`Model: ${data.model}`);
      console.log(`Request Body:`);
      console.log(JSON.stringify(data, null, 2));
      console.log("========================\n");

      const options = {
        hostname: url.hostname,
        port: url.port || (isHttps ? 443 : 80),
        path: url.pathname,
        method: method,
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(postData),
          "x-api-key": `${this.claudeApiKey}`,
          "anthropic-version": "2023-06-01",
        },
      };

      const req = httpModule.request(options, (res) => {
        let responseData = "";

        res.on("data", (chunk) => {
          responseData += chunk;
        });

        res.on("end", () => {
          // Log response details
          console.log("\n=== CLAUDE EDIT RESPONSE ===");
          console.log(`Status Code: ${res.statusCode}`);
          console.log(`Response Body:`);

          try {
            if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
              const parsed = JSON.parse(responseData);

              // Log formatted response
              console.log(JSON.stringify(parsed, null, 2));
              console.log("=========================\n");

              resolve(parsed);
            } else {
              console.error(`ERROR Response: ${responseData}`);
              console.log("=========================\n");

              reject(
                new Error(
                  `Claude API error (${res.statusCode}): ${responseData}`
                )
              );
            }
          } catch (error: any) {
            console.error(`Failed to parse response: ${error.message}`);
            console.error(`Raw response: ${responseData}`);
            console.log("=========================\n");

            reject(new Error(`Failed to parse Claude API response: ${error.message}`));
          }
        });
      });

      req.on("error", (error) => {
        console.error("\n=== CLAUDE EDIT REQUEST FAILED ===");
        console.error(`Error: ${error.message}`);
        console.log("================================\n");

        reject(new Error(`Claude API request failed: ${error.message}`));
      });

      req.write(postData);
      req.end();
    });
  }

  /**
   * Edit a file using the active provider (Claude or OpenAI)
   * @param filePath - Path to the file
   * @param fileContent - Current file content
   * @param instructions - Instructions for how to modify the file
   * @returns Modified file content
   */
  public async editFile(
    filePath: string,
    fileContent: string,
    instructions: string
  ): Promise<string> {
    this.loadConfig();

    if (!this.isConfigured()) {
      throw new Error(
        `Edit provider not configured. Please set the API key for the active provider (${this.provider}).`
      );
    }

    console.log(`[MorphService] Editing file via ${this.provider}: ${filePath}`);
    console.log(`[MorphService] Instructions: ${instructions.substring(0, 100)}...`);

    if (this.provider === "claude" || this.provider === "anthropic") {
      return this.editWithClaude(filePath, fileContent, instructions);
    }

    if (this.provider === "openai") {
      return this.editWithOpenAI(filePath, fileContent, instructions);
    }

    throw new Error(
      `Edit operations are not supported for provider "${this.provider}". Please switch to Claude or OpenAI.`
    );
  }

  /**
   * Edit using Claude API
   */
  private async editWithClaude(
    filePath: string,
    fileContent: string,
    instructions: string
  ): Promise<string> {
    const requestData = {
      model: this.claudeModel,
      max_tokens: 8192,
      system:
        "You are a code editor. Apply the instructions to the provided file content. " +
        "Return ONLY the full updated file content, with no explanations. " +
        "DO NOT wrap the code in markdown code blocks (```). Return raw code only.",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text:
                `Instructions:\n${instructions}\n\n` +
                `Current file (${filePath}):\n${fileContent}\n\n` +
                `Return ONLY the complete updated file content. DO NOT use markdown code blocks.`,
            },
          ],
        },
      ],
    };

    const response = await this.makeRequest("POST", this.apiEndpoint, requestData);

    // Extract the edited content from Claude's response
    const content = response?.content;
    let editedContent =
      Array.isArray(content) && content[0]?.text ? content[0].text : undefined;

    if (!editedContent) {
      throw new Error("Claude API response missing edited content");
    }

    // Remove markdown code blocks if AI wrapped the response (fallback safety)
    editedContent = this.stripMarkdownCodeBlocks(editedContent);

    console.log(`[MorphService] File edited successfully via Claude`);
    console.log(
      `[MorphService] Tokens used: ${response.usage?.input_tokens || "unknown"} in / ${response.usage?.output_tokens || "unknown"} out`
    );

    return editedContent;
  }

  /**
   * Edit using OpenAI API
   */
  private async editWithOpenAI(
    filePath: string,
    fileContent: string,
    instructions: string
  ): Promise<string> {
    if (!this.openaiApiKey) {
      throw new Error("OpenAI API key not configured.");
    }

    const client = new OpenAI({ apiKey: this.openaiApiKey });
    const systemPrompt =
      "You are a code editor. Apply the instructions to the provided file content. " +
      "Return ONLY the full updated file content, with no explanations. " +
      "DO NOT wrap the code in markdown code blocks (```). Return raw code only.";

    const userPrompt =
      `Instructions:\n${instructions}\n\n` +
      `Current file (${filePath}):\n${fileContent}\n\n` +
      `Return ONLY the complete updated file content. DO NOT use markdown code blocks.`;

    const completion = await client.chat.completions.create({
      model: this.openaiModel,
      max_tokens: 8192,
      temperature: 0,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    });

    let editedContent =
      completion.choices[0]?.message?.content?.trim() || "";

    if (!editedContent) {
      throw new Error("OpenAI edit response missing content");
    }

    // Remove markdown code blocks if AI wrapped the response (fallback safety)
    editedContent = this.stripMarkdownCodeBlocks(editedContent);

    console.log(`[MorphService] File edited successfully via OpenAI`);
    return editedContent;
  }

  /**
   * Strip markdown code blocks from content
   * Handles cases where AI wraps code in ```language ... ```
   */
  private stripMarkdownCodeBlocks(content: string): string {
    // Match code blocks: ```language\n...code...\n```
    const codeBlockRegex = /^```[\w]*\n([\s\S]*?)\n```$/;
    const match = content.trim().match(codeBlockRegex);

    if (match && match[1]) {
      console.log("[MorphService] Stripped markdown code block wrapper from response");
      return match[1];
    }

    // Also handle case where there are multiple code blocks or just closing ```
    if (content.includes("```")) {
      // Remove opening ```language
      let cleaned = content.replace(/^```[\w]*\n/, "");
      // Remove closing ```
      cleaned = cleaned.replace(/\n```$/, "");

      if (cleaned !== content) {
        console.log("[MorphService] Cleaned markdown code block markers from response");
        return cleaned;
      }
    }

    return content;
  }
}
