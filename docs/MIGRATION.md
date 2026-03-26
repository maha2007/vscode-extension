# 🔄 Settings Migration Guide

If you're seeing API key errors, you may need to update your settings to use the new configuration format.

## Old Settings → New Settings

### Before (Single Provider):

```json
{
  "aiAssistant.apiKey": "sk-...",
  "aiAssistant.model": "gpt-4o-mini"
}
```

### After (Multi-Provider):

```json
{
  "aiAssistant.provider": "openai",
  "aiAssistant.openaiApiKey": "sk-...",
  "aiAssistant.openaiModel": "gpt-4o-mini"
}
```

## 🚀 Quick Fix

### Option 1: Via Settings UI (Recommended)

1. **Open Settings**: `Cmd+,` (Mac) or `Ctrl+,` (Windows)
2. **Search**: `AHC Assistant`
3. **Update these settings**:
   - `AHC Assistant: Provider` → Select `openai` or `claude`
   - `AHC Assistant: Openai Api Key` → Paste your OpenAI key
   - `AHC Assistant: Openai Model` → Select your model
4. **If using Claude**:
   - `AHC Assistant: Claude Api Key` → Paste your Claude key
   - `AHC Assistant: Claude Model` → Select model

### Option 2: Via settings.json

1. **Open Command Palette**: `Cmd+Shift+P`
2. **Type**: `Preferences: Open User Settings (JSON)`
3. **Remove old settings** and **add new ones**:

```json
{
  // Remove these old settings (if present):
  // "aiAssistant.apiKey": "...",
  // "aiAssistant.model": "...",

  // Add these new settings:
  "aiAssistant.provider": "openai",
  "aiAssistant.openaiApiKey": "sk-your-openai-key",
  "aiAssistant.openaiModel": "gpt-4o-mini",

  // Optional: Add Claude
  "aiAssistant.claudeApiKey": "sk-ant-your-claude-key",
  "aiAssistant.claudeModel": "claude-3-5-sonnet-20241022"
}
```

## ✅ Verify It Works

1. **Reload Extension**:

   - Close Extension Development Host
   - Press `F5` in VS Code

2. **Test**:
   - Press `Cmd+Shift+I` to open chat
   - Check header shows: `OpenAI: gpt-4o-mini` (or your model)
   - Type a message and send

## 🎯 All Settings Explained

| Old Setting              | New Setting              | Purpose             |
| ------------------------ | ------------------------ | ------------------- |
| `apiKey`                 | `openaiApiKey`           | Your OpenAI key     |
| _(new)_                  | `claudeApiKey`           | Your Claude key     |
| _(new)_                  | `provider`               | Which AI to use     |
| `model`                  | `openaiModel`            | OpenAI model choice |
| _(new)_                  | `claudeModel`            | Claude model choice |
| `enableInlineCompletion` | `enableInlineCompletion` | Same (no change)    |
| `completionDelay`        | `completionDelay`        | Same (no change)    |

## 🐛 Still Having Issues?

### Error: "OpenAI API key not configured"

**Check these:**

1. ✅ Setting name is `openaiApiKey` (not `apiKey`)
2. ✅ Provider is set to `"openai"`
3. ✅ Key starts with `sk-` or `sk-proj-`
4. ✅ No extra spaces before/after key

**Fix:**

```json
{
  "aiAssistant.provider": "openai",
  "aiAssistant.openaiApiKey": "sk-your-key-here" // Make sure this is set
}
```

### Error: "Claude API key not configured"

**Check these:**

1. ✅ Setting name is `claudeApiKey`
2. ✅ Provider is set to `"claude"`
3. ✅ Key starts with `sk-ant-`
4. ✅ No extra spaces before/after key

**Fix:**

```json
{
  "aiAssistant.provider": "claude",
  "aiAssistant.claudeApiKey": "sk-ant-your-key-here" // Make sure this is set
}
```

### Extension Not Picking Up New Settings

1. **Reload Extension**:

   - Press `Cmd+R` in Extension Development Host
   - Or close and press `F5` again

2. **Clear Cache**:

   - Close VS Code completely
   - Reopen and press `F5`

3. **Check Settings Location**:
   - Make sure you're editing **User Settings** (not Workspace)
   - `Cmd+Shift+P` → "Preferences: Open User Settings (JSON)"

## 📋 Complete Configuration Example

Here's a complete working configuration:

```json
{
  // === AI Provider Settings ===
  "aiAssistant.provider": "openai",

  // === OpenAI Configuration ===
  "aiAssistant.openaiApiKey": "sk-proj-abcd1234...",
  "aiAssistant.openaiModel": "gpt-4o-mini",

  // === Claude Configuration (Optional) ===
  "aiAssistant.claudeApiKey": "sk-ant-xyz789...",
  "aiAssistant.claudeModel": "claude-3-5-sonnet-20241022",

  // === Feature Settings ===
  "aiAssistant.enableInlineCompletion": true,
  "aiAssistant.completionDelay": 500
}
```

## 🔄 Switching Between Providers

You can keep both API keys configured and switch easily:

**Method 1: Command**

```
Cmd+Shift+P → "AI: Switch Provider (OpenAI/Claude)"
```

**Method 2: Settings**

```json
{
  "aiAssistant.provider": "openai" // or "claude"
}
```

## 🎉 You're All Set!

Once you've updated your settings:

1. Reload the extension (`Cmd+R` or close and `F5`)
2. Open chat (`Cmd+Shift+I`)
3. Start coding with AI! 🚀

---

**Need more help?** Check:

- [GETTING_STARTED.md](./GETTING_STARTED.md) - Setup guide
- [CLAUDE_SETUP.md](./CLAUDE_SETUP.md) - Claude-specific setup
- [README.md](./README.md) - Full documentation
