# 🤖 Claude Integration Guide

Your extension now supports **Claude** for advanced agentic capabilities alongside OpenAI!

## 🎯 What You Get with Claude

✨ **Dual Provider Support**

- Switch between OpenAI and Claude anytime
- Each provider has its own API key and model settings
- Seamless switching without data loss

🧠 **Agentic Capabilities** (Claude-specific)

- Multi-step reasoning
- Complex task breakdown
- Better context understanding
- Longer context windows (200K tokens)

## 🚀 Quick Setup

### 1. Get Your Claude API Key

1. Visit: **https://console.anthropic.com/**
2. Sign up or log in
3. Go to **API Keys**
4. Create a new key
5. Copy it (starts with `sk-ant-...`)

### 2. Configure in VS Code

**Option A: Via Settings UI**

1. Press `Cmd+,` (Settings)
2. Search: **"AHC Assistant"**
3. Find **"AHC Assistant: Provider"** → Select **"claude"**
4. Find **"AHC Assistant: Claude Api Key"** → Paste your key
5. Choose your model (default: `claude-3-5-sonnet-20241022`)

**Option B: Via Command**

1. Press `Cmd+Shift+P`
2. Type: **"AI: Switch Provider"**
3. Select **"Claude"**
4. Then set API key in settings

### 3. Test It!

1. **Reload extension**: Close Extension Development Host and press `F5`
2. **Open chat**: `Cmd+Shift+I`
3. **Check header**: Should show "Claude: claude-3-5-sonnet-20241022"
4. **Ask something**: "Write a complex algorithm"

## ⚙️ Available Models

### Claude 3.5 Sonnet (Recommended)

```
Model: claude-3-5-sonnet-20240620
Best for: Complex reasoning, coding, long context
Cost: ~$3 per 1M tokens (input)
```

### Claude 3.5 Haiku (Fast & Cheap)

```
Model: claude-3-5-haiku-20241022
Best for: Simple tasks, quick responses
Cost: ~$0.25 per 1M tokens
```

### Claude 3 Opus (Most Powerful)

```
Model: claude-3-opus-20240229
Best for: Hardest tasks, maximum quality
Cost: ~$15 per 1M tokens
```

## 🔄 Switching Providers

### Method 1: Command Palette

```
1. Cmd+Shift+P
2. "AI: Switch Provider (OpenAI/Claude)"
3. Select provider
4. Reload extension (Cmd+R in Extension Development Host)
```

### Method 2: Settings

```json
{
  "aiAssistant.provider": "claude" // or "openai"
}
```

## 🎨 Current Configuration

Your `package.json` now includes:

```json
{
  "aiAssistant.provider": "openai", // Default provider
  "aiAssistant.openaiApiKey": "sk-...", // OpenAI key
  "aiAssistant.openaiModel": "gpt-4o-mini", // OpenAI model
  "aiAssistant.claudeApiKey": "sk-ant-...", // Claude key
  "aiAssistant.claudeModel": "claude-3-5-sonnet-20240620" // Claude model
}
```

## 💡 When to Use Each Provider

### Use OpenAI (GPT-4o-mini) for:

- ✅ Quick completions
- ✅ Simple tasks
- ✅ Cost efficiency
- ✅ Fast responses

### Use Claude (Sonnet 3.5) for:

- ✅ Complex multi-step tasks
- ✅ Large codebases (long context)
- ✅ Better reasoning
- ✅ Agentic workflows

## 🔧 Architecture

```
┌────────────────────────────────────┐
│     AI Service (aiService.ts)      │
│  ┌──────────────────────────────┐ │
│  │  Provider Interface          │ │
│  │  (ILLMProvider)              │ │
│  └──────────┬───────────────────┘ │
│             │                      │
│    ┌────────┴────────┐            │
│    │                 │            │
│  ┌─▼──────────┐  ┌──▼──────────┐ │
│  │ OpenAI     │  │ Claude      │ │
│  │ Provider   │  │ Provider    │ │
│  │            │  │ (Agentic)   │ │
│  └────────────┘  └─────────────┘ │
└────────────────────────────────────┘
```

## 🎯 Provider Files

```
src/
├── aiService.ts              # Main service (provider manager)
├── providers/
│   ├── ILLMProvider.ts      # Provider interface
│   ├── OpenAIProvider.ts    # OpenAI implementation
│   └── ClaudeProvider.ts    # Claude implementation (+ agentic)
```

## 🧪 Testing Both Providers

### Test OpenAI:

```typescript
// In settings
"aiAssistant.provider": "openai"
```

Ask: "Write a simple function"

### Test Claude:

```typescript
// In settings
"aiAssistant.provider": "claude"
```

Ask: "Break down a complex algorithm into steps and implement it"

## 💰 Cost Comparison

| Provider | Model       | Cost (1M tokens) | Speed     | Context |
| -------- | ----------- | ---------------- | --------- | ------- |
| OpenAI   | gpt-4o-mini | $0.15            | Fast      | 128K    |
| OpenAI   | gpt-4o      | $2.50            | Medium    | 128K    |
| Claude   | Haiku 3.5   | $0.25            | Very Fast | 200K    |
| Claude   | Sonnet 3.5  | $3.00            | Fast      | 200K    |
| Claude   | Opus 3      | $15.00           | Medium    | 200K    |

## 🔐 API Key Safety

Both API keys are stored securely in VS Code settings:

- Encrypted at rest
- Not shared
- Not logged

## 🚨 Troubleshooting

### "Invalid API key" Error

- Check key starts with `sk-ant-...` for Claude
- Check key is pasted correctly (no spaces)
- Verify key is active in console

### Model Not Found

- Make sure you selected a valid Claude model
- Try `claude-3-5-sonnet-20241022` (default)

### Provider Not Switching

- Reload Extension Development Host (`Cmd+R`)
- Or close and press `F5` again

## 🎉 You're All Set!

You now have:

- ✅ **Dual AI providers** (OpenAI + Claude)
- ✅ **Easy switching** (command or settings)
- ✅ **Agentic capabilities** (Claude)
- ✅ **Cost flexibility** (choose based on task)

**Next:** Press `F5`, switch to Claude, and try a complex agentic task! 🚀

---

**Pro Tip:** Keep both API keys configured so you can switch providers instantly based on the task complexity!
