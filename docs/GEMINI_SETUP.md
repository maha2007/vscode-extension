# Gemini Setup Guide

This guide will help you set up and use Google's Gemini AI models with the AHC Assistant VSCode extension.

## Overview

The AHC Assistant extension now supports **Google Gemini**, Google's most capable AI model family, including:

- **Gemini 1.5 Pro** - Most capable model with large context window (1M tokens)
- **Gemini 1.5 Flash** - Fast and efficient for quick responses
- **Gemini Pro** - Original balanced performance model

### Key Features with Gemini

✅ **Agentic Tool Execution** - Create files, run commands, and more
✅ **Streaming Responses** - Real-time token streaming for faster feedback
✅ **Large Context Window** - Up to 1 million tokens with Gemini 1.5 Pro
✅ **Function Calling** - Native support for tool execution
✅ **Multi-modal Support** - Ready for image/video inputs (future feature)

## Getting Your Gemini API Key

### Step 1: Get an API Key

1. Visit [Google AI Studio](https://makersuite.google.com/app/apikey)
2. Sign in with your Google account
3. Click **"Get API Key"** or **"Create API Key"**
4. Copy the generated API key

**Note:** Gemini API has a generous free tier with:
- 15 requests per minute (RPM)
- 1 million tokens per minute (TPM)
- 1,500 requests per day (RPD)

For higher limits, you can upgrade to a paid plan.

### Step 2: Configure in VSCode

1. Open VSCode Settings:
   - **Windows/Linux:** `Ctrl+,`
   - **Mac:** `Cmd+,`

2. Search for `"AI Assistant"`

3. Find **"AI Assistant: Gemini API Key"** and paste your API key

4. Set **"AI Assistant: Provider"** to `"gemini"`

5. (Optional) Choose your preferred model in **"AI Assistant: Gemini Model"**

## Quick Setup via Command Palette

1. Press `Cmd+Shift+P` (Mac) or `Ctrl+Shift+P` (Windows/Linux)
2. Type: `AI: Switch Provider`
3. Select **"Gemini"**
4. When prompted, enter your API key

## Configuration Settings

### Available Models

```json
{
  "aiAssistant.geminiModel": "gemini-1.5-pro"
}
```

**Options:**
- `gemini-1.5-pro` - Best for complex tasks, large context (default)
- `gemini-1.5-flash` - Faster responses, good for most tasks
- `gemini-pro` - Original model, balanced performance

### Provider Selection

```json
{
  "aiAssistant.provider": "gemini"
}
```

You can switch between `"openai"`, `"claude"`, and `"gemini"`.

### Enable Agentic Tools

```json
{
  "aiAssistant.enableAgenticTools": true
}
```

When enabled, Gemini can:
- Create and modify files
- Execute terminal commands
- Read directories
- Kill processes on ports

**⚠️ Security:** You'll be prompted to confirm each action before execution.

## Usage Examples

### 1. Inline Code Completions

Just start typing in any file. Gemini will provide intelligent suggestions based on context.

```typescript
// Start typing...
function calculateTotal(
  // Gemini suggests: items: number[], tax: number): number {
```

### 2. Interactive Chat

Press `Cmd+Shift+I` (Mac) or `Ctrl+Shift+I` (Windows) to open the chat panel.

**Example prompts:**

```
"Create a React component for a user profile card"

"Explain this function and suggest improvements"

"Help me debug this TypeScript error"

"Create a new Express route for user authentication"
```

### 3. Agentic Tasks (Tool Execution)

With agentic tools enabled, Gemini can perform actions:

**Example:**
```
User: "Create a new file called utils.ts with helper functions for string manipulation"

Gemini:
🔧 Using tool: create_file

[Shows confirmation dialog]
- Tool: create_file
- Path: utils.ts
- Content: [preview of file content]

[After confirmation, file is created]
```

## Model Comparison

| Model | Speed | Intelligence | Context Window | Cost | Best For |
|-------|-------|--------------|----------------|------|----------|
| **Gemini 1.5 Pro** | Medium | Highest | 1M tokens | Medium | Complex tasks, large codebases |
| **Gemini 1.5 Flash** | Fast | High | 1M tokens | Low | Most coding tasks |
| **Gemini Pro** | Medium | Medium | 32K tokens | Low | Basic tasks |

## Troubleshooting

### "Invalid Gemini API key"

**Solution:**
1. Verify your API key at [Google AI Studio](https://makersuite.google.com/app/apikey)
2. Make sure you copied the entire key
3. Check that there are no extra spaces
4. Regenerate a new key if needed

### "Rate limit exceeded" or "429 Too Many Requests"

**Error Message:**
```
Error: You exceeded your current quota, please check your plan and billing details
```

**Solutions:**

1. **Check if you have a valid API key:**
   - Go to https://aistudio.google.com/app/apikey
   - Verify your API key is active
   - Create a new key if needed

2. **Free tier limits:**
   - 15 requests per minute (RPM)
   - 1 million tokens per minute (TPM)
   - 1,500 requests per day (RPD)
   - Wait a few minutes if you hit the limit

3. **Quota exhausted:**
   - Check your usage at https://aistudio.google.com/app/usage
   - Free tier may have monthly limits
   - You may need to enable billing for higher limits

4. **API not enabled:**
   - Go to https://console.cloud.google.com/
   - Enable the "Generative Language API"
   - Make sure your project has billing enabled (even for free tier)

5. **Use a different model:**
   - Try `gemini-1.5-flash` (faster, lower quota usage)
   - Or `gemini-pro` (legacy but stable)

**To fix immediately:**
- Delete your current API key
- Create a new API key at https://aistudio.google.com/app/apikey
- Update your settings with the new key
- Try again with `gemini-1.5-flash` model

### "Model not found"

**Solution:**
- Ensure you're using a valid model name
- Check your region - some models may not be available in all regions
- Update the extension to the latest version

### No completions appearing

**Solution:**
1. Check that `"aiAssistant.enableInlineCompletion"` is set to `true`
2. Verify your API key is correctly configured
3. Check the Debug Console (`Cmd+Shift+Y`) for errors
4. Try reloading VSCode

## Comparison with Other Providers

### Gemini vs OpenAI (GPT-4)

**Gemini Advantages:**
- ✅ Larger context window (1M vs 128K)
- ✅ Lower cost for similar performance
- ✅ Better multi-modal capabilities
- ✅ Generous free tier

**OpenAI Advantages:**
- ✅ More mature ecosystem
- ✅ Better documentation
- ✅ More third-party integrations

### Gemini vs Claude

**Gemini Advantages:**
- ✅ Larger context window (1M vs 200K)
- ✅ Faster response times
- ✅ Lower cost

**Claude Advantages:**
- ✅ Better at following complex instructions
- ✅ More helpful refusals
- ✅ Better code quality in some cases

## Advanced Configuration

### Using Multiple Providers

You can switch between providers at any time:

```bash
Cmd+Shift+P → "AI: Switch Provider" → Select provider
```

Your API keys are stored separately, so you can configure all three providers and switch between them as needed.

### Custom System Prompts

The extension automatically provides optimized system prompts for Gemini, including:
- Tool usage instructions
- Code formatting guidelines
- Context awareness

### Performance Tuning

For faster responses with less accuracy:
```json
{
  "aiAssistant.geminiModel": "gemini-1.5-flash"
}
```

For maximum accuracy with larger tasks:
```json
{
  "aiAssistant.geminiModel": "gemini-1.5-pro"
}
```

## Privacy & Security

### Data Handling

- API requests are sent directly from your VSCode to Google's servers
- No data is stored by the extension (except in optional chat logs)
- Your API key is encrypted by VSCode's settings storage

### API Key Security

- API keys are stored in VSCode's secure settings
- Never commit your `settings.json` with API keys to version control
- Rotate your API keys regularly

### Agentic Tool Safety

When agentic tools are enabled:
- **Every tool execution requires explicit confirmation**
- You can review the exact command/file content before approval
- You can deny any action you find suspicious
- All tool executions are logged to `logs/` directory

## Support & Resources

### Official Documentation
- [Google AI Studio](https://makersuite.google.com/)
- [Gemini API Docs](https://ai.google.dev/docs)
- [Pricing](https://ai.google.dev/pricing)

### Extension Documentation
- [Main README](../README.md)
- [Architecture Guide](./ARCHITECTURE.md)
- [Getting Started](./GETTING_STARTED.md)
- [Agentic Mode](./AGENTIC_MODE.md)

### Getting Help

If you encounter issues:
1. Check this guide's Troubleshooting section
2. Check the Debug Console in VSCode (`Cmd+Shift+Y`)
3. Review chat logs in workspace `logs/` directory
4. Report issues on GitHub

## Best Practices

### 1. Choose the Right Model

- **Quick edits:** Use Gemini 1.5 Flash
- **Complex refactoring:** Use Gemini 1.5 Pro
- **Large codebase exploration:** Use Gemini 1.5 Pro (1M context)

### 2. Provide Clear Context

Include relevant information in your prompts:
```
"Looking at the UserService.ts file, can you add a new method
to validate email addresses using regex?"
```

### 3. Use Agentic Mode Wisely

- Enable for tasks that require file operations
- Review each action before confirming
- Disable if you only need Q&A assistance

### 4. Manage Costs

Even with the free tier:
- Be mindful of rate limits
- Use Flash model for routine tasks
- Reserve Pro model for complex operations

## FAQ

**Q: Can I use Gemini for free?**
A: Yes! Gemini has a generous free tier (15 RPM, 1,500 RPD).

**Q: Which model should I use?**
A: Start with Gemini 1.5 Flash for most tasks. Use Pro for complex operations.

**Q: Does Gemini support tool execution?**
A: Yes! Gemini has native function calling support and works with all agentic tools.

**Q: How do I switch between providers?**
A: Use `Cmd+Shift+P` → "AI: Switch Provider" or change in settings.

**Q: Is my code sent to Google?**
A: Only the context you provide (selected code, prompts) is sent to Google's API.

**Q: Can I use multiple API keys?**
A: You can configure keys for all providers and switch between them.

## What's Next?

Now that you have Gemini configured:

1. Try inline completions by typing in a file
2. Open the chat panel with `Cmd+Shift+I`
3. Test agentic capabilities with file creation tasks
4. Explore different models for different tasks

Happy coding with Gemini! 🚀
