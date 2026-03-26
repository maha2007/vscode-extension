# AI Code Assistant

A VS Code extension that provides AI-powered code completion and chat assistance, similar to GitHub Copilot and Cursor.

## Features

✨ **Inline Code Completions** - Get intelligent code suggestions as you type
💬 **AI Chat Panel** - Ask questions about your code and get instant answers
🚀 **Code Generation** - Generate code with natural language prompts
🔄 **Context-Aware** - Uses your current file and selection for better responses

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Get an OpenAI API Key

1. Go to [OpenAI API Keys](https://platform.openai.com/api-keys)
2. Create a new API key
3. Copy it for the next step

### 3. Configure the Extension

Open VS Code settings and search for "AHC Assistant":

- Set `aiAssistant.apiKey` to your OpenAI API key
- Choose your preferred model (default: `gpt-4o-mini`)

### 4. Development Mode

```bash
# Compile the extension
npm run compile

# Or watch for changes
npm run watch
```

Then press `F5` to launch the extension in a new VS Code window.

### 5. Package the Extension

```bash
npm run package
```

This creates a `.vsix` file you can install in VS Code.

## Usage

### Inline Completions

Just start typing! The extension will automatically suggest completions after a short delay (500ms by default).

### Chat Assistant

- Press `Cmd+Shift+I` (Mac) or `Ctrl+Shift+I` (Windows/Linux)
- Or click the AI icon in the activity bar
- Ask questions about your code
- Select code in your editor before asking for context-aware help

### Commands

- `AI: Open Chat` - Open the chat panel
- `AI: Toggle Inline Completion` - Enable/disable inline completions
- `AI: Generate Code` - Generate code at cursor position

## Settings

| Setting                              | Description                             | Default                      |
| ------------------------------------ | --------------------------------------- | ---------------------------- |
| `aiAssistant.provider`               | AI provider (openai/claude)             | `openai`                     |
| `aiAssistant.openaiApiKey`           | Your OpenAI API key                     | (empty)                      |
| `aiAssistant.openaiModel`            | OpenAI model to use                     | `gpt-4o-mini`                |
| `aiAssistant.claudeApiKey`           | Your Claude API key                     | (empty)                      |
| `aiAssistant.claudeModel`            | Claude model to use                     | `claude-3-5-sonnet-20240620` |
| `aiAssistant.enableInlineCompletion` | Enable inline completions               | `true`                       |
| `aiAssistant.completionDelay`        | Delay before triggering completion (ms) | `500`                        |

## 🤖 AI Provider Support

The extension supports **multiple AI providers** out of the box:

### ✅ Built-in Providers

#### OpenAI (Default)

- Models: GPT-4o, GPT-4o-mini, GPT-3.5-turbo
- Best for: Quick completions, cost efficiency
- Setup: Add your OpenAI API key in settings

#### Claude (Anthropic) 🤖

- Models: Claude 3.5 Sonnet, Haiku, Opus
- Best for: Complex reasoning, **agentic tasks with tool use**, long context (200K tokens)
- **Agentic Mode**: Claude can execute commands and create files for you!
- Setup: Add your Claude API key and switch provider

**✨ NEW: Agentic Mode** - Claude can now take actions:

- Execute terminal commands (`npm install`, `mkdir`, etc.)
- Create and modify files
- Read project files
- All with confirmation dialogs for safety

See **[AGENTIC_MODE.md](./AGENTIC_MODE.md)** for the complete guide!

### 🔄 Switching Providers

**Via Command Palette:**

```
Cmd+Shift+P → "AI: Switch Provider (OpenAI/Claude)"
```

**Via Settings:**

```json
{
  "aiAssistant.provider": "claude", // or "openai"
  "aiAssistant.claudeApiKey": "sk-ant-...",
  "aiAssistant.openaiApiKey": "sk-..."
}
```

See **[CLAUDE_SETUP.md](./CLAUDE_SETUP.md)** for detailed Claude integration guide.

### 🔌 Other Providers

You can also use:

- **Local LLMs** - Ollama, LM Studio, llama.cpp
- **Azure OpenAI** - Enterprise deployment
- **Other APIs** - Any OpenAI-compatible endpoint

See **[ALTERNATIVE_LLMS.md](./ALTERNATIVE_LLMS.md)** for guides.

## Cost Optimization

- Use `gpt-4o-mini` for most tasks (cheapest)
- Use `gpt-4o` for complex problems
- Adjust `completionDelay` to reduce API calls
- Disable inline completion when not needed

## Troubleshooting

**No completions appearing:**

- Check that `aiAssistant.enableInlineCompletion` is true
- Verify your API key is set correctly
- Check the Debug Console for errors

**API errors:**

- Verify your API key is valid
- Check your OpenAI account has credits
- Try a different model

**Extension not activating:**

- Run `npm run compile`
- Check for TypeScript errors
- Reload the extension development host

## Development

```bash
# Install dependencies
npm install

# Compile
npm run compile

# Watch mode
npm run watch

# Lint
npm run lint

# Package
npm run package
```

## Architecture

- `extension.ts` - Main entry point, registers providers and commands
- `aiService.ts` - Handles OpenAI API communication
- `completionProvider.ts` - Inline completion provider (Copilot-like)
- `chatProvider.ts` - Webview-based chat interface (Cursor-like)

## License

MIT

## Contributing

Contributions welcome! Feel free to open issues or PRs.
