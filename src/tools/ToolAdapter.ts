import OpenAI from "openai";
import { Tool } from "./ToolExecutor";

/**
 * Adapter to convert tools between different LLM provider formats
 */
export class ToolAdapter {
  /**
   * Convert tools to OpenAI function calling format
   */
  static toOpenAIFormat(tools: Tool[]): OpenAI.Chat.ChatCompletionTool[] {
    return tools.map((tool) => ({
      type: "function" as const,
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.input_schema,
      },
    }));
  }

  /**
   * Convert tools to Claude (Anthropic) format
   * Claude expects tools in a specific format with name, description, and input_schema
   */
  static toClaudeFormat(tools: Tool[]): Array<{
    name: string;
    description: string;
    input_schema: any;
  }> {
    return tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      input_schema: tool.input_schema,
    }));
  }

  /**
   * Get tool definition in a provider-agnostic format
   * This is useful for testing or future providers
   */
  static toGenericFormat(tools: Tool[]): Array<{
    name: string;
    description: string;
    parameters: any;
  }> {
    return tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      parameters: tool.input_schema,
    }));
  }
}
