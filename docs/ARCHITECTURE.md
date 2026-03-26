# Architecture & Comparison

## How It Compares

### vs GitHub Copilot

| Feature                | This Extension            | GitHub Copilot      |
| ---------------------- | ------------------------- | ------------------- |
| Inline completions     | ✅ Yes                    | ✅ Yes              |
| Chat interface         | ✅ Yes                    | ✅ Yes (in VS Code) |
| Multi-line suggestions | ⚠️ Basic                  | ✅ Advanced         |
| Custom LLM             | ✅ Easy to swap           | ❌ Locked to OpenAI |
| Cost                   | 💰 Pay per use            | 💰 $10-19/month     |
| Local models           | ✅ Yes (modify aiService) | ❌ No               |
| Context awareness      | ✅ Good                   | ✅ Excellent        |

### vs Cursor

| Feature            | This Extension       | Cursor                  |
| ------------------ | -------------------- | ----------------------- |
| Native editor      | ❌ No (uses VS Code) | ✅ Yes (forked VS Code) |
| Chat interface     | ✅ Yes               | ✅ Yes                  |
| Inline completions | ✅ Yes               | ✅ Yes                  |
| Cmd+K quick edits  | ⚠️ Basic             | ✅ Advanced             |
| Custom LLM         | ✅ Easy              | ✅ Yes                  |
| Cost               | 💰 Your API costs    | 💰 $20/month Pro        |
| Codebase indexing  | ❌ No                | ✅ Yes                  |

## Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│                    VS Code Extension                     │
├─────────────────────────────────────────────────────────┤
│                                                          │
│  ┌──────────────┐      ┌──────────────────────────┐   │
│  │  extension.ts │      │   User Interface          │   │
│  │  (Main)       │      ├──────────────────────────┤   │
│  └──────┬───────┘      │ • Activity Bar Icon       │   │
│         │              │ • Chat Webview Panel       │   │
│         │              │ • Inline Suggestions       │   │
│         │              │ • Commands & Shortcuts     │   │
│         │              └──────────────────────────┘   │
│         │                                             │
│  ┌──────▼───────────────────────────────────────────┐  │
│  │         Provider Layer                            │  │
│  ├──────────────────────────────────────────────────┤  │
│  │                                                   │  │
│  │  ┌─────────────────┐   ┌────────────────────┐  │  │
│  │  │ completionProvider│  │  chatProvider      │  │  │
│  │  │                  │   │                     │  │  │
│  │  │ • Listen to typing│  │ • Webview UI       │  │  │
│  │  │ • Gather context │   │ • Message handling │  │  │
│  │  │ • Debouncing     │   │ • Streaming        │  │  │
│  │  │ • Show suggestions│  │ • Code insertion   │  │  │
│  │  └─────────┬────────┘   └────────┬───────────┘  │  │
│  │            │                     │              │  │
│  └────────────┼─────────────────────┼──────────────┘  │
│               │                     │                  │
│  ┌────────────▼─────────────────────▼──────────────┐  │
│  │              aiService.ts                         │  │
│  │  ┌──────────────────────────────────────────┐   │  │
│  │  │ • OpenAI API Client                       │   │  │
│  │  │ • Model selection (gpt-4o, gpt-4o-mini)  │   │  │
│  │  │ • Streaming support                       │   │  │
│  │  │ • Error handling                          │   │  │
│  │  │ • Configuration management                │   │  │
│  │  └──────────────────────────────────────────┘   │  │
│  └──────────────────────┬───────────────────────────┘  │
│                         │                              │
└─────────────────────────┼──────────────────────────────┘
                          │
                          ▼
              ┌───────────────────────┐
              │   OpenAI API          │
              │   (or custom LLM)     │
              └───────────────────────┘
```

## Key Components

### 1. extension.ts

**Purpose:** Entry point and orchestration

- Activates the extension
- Registers providers and commands
- Handles configuration
- Manages subscriptions

**Key Methods:**

- `activate()` - Called when extension starts
- `deactivate()` - Cleanup when extension stops

### 2. completionProvider.ts

**Purpose:** Inline code completions (Copilot-style)

**How it works:**

1. Listens to typing events via `InlineCompletionItemProvider`
2. Debounces to avoid excessive API calls
3. Gathers context (current line + previous lines)
4. Sends to AI service
5. Cleans and formats the response
6. Shows as ghost text suggestion

**Key Features:**

- Configurable delay
- Context-aware (uses surrounding code)
- Supports any language
- Can be toggled on/off

### 3. chatProvider.ts

**Purpose:** Interactive chat interface (Cursor-style)

**Components:**

- **WebviewViewProvider:** Manages the webview lifecycle
- **HTML/CSS/JavaScript:** Embedded chat UI
- **Message Handling:** Bidirectional communication

**Features:**

- Markdown formatting with code blocks
- Streaming responses (tokens appear in real-time)
- Insert code directly into editor
- Context-aware (includes file/selection info)
- Conversation history

### 4. aiService.ts

**Purpose:** LLM communication layer

**Key Methods:**

- `getCompletion()` - Single completion (for inline)
- `getChatResponse()` - Full response (for chat)
- `streamChatResponse()` - Streaming response

**Easy to Extend:**

```typescript
// Example: Add Anthropic Claude
import Anthropic from '@anthropic-ai/sdk';

private anthropicClient: Anthropic;

async getClaudeCompletion(prompt: string) {
  const message = await this.anthropicClient.messages.create({
    model: 'claude-3-5-sonnet-20241022',
    max_tokens: 1024,
    messages: [{ role: 'user', content: prompt }]
  });
  return message.content;
}
```

## Data Flow

### Inline Completion Flow

```
1. User types → VS Code fires event
2. completionProvider.provideInlineCompletionItems()
3. Gather context (current line + history)
4. aiService.getCompletion(context)
5. OpenAI API call
6. Clean response (remove markdown, trim)
7. Return InlineCompletionItem
8. VS Code shows as ghost text
9. User accepts with Tab/Enter
```

### Chat Flow

```
1. User sends message via webview
2. chatProvider receives message
3. Add to conversation history
4. Check for editor context (selection/file)
5. aiService.streamChatResponse()
6. OpenAI streaming API
7. For each token:
   - Send to webview
   - Append to UI
8. On complete:
   - Add to history
   - Format code blocks
   - Add "Insert" buttons
```

## Configuration

Settings are stored in VS Code's configuration system:

```typescript
// Read setting
const config = vscode.workspace.getConfiguration("aiAssistant");
const apiKey = config.get<string>("apiKey");

// Write setting
config.update(
  "enableInlineCompletion",
  true,
  vscode.ConfigurationTarget.Global
);
```

## Performance Considerations

1. **Debouncing:** Completions wait 500ms after typing stops
2. **Context Limiting:** Only send last 10-20 lines, not entire file
3. **Cancellation:** Support for cancellation tokens
4. **Streaming:** Chat uses streaming to feel responsive
5. **Lazy Loading:** Providers only activate when needed

## Security

- API keys stored in VS Code settings (encrypted by VS Code)
- No telemetry or data collection
- All communication with AI is direct (no proxy)
- Code context only sent when you trigger actions

## Extension Points

Want to extend this? Easy places to add features:

1. **Add more providers:**

   - Hover provider (show AI explanations on hover)
   - Code actions (AI-powered quick fixes)
   - Diagnostics (AI linting)

2. **Enhance context:**

   - Include imported files
   - Add git history
   - Scan workspace for relevant code

3. **Better UI:**

   - Syntax highlighting in chat
   - Diff view for suggestions
   - Settings page in webview

4. **More AI features:**
   - Code review
   - Test generation
   - Documentation generation
   - Refactoring suggestions

## Testing Strategy

```bash
# Manual testing
npm run watch  # Terminal 1
# Press F5 to launch Extension Development Host

# Test inline completions
1. Create test.js
2. Type "function add" - wait for suggestion

# Test chat
1. Cmd+Shift+I to open chat
2. Ask "write a sorting function"
3. Check response and insert button
```

## Deployment

```bash
# Development
npm run watch

# Production build
npm run compile

# Package
npm run package
# Creates .vsix file

# Install locally
code --install-extension ai-code-assistant-0.0.1.vsix

# Publish (requires publisher account)
vsce publish
```

## Future Enhancements

**Easy wins:**

- [ ] Add more keyboard shortcuts
- [ ] Better error messages
- [ ] Loading indicators
- [ ] Settings UI page

**Medium complexity:**

- [ ] Multi-file context
- [ ] Caching frequent completions
- [ ] Workspace indexing
- [ ] Custom prompts

**Advanced:**

- [ ] Fine-tuned models
- [ ] Local model support (GGUF, etc.)
- [ ] Code search and RAG
- [ ] Multi-agent system

## Conclusion

This extension provides the **shortest path** to building a Cursor/Copilot-like experience:

✅ **Simple architecture** (4 main files)
✅ **Modern APIs** (VS Code 1.80+)
✅ **Easy to customize** (well-commented code)
✅ **Production-ready** (error handling, streaming, etc.)

You can have it running in **< 5 minutes** and extend it to match your exact needs!
