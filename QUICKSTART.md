# 🚀 Quick Start Guide

Get your AI Code Assistant running in **3 minutes**!

## Step 1: Install Dependencies

```bash
npm install
```

## Step 2: Get an API Key

1. Visit [OpenAI API Keys](https://platform.openai.com/api-keys)
2. Create a new API key
3. Copy it

## Step 3: Test the Extension

1. Press `F5` in VS Code (this will open a new window)
2. In the new window, open Command Palette (`Cmd+Shift+P`)
3. Type "Preferences: Open Settings (UI)"
4. Search for "AI Assistant"
5. Paste your API key in `aiAssistant.apiKey`

## Step 4: Try It Out!

### Test Inline Completion

1. Create a new file: `test.js`
2. Start typing: `function calculateTotal(`
3. Wait ~500ms and you'll see AI suggestions appear!

### Test Chat

1. Press `Cmd+Shift+I` (or `Ctrl+Shift+I` on Windows)
2. Type: "Write a function to reverse a string"
3. Click "Insert" to add the code to your file

## Step 5: Package for Production

```bash
npm run package
```

This creates `ai-code-assistant-0.0.1.vsix`

Install it with:

```bash
code --install-extension ai-code-assistant-0.0.1.vsix
```

## 🎯 What You Get

✅ **Inline completions** like GitHub Copilot
✅ **AI chat interface** like Cursor
✅ **Context-aware** suggestions
✅ **Works with any programming language**
✅ **Fully customizable**

## 💡 Pro Tips

1. **Select code** before asking questions in chat for better context
2. Adjust `completionDelay` in settings if suggestions are too fast/slow
3. Use `gpt-4o-mini` for speed and cost, `gpt-4o` for quality
4. Toggle completions with `Cmd+Shift+P` > "AI: Toggle Inline Completion"

## 🔧 Troubleshooting

**No suggestions appearing?**

- Make sure API key is set
- Check Debug Console (`Cmd+Shift+Y`) for errors
- Try increasing the `completionDelay`

**Slow responses?**

- Switch to `gpt-4o-mini` model
- Check your internet connection
- Verify OpenAI service status

## 🌟 Next Steps

- **Customize the system prompts** in `src/aiService.ts`
- **Add more models** (Claude, local LLMs, etc.)
- **Improve context gathering** in `src/completionProvider.ts`
- **Add more UI features** in `src/chatProvider.ts`

Enjoy your AI-powered coding experience! 🎉
