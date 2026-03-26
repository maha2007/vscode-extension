# 🤖 Agentic Mode - AI That Takes Action!

Your extension now has **Agentic capabilities** - Claude can actually execute commands and create files, not just suggest them!

## 🎯 What is Agentic Mode?

Instead of just providing instructions like:

> "Run `npm install nestjs`"

Claude now **actually runs the command** for you!

## ✨ What Claude Can Do

When Agentic Mode is enabled, Claude has access to these tools:

### 1. **Execute Commands** 🖥️

Run terminal commands in your workspace

```bash
# Claude can do:
mkdir backend
cd backend
npm install @nestjs/cli
nest new project-name
```

### 2. **Create Files** 📄

Create files with content

```typescript
// Claude can create src/app.ts with:
export class App {
  // ...your code
}
```

### 3. **Read Files** 📖

Read existing files to understand context

### 4. **List Directories** 📁

See what files exist in your project

## 🚀 Quick Start

### 1. Switch to Claude

**Via Command:**

```
Cmd+Shift+P → "AI: Switch Provider (OpenAI/Claude)"
```

**Via Settings:**

```json
{
  "aiAssistant.provider": "claude",
  "aiAssistant.claudeApiKey": "sk-ant-...",
  "aiAssistant.enableAgenticTools": true // This enables tool use
}
```

### 2. Ask Claude to Do Something

Open chat (`Cmd+Shift+I`) and try:

**Example 1: Setup Project**

```
"Create a backend folder and install NestJS"
```

Claude will:

1. 🔧 Use tool: `execute_command`
2. ▶ Execute: `mkdir backend`
3. ✅ Success
4. ▶ Execute: `cd backend && npm install -g @nestjs/cli`
5. ✅ Success
6. Tell you it's done!

**Example 2: Create Files**

```
"Create a User model file with TypeScript interfaces"
```

Claude will:

1. 🔧 Use tool: `create_file`
2. ▶ Create: `src/models/User.ts`
3. ✅ Success
4. Show you the file in the editor!

## 🔐 Safety Features

### Confirmation Required ⚠️

Every command requires your approval:

```
┌──────────────────────────────────────┐
│ Execute command: npm install nestjs  │
│                                      │
│   [Execute]           [Cancel]       │
└──────────────────────────────────────┘
```

You can:

- ✅ **Execute** - Run the command
- ❌ **Cancel** - Stop the action

### What You'll See

When Claude uses tools, you'll see:

````
🔧 Using tool: execute_command

▶ Executing: execute_command
```json
{
  "command": "npm install @nestjs/core",
  "cwd": "backend"
}
````

✅ Success

```
added 234 packages in 12s
```

Claude analyzed the output and will continue helping!

```

## 💡 Real-World Examples

### Example 1: Full Backend Setup

**You ask:**
```

"Set up a NestJS backend with TypeScript, install dependencies,
and create a basic controller"

```

**Claude does:**
1. `mkdir backend` ✅
2. `cd backend && npm init -y` ✅
3. `npm install @nestjs/core @nestjs/common` ✅
4. Creates `src/app.controller.ts` ✅
5. Creates `src/main.ts` ✅
6. Tells you how to run it!

### Example 2: Add Feature

**You ask:**
```

"Add a User service with CRUD operations"

```

**Claude does:**
1. Reads existing files to understand structure
2. Creates `src/users/user.entity.ts` ✅
3. Creates `src/users/user.service.ts` ✅
4. Creates `src/users/user.controller.ts` ✅
5. Explains how to use it!

### Example 3: Debug & Fix

**You ask:**
```

"Check package.json and install any missing dependencies"

````

**Claude does:**
1. Reads `package.json` 📖
2. Analyzes dependencies
3. Runs `npm install <missing-packages>` ✅
4. Confirms everything is installed!

## ⚙️ Configuration

### Enable/Disable Agentic Mode

**In Settings:**
```json
{
  "aiAssistant.enableAgenticTools": true  // or false
}
````

**When disabled:**

- Claude will only provide instructions
- No commands will be executed
- No files will be created
- Works like a regular chatbot

**When enabled:**

- Claude can execute actions
- You'll be asked to confirm each command
- Faster workflow!

### Claude Models Comparison

| Model             | Version  | Agentic Capability   | Cost            |
| ----------------- | -------- | -------------------- | --------------- |
| Claude 3.5 Sonnet | 20240620 | ⭐⭐⭐⭐⭐ Excellent | $3/1M tokens    |
| Claude 3 Opus     | 20240229 | ⭐⭐⭐⭐⭐ Excellent | $15/1M tokens   |
| Claude 3 Sonnet   | 20240229 | ⭐⭐⭐⭐ Good        | $3/1M tokens    |
| Claude 3 Haiku    | 20240307 | ⭐⭐⭐ Fair          | $0.25/1M tokens |

**Recommendation:** Use **Claude 3.5 Sonnet** for agentic tasks (default)

## 🎯 Best Practices

### ✅ DO:

1. **Be specific about what you want:**

   ```
   "Create a backend folder, install NestJS, and set up a basic project structure"
   ```

2. **Ask for complete workflows:**

   ```
   "Set up authentication with JWT, including user model, service, and controller"
   ```

3. **Let Claude see the results:**
   ```
   After Claude runs a command, it sees the output and can adapt!
   ```

### ❌ DON'T:

1. **Ask for unsafe operations without being clear:**

   ```
   ❌ "Delete everything"  (Be specific!)
   ✅ "Delete the test-data folder"
   ```

2. **Skip confirmation dialogs:**
   ```
   Always review commands before clicking "Execute"
   ```

## 🐛 Troubleshooting

### "No workspace folder open"

**Problem:** Tools need a workspace to operate

**Solution:**

1. Open a folder in VS Code: `File → Open Folder`
2. Then relaunch extension (F5)

### "Command execution cancelled by user"

**Problem:** You clicked "Cancel" on the confirmation

**Solution:** This is normal! You chose not to execute the command.

### Tools not being used

**Check these:**

1. ✅ Provider is set to `"claude"` (not OpenAI)
2. ✅ `enableAgenticTools` is `true`
3. ✅ You're asking for actions (not just questions)

**Try asking explicitly:**

```
"Use your tools to create a backend folder and install NestJS"
```

### Permission Errors

**Problem:** Command fails due to permissions

**Common causes:**

- Need `sudo` for global installs
- Wrong directory
- Missing dependencies

**Solution:** Check the error message and adjust the command

## 🔄 Agentic Mode vs Regular Mode

### Regular Mode (OpenAI or Claude without tools):

```
You: "Install NestJS"
AI: "Here's how to install NestJS:
     1. Run npm install -g @nestjs/cli
     2. Run nest new project-name
     ..."
You: [Copy commands and run manually]
```

### Agentic Mode (Claude with tools):

```
You: "Install NestJS"
Claude: 🔧 Using tool: execute_command
        ▶ Executing: npm install -g @nestjs/cli
        ✅ Success!
        ✅ NestJS CLI installed! Would you like me to create a project?
```

**Much faster!** Claude does the work for you! 🚀

## 📊 Tool Usage Examples

### Available Tools

| Tool              | Purpose                   | Example                            |
| ----------------- | ------------------------- | ---------------------------------- |
| `execute_command` | Run shell commands        | `npm install`, `mkdir`, `git init` |
| `create_file`     | Create files with content | Create config files, source files  |
| `read_file`       | Read file contents        | Check existing code, configs       |
| `list_directory`  | List files/folders        | See project structure              |

### Tool Execution Flow

```
1. You ask Claude to do something
   ↓
2. Claude decides which tool(s) to use
   ↓
3. You see: "🔧 Using tool: execute_command"
   ↓
4. Confirmation dialog appears
   ↓
5. You click "Execute" or "Cancel"
   ↓
6. Tool runs (if approved)
   ↓
7. Claude sees the result
   ↓
8. Claude continues or uses more tools
   ↓
9. Claude tells you what it did!
```

## 🎉 Amazing Use Cases

### 1. Project Scaffolding

```
"Create a full-stack project with React frontend and NestJS backend"
```

Claude will create folders, install packages, set up configs!

### 2. Dependency Management

```
"Check my package.json and update outdated dependencies"
```

Claude will read, analyze, and update packages!

### 3. Code Generation

```
"Create a REST API for a blog with posts and comments"
```

Claude will create models, services, controllers, and tests!

### 4. Bug Fixing

```
"Find and fix the bug in my authentication flow"
```

Claude will read files, identify issues, and create fixes!

### 5. Refactoring

```
"Refactor this code to use dependency injection"
```

Claude will read, understand, and modify files!

## 🚀 Get Started Now!

1. **Switch to Claude:**

   ```
   Cmd+Shift+P → "AI: Switch Provider" → Select "Claude"
   ```

2. **Enable Agentic Mode:**

   ```
   Settings → "Enable Agentic Tools" → ✅
   ```

3. **Try it:**

   ```
   Cmd+Shift+I → "Create a backend folder and install NestJS"
   ```

4. **Watch the magic!** 🎩✨

---

**Pro Tip:** Start with small tasks to see how it works, then try bigger ones! Claude learns from each action and gets better at understanding your project.

**Have fun with your AHC Assistant that actually does the work!** 🤖🚀
