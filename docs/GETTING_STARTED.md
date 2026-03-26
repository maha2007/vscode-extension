# 🚀 Getting Started - Visual Guide

## Step-by-Step Setup

### 📦 Step 1: You Already Have Everything!

Your project is **ready to run**. All dependencies are installed and code is compiled.

```
✅ TypeScript compiled
✅ Dependencies installed
✅ VS Code configs ready
✅ Documentation complete
```

### 🔑 Step 2: Get Your API Key (2 minutes)

1. Open your browser
2. Go to: **https://platform.openai.com/api-keys**
3. Sign in (or create free account)
4. Click **"Create new secret key"**
5. Copy the key (starts with `sk-...`)

> 💡 **First time?** You get $5 free credits to test!

### 🎮 Step 3: Launch the Extension

**In VS Code:**

1. Press `F5` on your keyboard

   - This launches "Extension Development Host"
   - A new VS Code window will open

2. **Alternative:** Click on Run & Debug icon (left sidebar) → Click green play button

```
┌─────────────────────────────────────┐
│  🔍 Run & Debug                     │
├─────────────────────────────────────┤
│  ▶️  Run Extension                  │  ← Click this
└─────────────────────────────────────┘
```

### ⚙️ Step 4: Configure API Key

**In the NEW window that just opened:**

#### Method 1: Via Settings UI (Easiest)

1. Press `Cmd+,` (Mac) or `Ctrl+,` (Windows)
2. Search for: `AHC Assistant`
3. Find `AHC Assistant: Api Key`
4. Paste your API key
5. Done! ✨

#### Method 2: Via Command Palette

1. Press `Cmd+Shift+P` (Mac) or `Ctrl+Shift+P` (Windows)
2. Type: `Preferences: Open Settings`
3. Search: `aiAssistant.apiKey`
4. Enter your key

#### Method 3: Via settings.json

1. Press `Cmd+Shift+P`
2. Type: `Preferences: Open User Settings (JSON)`
3. Add:

```json
{
  "aiAssistant.apiKey": "sk-your-key-here",
  "aiAssistant.model": "gpt-4o-mini"
}
```

### ✅ Step 5: Verify It Works

#### Test 1: Inline Completion (30 seconds)

1. Create new file: `test.js`
2. Type this:

```javascript
function calculateSum(a, b
```

3. **Wait 1 second**
4. You should see gray ghost text appear!
5. Press `Tab` to accept it

**Expected result:**

```javascript
function calculateSum(a, b) {
  return a + b;
}
```

#### Test 2: Chat Interface (30 seconds)

1. Press `Cmd+Shift+I` (Mac) or `Ctrl+Shift+I` (Windows)
   - Chat panel opens on the right
2. Type: `Write a function to reverse a string`
3. Press Enter
4. Watch AI respond in real-time! 🤖
5. Click **"Insert"** button to add code to your file

#### Test 3: Code Generation (30 seconds)

1. Open Command Palette: `Cmd+Shift+P`
2. Type: `AI: Generate Code`
3. Enter: `Create a class for a todo item with title and completed properties`
4. Code appears at cursor! 🎉

## 🎯 What Each Feature Does

### 1. Inline Completion (Copilot Mode)

```javascript
// You type:
const users = [
  { name: "Alice", age: 25 },
  { name: "Bob", age: 30 },
];

function getOldest(
  // AI suggests: (appears as gray text)
  users
) {
  return users.reduce((oldest, user) =>
    user.age > oldest.age ? user : oldest
  );
}
```

**How it works:**

- Activates automatically while typing
- Uses surrounding code as context
- Shows suggestions as gray "ghost text"
- Press `Tab` or `Enter` to accept
- Press `Esc` to dismiss

**Settings:**

- `enableInlineCompletion` - Turn on/off
- `completionDelay` - How long to wait (default: 500ms)

### 2. Chat Interface (Cursor Mode)

```
┌────────────────────────────────────┐
│  AHC Assistant                  [Clear] │
├────────────────────────────────────┤
│                                    │
│  You: How do I sort this array?    │
│                                    │
│  AI: Here's how to sort an array:  │
│                                    │
│  ┌────────────────────────────┐  │
│  │ JavaScript           [Insert]│  │
│  ├────────────────────────────┤  │
│  │ const sorted = arr.sort()  │  │
│  └────────────────────────────┘  │
│                                    │
├────────────────────────────────────┤
│  Ask me anything... 💬        [Send]│
└────────────────────────────────────┘
```

**How it works:**

- Full conversation with AI
- Automatically includes current file context
- Includes selected code if any
- Streaming responses (see tokens appear live)
- Click "Insert" to add code to editor

**Keyboard shortcut:**

- `Cmd+Shift+I` (Mac)
- `Ctrl+Shift+I` (Windows)

### 3. Generate Code Command

**Use when:**

- You want to generate code at cursor
- You have a specific request
- You want explicit generation (not auto-suggest)

**How:**

1. Place cursor where you want code
2. `Cmd+Shift+P` → "AI: Generate Code"
3. Describe what you want
4. Code inserted at cursor

## 💡 Pro Usage Tips

### Get Better Completions

**✅ DO:**

```javascript
// Write descriptive names
function calculateUserAgeAverage(users) {
  // AI knows what to suggest

// Add comments
// Calculate the total price including tax

// Use consistent style
```

**❌ DON'T:**

```javascript
// Vague names
function calc(x) { // AI has no context

// Empty files
// (AI needs some code to understand context)
```

### Get Better Chat Responses

**✅ DO:**

- Select relevant code before asking
- Be specific: "Add error handling to this function"
- Include context: "Using React hooks, create a..."

**❌ DON'T:**

- Ask vague questions: "fix this"
- Forget to select code when referencing it
- Ask unrelated questions in same chat (click "Clear" first)

### Optimize Performance

**Faster suggestions:**

```json
{
  "aiAssistant.model": "gpt-4o-mini", // Fastest, cheapest
  "aiAssistant.completionDelay": 300 // Trigger sooner
}
```

**Better quality:**

```json
{
  "aiAssistant.model": "gpt-4o", // Slower, smarter
  "aiAssistant.completionDelay": 800 // More time to think
}
```

**Reduce costs:**

```json
{
  "aiAssistant.completionDelay": 1000, // Wait longer
  "aiAssistant.enableInlineCompletion": false // Use only chat
}
```

## 🔧 Common Issues & Solutions

### Issue: No suggestions appearing

**Possible causes:**

1. ❌ API key not set → Go to Settings and add it
2. ❌ `enableInlineCompletion` is off → Enable in settings
3. ❌ Not enough context → Write more code first
4. ❌ Delay too short → Increase `completionDelay` to 1000

**Debug:**

1. Press `Cmd+Shift+Y` to open Debug Console
2. Look for errors
3. Try typing more code (AI needs context)

### Issue: Slow responses

**Solutions:**

1. Switch to `gpt-4o-mini` (much faster)
2. Check internet connection
3. Try Groq for ultra-fast (see ALTERNATIVE_LLMS.md)

### Issue: "Invalid API key" error

**Solutions:**

1. Verify key starts with `sk-proj-...` or `sk-...`
2. Check for spaces before/after key
3. Generate new key at platform.openai.com
4. Verify you have credits (check billing page)

### Issue: Extension not activating

**Solutions:**

1. Run `npm run compile` in terminal
2. Close and reopen VS Code
3. Check no TypeScript errors: `npm run compile`

### Issue: Chat panel not opening

**Solutions:**

1. Try clicking the robot icon in left sidebar
2. Press `Cmd+Shift+P` → "AI: Open Chat"
3. Check Debug Console for errors

## 📊 Expected Costs

With `gpt-4o-mini` (recommended):

| Usage Pattern               | Daily Cost | Monthly Cost |
| --------------------------- | ---------- | ------------ |
| Light (10 completions/day)  | ~$0.01     | ~$0.30       |
| Medium (50 completions/day) | ~$0.05     | ~$1.50       |
| Heavy (200 completions/day) | ~$0.20     | ~$6.00       |

> 💡 **Pro tip:** Use chat for complex questions (cheaper) and inline for quick completions

## 🎓 Learning Path

### Week 1: Basic Usage

- [x] Set up API key
- [ ] Use inline completions daily
- [ ] Ask simple questions in chat
- [ ] Try "Generate Code" command
- [ ] Experiment with different settings

### Week 2: Power User

- [ ] Learn keyboard shortcuts
- [ ] Use selected code in chat
- [ ] Adjust model based on task
- [ ] Try toggle completion on/off
- [ ] Understand cost optimization

### Week 3: Customization

- [ ] Read ARCHITECTURE.md
- [ ] Modify completion behavior
- [ ] Customize chat UI
- [ ] Try different AI models
- [ ] Add custom commands

### Month 2: Advanced

- [ ] Switch to Claude or local model
- [ ] Modify system prompts
- [ ] Add custom features
- [ ] Share with team
- [ ] Contribute improvements

## 🚀 Next Actions

**Right now:**

1. ✅ Press `F5` to launch
2. ✅ Add your API key in settings
3. ✅ Test all three features above
4. ✅ Start coding with AI! 🎉

**Later today:**

- [ ] Read README.md for full details
- [ ] Bookmark keyboard shortcuts
- [ ] Adjust settings to preference
- [ ] Try on a real project

**This week:**

- [ ] Read ARCHITECTURE.md to understand internals
- [ ] Check ALTERNATIVE_LLMS.md for other AI providers
- [ ] Package it: `npm run package`
- [ ] Install: `code --install-extension *.vsix`

## 🎉 You're Ready!

You now have a **production-ready AI coding assistant**!

**Press F5 and start coding with AI assistance.** ✨

Need help? Check:

- `README.md` - Complete documentation
- `QUICKSTART.md` - Rapid setup guide
- `ARCHITECTURE.md` - How it works
- `ALTERNATIVE_LLMS.md` - Other AI providers

Happy coding! 💻🚀
