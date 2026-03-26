# How the Extension Knows Which Tool to Use

## The Confusion

You're right to be confused! `stop_reason: "tool_use"` **doesn't** tell us which specific tool to use. It's just a flag that says "Claude wants to use a tool."

## The Real Answer: The `content` Array

The actual tool name comes from **inside** the `finalMessage.content` array. Here's how it works:

### Step 1: Claude Returns a Response

After streaming completes, we get `finalMessage` from Claude's API:

```typescript
const finalMessage = await stream.finalMessage();
```

### Step 2: The `content` Array Structure

The `finalMessage.content` is an **array of content blocks**. Each block can be:

- `type: "text"` - Regular text response
- `type: "tool_use"` - A tool call request

### Step 3: The Actual Structure (From Step 006 Log)

Looking at the continuation request in `006-llm-request-continuation.md`, we can see what Claude actually returned:

```json
{
  "role": "assistant",
  "content": [
    {
      "type": "text",
      "text": "I'll help you add an `isManager` field to the user model. First, let me explore the project structure to find where the user model is defined."
    },
    {
      "type": "tool_use", // ← This block type indicates a tool
      "id": "toolu_01H3CAQwZagvKQ2t3hW2e8rW",
      "name": "list_directory", // ← HERE IS THE TOOL NAME!
      "input": {
        // ← HERE ARE THE TOOL ARGUMENTS!
        "path": ""
      }
    }
  ]
}
```

### Step 4: Extracting the Tool Name

The extension code does this:

```typescript
// finalMessage.content is passed to processToolCalls()
await this.processToolCalls(
  client,
  model,
  systemPrompt,
  anthropicMessages,
  finalMessage.content, // ← This is the array with tool_use blocks
  enableTools,
  onToken,
  abortSignal
);

// Inside processToolCalls():
const toolUses = messageContent.filter(
  (block: any) => block.type === "tool_use" // ← Filter for tool_use blocks
);

// Now toolUses contains:
// [
//   {
//     type: "tool_use",
//     id: "toolu_01H3CAQwZagvKQ2t3hW2e8rW",
//     name: "list_directory",  // ← Extract this!
//     input: { path: "" }     // ← Extract this!
//   }
// ]

// Then for each tool:
for (const toolUse of toolUses) {
  const toolName = toolUse.name; // "list_directory"
  const toolArgs = toolUse.input; // { path: "" }

  // Execute the tool
  await this.toolHandler.executeAndFormat(toolName, toolArgs, onToken);
}
```

## Visual Breakdown

```mermaid
graph TD
    A[Claude API Response] --> B[finalMessage Object]
    B --> C[finalMessage.stop_reason = 'tool_use']
    B --> D[finalMessage.content = Array]
    D --> E[Block 1: type='text']
    D --> F[Block 2: type='tool_use']
    F --> G[name: 'list_directory']
    F --> H[input:  path: '' ]
    G --> I[Extract tool name]
    H --> J[Extract tool arguments]

    I --> K[Execute: list_directory]
    J --> K

```

## Complete Flow

1. **Step 003 Response:**

   ```json
   {
     "stop_reason": "tool_use" // ← Just a flag: "I want to use a tool"
   }
   ```

2. **finalMessage.content Array:**

   ```json
   [
     {
       "type": "text",
       "text": "I'll help you add..."
     },
     {
       "type": "tool_use", // ← Found a tool block!
       "name": "list_directory", // ← THIS tells us which tool
       "input": { "path": "" } // ← THIS tells us the arguments
     }
   ]
   ```

3. **Extension Extracts:**

   ```typescript
   toolUses = [
     /* block with type="tool_use" */
   ];
   toolName = toolUses[0].name; // "list_directory"
   toolArgs = toolUses[0].input; // { path: "" }
   ```

4. **Extension Executes:**
   ```typescript
   executeTool("list_directory", { path: "" });
   ```

## Key Point

**`stop_reason: "tool_use"`** = "Claude wants to use a tool" (generic flag)

**`content[].name`** = "list_directory" (specific tool name)

The `stop_reason` is just metadata. The actual tool name is **inside** the `content` array, in a block with `type: "tool_use"` that has a `name` property.

## Example from Your Logs

From `004-list-directory.md`, the "Raw Tool Call (from LLM)" shows:

```json
{
  "type": "tool_use",
  "id": "toolu_01H3CAQwZagvKQ2t3hW2e8rW",
  "name": "list_directory", // ← This is what tells us which tool!
  "input": {
    "path": "" // ← This is the tool's arguments
  }
}
```

This is exactly what was extracted from `finalMessage.content[1]` (the second block in the array).
