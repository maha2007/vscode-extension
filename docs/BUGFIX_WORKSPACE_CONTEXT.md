# Bug Fix: AI Workspace Context Issue

## Problem

When using the AHC Assistant's agentic tools (especially with Claude), the AI had two major issues:

1. **No knowledge of current workspace directory** - The AI didn't know what directory it was working in, leading it to try various incorrect paths
2. **Incorrect handling of absolute paths** - When the AI provided absolute paths to tools like `list_directory`, `read_file`, and `create_file`, these paths were incorrectly joined with the workspace root, creating invalid double paths

### Example of the Problem

When asked to "delete the react directory", the AI would:

- Try: `/Volumes/workdrive/work/GENERATORS/CODE-CRAFT/SCRAPPERS/scrapper1`
- Tool would create: `/workspace/root/Volumes/workdrive/work/...` (invalid!)
- Result: "Directory not found" errors

## Solution

### 1. Added Workspace Context to System Prompt

**File**: `src/chat/ConversationManager.ts`

Added a new method `getWorkspaceInfo()` that includes the current workspace directory in the system prompt:

```typescript
private getWorkspaceInfo(): string {
  const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
  if (workspaceFolder) {
    return `\n\nCURRENT WORKSPACE: ${workspaceFolder.uri.fsPath}\nAll file paths should be relative to this workspace directory unless you need to access something outside of it.`;
  }
  return "";
}
```

This is now automatically appended to the system prompt when starting a new conversation, so the AI knows exactly where it is.

### 2. Fixed Tool Path Handling

**File**: `src/tools/ToolExecutor.ts`

Updated three tool methods to correctly handle both relative and absolute paths:

#### `listDirectory()`

```typescript
private async listDirectory(dirPath: string): Promise<ToolResult> {
  // Handle both relative and absolute paths
  let fullPath: string;
  if (path.isAbsolute(dirPath)) {
    fullPath = dirPath;
  } else {
    fullPath = dirPath
      ? path.join(this.workspaceRoot!, dirPath)
      : this.workspaceRoot!;
  }
  // ... rest of implementation
}
```

#### `readFile()`

```typescript
private async readFile(filePath: string): Promise<ToolResult> {
  // Handle both relative and absolute paths
  const fullPath = path.isAbsolute(filePath)
    ? filePath
    : path.join(this.workspaceRoot!, filePath);
  // ... rest of implementation
}
```

#### `createFile()`

```typescript
private async createFile(filePath: string, content: string): Promise<ToolResult> {
  // Handle both relative and absolute paths
  const fullPath = path.isAbsolute(filePath)
    ? filePath
    : path.join(this.workspaceRoot!, filePath);
  // ... rest of implementation
}
```

### 3. Updated Tool Descriptions

Updated tool descriptions to clarify that both relative and absolute paths are supported:

- `list_directory`: "Directory path relative to workspace root (empty string for root) or absolute path"
- `read_file`: "File path relative to workspace root or absolute path"
- `create_file`: "File path relative to workspace root (e.g., 'backend/src/app.ts') or absolute path"
- `execute_command`: Added examples including delete operations like `'rm -rf dirname'`

## Testing

After these changes:

1. **Compile**: Run `npm run compile`
2. **Launch**: Press F5 to launch the extension
3. **Test**: Ask the AI to list or delete directories in the current workspace
4. The AI should now:
   - Know the current workspace directory
   - Correctly use relative paths when appropriate
   - Handle both relative and absolute paths correctly

## Impact

- ✅ AI now knows what directory it's working in
- ✅ Tools correctly handle both relative and absolute paths
- ✅ No more "Directory not found" errors for valid paths
- ✅ Better UX for agentic operations (file manipulation, directory operations, etc.)

## Files Changed

1. `src/chat/ConversationManager.ts` - Added workspace context to system prompt
2. `src/tools/ToolExecutor.ts` - Fixed path handling in all file/directory tools

## Date

October 25, 2025
