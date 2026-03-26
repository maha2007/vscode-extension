export interface Tool {
  name: string;
  description: string;
  input_schema: any;
}

export interface ILLMProvider {
  getCompletion(prompt: string, context?: string): Promise<string>;
  getChatResponse(
    messages: Array<{ role: string; content: string | any[] }>
  ): Promise<string>;
  streamChatResponse(
    messages: Array<{ role: string; content: string | any[] }>,
    onToken: (token: string) => void,
    abortSignal?: AbortSignal,
    tools?: Tool[]
  ): Promise<void>;
}



