# Using Alternative LLM Providers

This guide shows you how to swap OpenAI with other LLM providers. The extension is designed to make this easy!

## 🎯 Quick Options

### 1. OpenAI-Compatible APIs (Easiest)

Many providers offer OpenAI-compatible endpoints. Just change the base URL!

#### Ollama (Local LLMs)

```typescript
// src/aiService.ts
private initializeClient() {
    this.client = new OpenAI({
        baseURL: 'http://localhost:11434/v1',
        apiKey: 'ollama' // dummy key
    });
}
```

Then install Ollama and run:

```bash
ollama run codellama
# or
ollama run deepseek-coder
```

#### LM Studio (Local LLMs)

```typescript
this.client = new OpenAI({
  baseURL: "http://localhost:1234/v1",
  apiKey: "lm-studio",
});
```

#### Together.ai

```typescript
this.client = new OpenAI({
  baseURL: "https://api.together.xyz/v1",
  apiKey: config.get<string>("apiKey"),
});
```

#### Groq (Fast Inference)

```typescript
this.client = new OpenAI({
  baseURL: "https://api.groq.com/openai/v1",
  apiKey: config.get<string>("apiKey"),
});
```

### 2. Anthropic Claude

Install the Anthropic SDK:

```bash
npm install @anthropic-ai/sdk
```

Replace `aiService.ts`:

```typescript
import Anthropic from "@anthropic-ai/sdk";
import * as vscode from "vscode";

export class AIService {
  private client: Anthropic | null = null;

  constructor() {
    this.initializeClient();
  }

  private initializeClient() {
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const apiKey = config.get<string>("apiKey");

    if (apiKey) {
      this.client = new Anthropic({ apiKey });
    }
  }

  private ensureClient(): Anthropic {
    if (!this.client) {
      this.initializeClient();
    }

    if (!this.client) {
      throw new Error("Anthropic API key not configured.");
    }

    return this.client;
  }

  async getCompletion(prompt: string, context?: string): Promise<string> {
    const client = this.ensureClient();

    const fullPrompt = context
      ? `Context:\n${context}\n\nComplete the following:\n${prompt}`
      : prompt;

    const message = await client.messages.create({
      model: "claude-3-5-sonnet-20241022",
      max_tokens: 500,
      messages: [
        {
          role: "user",
          content: fullPrompt,
        },
      ],
    });

    return message.content[0].type === "text" ? message.content[0].text : "";
  }

  async streamChatResponse(
    messages: Array<{ role: string; content: string }>,
    onToken: (token: string) => void
  ): Promise<void> {
    const client = this.ensureClient();

    const stream = await client.messages.stream({
      model: "claude-3-5-sonnet-20241022",
      max_tokens: 2000,
      messages: messages.map((m) => ({
        role: m.role === "user" ? "user" : "assistant",
        content: m.content,
      })) as any,
    });

    for await (const chunk of stream) {
      if (
        chunk.type === "content_block_delta" &&
        chunk.delta.type === "text_delta"
      ) {
        onToken(chunk.delta.text);
      }
    }
  }

  async getChatResponse(
    messages: Array<{ role: string; content: string }>
  ): Promise<string> {
    let response = "";
    await this.streamChatResponse(messages, (token) => {
      response += token;
    });
    return response;
  }
}

export const aiService = new AIService();
```

Update `package.json` settings:

```json
{
  "aiAssistant.model": {
    "type": "string",
    "default": "claude-3-5-sonnet-20241022",
    "enum": [
      "claude-3-5-sonnet-20241022",
      "claude-3-5-haiku-20241022",
      "claude-3-opus-20240229"
    ]
  }
}
```

### 3. Google Gemini

Install the Gemini SDK:

```bash
npm install @google/generative-ai
```

Replace `aiService.ts`:

```typescript
import { GoogleGenerativeAI } from "@google/generative-ai";
import * as vscode from "vscode";

export class AIService {
  private client: GoogleGenerativeAI | null = null;

  constructor() {
    this.initializeClient();
  }

  private initializeClient() {
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const apiKey = config.get<string>("apiKey");

    if (apiKey) {
      this.client = new GoogleGenerativeAI(apiKey);
    }
  }

  private ensureClient(): GoogleGenerativeAI {
    if (!this.client) {
      this.initializeClient();
    }

    if (!this.client) {
      throw new Error("Gemini API key not configured.");
    }

    return this.client;
  }

  async getCompletion(prompt: string, context?: string): Promise<string> {
    const client = this.ensureClient();
    const model = client.getGenerativeModel({ model: "gemini-pro" });

    const fullPrompt = context
      ? `Context:\n${context}\n\nComplete the following:\n${prompt}`
      : prompt;

    const result = await model.generateContent(fullPrompt);
    return result.response.text();
  }

  async streamChatResponse(
    messages: Array<{ role: string; content: string }>,
    onToken: (token: string) => void
  ): Promise<void> {
    const client = this.ensureClient();
    const model = client.getGenerativeModel({ model: "gemini-pro" });

    // Convert to Gemini format
    const history = messages.slice(0, -1).map((m) => ({
      role: m.role === "user" ? "user" : "model",
      parts: [{ text: m.content }],
    }));

    const chat = model.startChat({ history });
    const lastMessage = messages[messages.length - 1].content;

    const result = await chat.sendMessageStream(lastMessage);

    for await (const chunk of result.stream) {
      onToken(chunk.text());
    }
  }

  async getChatResponse(
    messages: Array<{ role: string; content: string }>
  ): Promise<string> {
    let response = "";
    await this.streamChatResponse(messages, (token) => {
      response += token;
    });
    return response;
  }
}

export const aiService = new AIService();
```

### 4. Azure OpenAI

```typescript
// src/aiService.ts
import OpenAI from 'openai';

private initializeClient() {
    const config = vscode.workspace.getConfiguration('aiAssistant');
    const apiKey = config.get<string>('apiKey');
    const endpoint = config.get<string>('azureEndpoint');
    const deployment = config.get<string>('azureDeployment');

    if (apiKey && endpoint) {
        this.client = new OpenAI({
            apiKey,
            baseURL: `${endpoint}/openai/deployments/${deployment}`,
            defaultQuery: { 'api-version': '2024-02-01' },
            defaultHeaders: { 'api-key': apiKey }
        });
    }
}
```

Add to `package.json`:

```json
{
  "aiAssistant.azureEndpoint": {
    "type": "string",
    "description": "Azure OpenAI endpoint URL"
  },
  "aiAssistant.azureDeployment": {
    "type": "string",
    "description": "Azure OpenAI deployment name"
  }
}
```

### 5. Hugging Face Inference API

```typescript
import * as vscode from "vscode";

export class AIService {
  private apiKey: string | null = null;
  private readonly baseURL = "https://api-inference.huggingface.co/models";

  constructor() {
    this.initializeClient();
  }

  private initializeClient() {
    const config = vscode.workspace.getConfiguration("aiAssistant");
    this.apiKey = config.get<string>("apiKey") || null;
  }

  async getCompletion(prompt: string, context?: string): Promise<string> {
    if (!this.apiKey) {
      throw new Error("Hugging Face API key not configured.");
    }

    const model = "bigcode/starcoder2-15b";
    const fullPrompt = context ? `${context}\n${prompt}` : prompt;

    const response = await fetch(`${this.baseURL}/${model}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        inputs: fullPrompt,
        parameters: {
          max_new_tokens: 500,
          temperature: 0.2,
        },
      }),
    });

    const result = await response.json();
    return result[0]?.generated_text || "";
  }

  // Similar implementations for chat...
}
```

## 🔧 Multi-Provider Support

Want to support multiple providers? Create a provider interface:

```typescript
// src/providers/ILLMProvider.ts
export interface ILLMProvider {
  getCompletion(prompt: string, context?: string): Promise<string>;
  getChatResponse(
    messages: Array<{ role: string; content: string }>
  ): Promise<string>;
  streamChatResponse(
    messages: Array<{ role: string; content: string }>,
    onToken: (token: string) => void
  ): Promise<void>;
}

// src/providers/OpenAIProvider.ts
export class OpenAIProvider implements ILLMProvider {
  // ... implementation
}

// src/providers/ClaudeProvider.ts
export class ClaudeProvider implements ILLMProvider {
  // ... implementation
}

// src/aiService.ts
export class AIService {
  private provider: ILLMProvider;

  constructor() {
    const config = vscode.workspace.getConfiguration("aiAssistant");
    const providerName = config.get<string>("provider") || "openai";

    switch (providerName) {
      case "anthropic":
        this.provider = new ClaudeProvider();
        break;
      case "openai":
      default:
        this.provider = new OpenAIProvider();
        break;
    }
  }

  async getCompletion(prompt: string, context?: string): Promise<string> {
    return this.provider.getCompletion(prompt, context);
  }

  // ... delegate other methods
}
```

Add provider selection to `package.json`:

```json
{
  "aiAssistant.provider": {
    "type": "string",
    "default": "openai",
    "enum": ["openai", "anthropic", "ollama", "azure", "gemini"],
    "description": "LLM provider to use"
  }
}
```

## 💡 Tips for Each Provider

### OpenAI

- **Best for:** General purpose
- **Cost:** ~$0.15 per 1M tokens (gpt-4o-mini)
- **Speed:** Fast
- **Models:** gpt-4o, gpt-4o-mini, gpt-3.5-turbo

### Anthropic Claude

- **Best for:** Long context, reasoning
- **Cost:** ~$0.25 per 1M tokens (Haiku)
- **Speed:** Fast
- **Models:** Claude 3.5 Sonnet/Haiku, Claude 3 Opus

### Ollama (Local)

- **Best for:** Privacy, no cost, offline
- **Cost:** Free (hardware only)
- **Speed:** Depends on GPU
- **Models:** CodeLlama, DeepSeek Coder, Llama 3, etc.

### Groq

- **Best for:** Ultra-fast inference
- **Cost:** Varies
- **Speed:** Very fast
- **Models:** Llama 3, Mixtral, Gemma

### Azure OpenAI

- **Best for:** Enterprise, compliance
- **Cost:** Similar to OpenAI
- **Speed:** Fast
- **Models:** Same as OpenAI

## 🚀 Quick Test After Switching

```bash
# 1. Modify aiService.ts
# 2. Recompile
npm run compile

# 3. Press F5 to test
# 4. Try inline completion and chat
```

## ⚡ Performance Comparison

| Provider           | Avg Latency | Cost/1M Tokens | Privacy       |
| ------------------ | ----------- | -------------- | ------------- |
| OpenAI GPT-4o-mini | ~500ms      | $0.15          | Cloud         |
| Claude 3.5 Haiku   | ~400ms      | $0.25          | Cloud         |
| Groq Llama 3       | ~200ms      | Variable       | Cloud         |
| Ollama (Local)     | ~2000ms     | Free           | Local         |
| Azure OpenAI       | ~600ms      | $0.15          | Cloud/Private |

## 🔒 Privacy Considerations

**Cloud providers (OpenAI, Claude):**

- Your code is sent to their servers
- Read their data usage policies
- Consider for non-sensitive code

**Local providers (Ollama):**

- Everything stays on your machine
- No internet required
- Best for sensitive/proprietary code

**Enterprise (Azure):**

- Private deployment
- Data residency controls
- Compliance features

## 📚 Further Reading

- [OpenAI API Docs](https://platform.openai.com/docs)
- [Anthropic Claude Docs](https://docs.anthropic.com)
- [Ollama Models](https://ollama.ai/library)
- [Groq Documentation](https://groq.com/docs)
- [Azure OpenAI](https://learn.microsoft.com/en-us/azure/ai-services/openai/)

Happy coding with your preferred LLM! 🎉
