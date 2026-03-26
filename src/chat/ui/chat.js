const vscode = acquireVsCodeApi();
const chatContainer = document.getElementById("chat-container");
const messageInput = document.getElementById("message-input");
const sendButton = document.getElementById("send-button");
const sendIcon = document.getElementById("send-icon");
const stopIcon = document.getElementById("stop-icon");
const modeDropdown = document.getElementById("mode-dropdown");
const modeIcon = document.getElementById("mode-icon");
const modeText = document.getElementById("mode-text");
const providerDropdown = document.getElementById("provider-dropdown");
const providerText = document.getElementById("provider-text");
const modelDropdown = document.getElementById("model-dropdown");
const modelText = document.getElementById("model-text");
const terminalDropdown = document.getElementById("terminal-dropdown");
const terminalCount = document.getElementById("terminal-count");
const terminalList = document.getElementById("terminal-list");
const terminalEmpty = document.getElementById("terminal-empty");
let currentAiMessage = null;
let currentProvider = "openai";
let currentModel = "";
let pendingConfirmations = new Map();
let isProcessing = false;
let markdownUpdateTimeout = null;

// Agent tab elements
const agentMessageContent = document.getElementById("agentMessageContent");
const agentStatusText = document.getElementById("agentStatusText");
const agentStatusDot = document.getElementById("agentStatusDot");
const agentCharCount = document.getElementById("agentCharCount");
const agentTotalChars = document.getElementById("agentTotalChars");
const agentProgressFill = document.getElementById("agentProgressFill");

// Agent tab rendering state
let agentCodeBlockEditors = new Map();
let agentIsMonacoLoaded = false;
let agentLastStructure = "";
let agentCurrentText = "";
let agentCodeBlockIds = []; // Track code block IDs for consistency

// Model definitions for each provider
const providerModels = {
  openai: ["gpt-4", "gpt-4-turbo", "gpt-4-turbo-preview", "gpt-3.5-turbo"],
  claude: [
    "claude-3-5-sonnet-20241022",
    "claude-3-5-sonnet-20240620",
    "claude-3-opus-20240229",
    "claude-3-sonnet-20240229",
    "claude-3-haiku-20240307",
  ],
  gemini: [
    "gemini-2.0-flash",
    "gemini-1.5-pro",
    "gemini-1.5-flash",
  ],
};

// Request initial model info
vscode.postMessage({ type: "getModelInfo" });

// Toggle dropdown
function toggleDropdown() {
  modeDropdown.classList.toggle("show");
  providerDropdown.classList.remove("show"); // Close provider dropdown
  modelDropdown.classList.remove("show"); // Close model dropdown
  terminalDropdown.classList.remove("show"); // Close terminal dropdown
}

// Toggle provider dropdown
function toggleProviderDropdown() {
  providerDropdown.classList.toggle("show");
  modeDropdown.classList.remove("show"); // Close mode dropdown
  modelDropdown.classList.remove("show"); // Close model dropdown
  terminalDropdown.classList.remove("show"); // Close terminal dropdown
}

// Toggle model dropdown
function toggleModelDropdown() {
  modelDropdown.classList.toggle("show");
  modeDropdown.classList.remove("show"); // Close mode dropdown
  providerDropdown.classList.remove("show"); // Close provider dropdown
  terminalDropdown.classList.remove("show"); // Close terminal dropdown
}

// Toggle terminal dropdown
function toggleTerminalDropdown() {
  terminalDropdown.classList.toggle("show");
  modeDropdown.classList.remove("show"); // Close mode dropdown
  providerDropdown.classList.remove("show"); // Close provider dropdown
  modelDropdown.classList.remove("show"); // Close model dropdown

  // Request updated terminal list
  vscode.postMessage({ type: "getTerminals" });
}

// Close dropdowns when clicking outside
document.addEventListener("click", function (event) {
  if (!event.target.closest(".mode-selector")) {
    modeDropdown.classList.remove("show");
  }
  if (!event.target.closest(".provider-selector")) {
    providerDropdown.classList.remove("show");
  }
  if (!event.target.closest(".model-selector")) {
    modelDropdown.classList.remove("show");
  }
  if (!event.target.closest(".terminal-selector")) {
    terminalDropdown.classList.remove("show");
  }
});

// Select mode
function selectMode(mode) {
  // Update selected state
  document.querySelectorAll(".mode-option").forEach((option) => {
    option.classList.remove("selected");
  });
  document
    .querySelector(`.mode-option[data-mode="${mode}"]`)
    .classList.add("selected");

  // Update button display
  const icons = {
    agent: "∞",
    plan: "≡",
    ask: "◯",
  };
  const labels = {
    agent: "Agent",
    plan: "Plan",
    ask: "Ask",
  };

  const modeButton = document.getElementById("mode-button");
  modeButton.setAttribute("data-mode", mode);

  modeIcon.textContent = icons[mode] || "∞";
  modeText.textContent = labels[mode] || "Agent";

  // Update placeholder based on mode
  const placeholders = {
    agent: "Plan2, search, build anything...",
    plan: "What would you like to plan?",
    ask: "Ask me anything about coding...",
  };
  messageInput.placeholder = placeholders[mode] || "Type a message...";

  // Close dropdown
  modeDropdown.classList.remove("show");

  // Notify extension about mode change
  vscode.postMessage({
    type: "setMode",
    mode: mode,
  });
}

// Select provider
function selectProvider(provider) {
  // Update selected state
  document.querySelectorAll(".provider-option").forEach((option) => {
    option.classList.remove("selected");
  });
  document
    .querySelector(`.provider-option[data-provider="${provider}"]`)
    .classList.add("selected");

  // Update button display
  const labels = {
    openai: "OpenAI",
    claude: "Claude",
    gemini: "Gemini",
  };

  providerText.textContent = labels[provider] || "OpenAI";
  currentProvider = provider;

  // Close dropdown
  providerDropdown.classList.remove("show");

  // Update model dropdown with provider's models
  populateModelDropdown(provider);

  // Notify extension about provider change
  vscode.postMessage({
    type: "switchProvider",
    provider: provider,
  });
}

// Populate model dropdown based on selected provider
function populateModelDropdown(provider) {
  const models = providerModels[provider] || [];
  modelDropdown.innerHTML = "";

  models.forEach((model, index) => {
    const button = document.createElement("button");
    button.className = "model-option";
    if (index === 0) {
      button.classList.add("selected");
      modelText.textContent = model;
      currentModel = model;
    }
    button.setAttribute("data-model", model);
    button.onclick = () => selectModel(model);

    const textSpan = document.createElement("span");
    textSpan.className = "model-option-text";
    textSpan.textContent = model;

    const checkSpan = document.createElement("span");
    checkSpan.className = "model-option-check";
    checkSpan.textContent = "✓";

    button.appendChild(textSpan);
    button.appendChild(checkSpan);
    modelDropdown.appendChild(button);
  });
}

// Select model
function selectModel(model) {
  // Update selected state
  document.querySelectorAll(".model-option").forEach((option) => {
    option.classList.remove("selected");
  });
  document
    .querySelector(`.model-option[data-model="${model}"]`)
    .classList.add("selected");

  // Update button display
  modelText.textContent = model;
  currentModel = model;

  // Close dropdown
  modelDropdown.classList.remove("show");

  // Notify extension about model change
  vscode.postMessage({
    type: "switchModel",
    provider: currentProvider,
    model: model,
  });
}

// Auto-resize textarea
messageInput.addEventListener("input", function () {
  this.style.height = "auto";
  this.style.height = Math.min(this.scrollHeight, 120) + "px";

  // Enable/disable send button based on content (only when not processing)
  if (!isProcessing) {
    sendButton.disabled = !this.value.trim();
  }
});

// Send on Enter (Shift+Enter for new line)
messageInput.addEventListener("keydown", function (e) {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

// Handle send/stop button clicks
function handleSendButton() {
  if (isProcessing) {
    stopProcessing();
  } else {
    sendMessage();
  }
}

function sendMessage() {
  const text = messageInput.value.trim();
  if (!text) return;

  vscode.postMessage({
    type: "sendMessage",
    text: text,
  });

  messageInput.value = "";
  messageInput.style.height = "auto";

  // Switch to processing state (grey, disabled)
  setProcessingState("processing");
}

function stopProcessing() {
  console.log("UI: Sending stopProcessing message");
  vscode.postMessage({
    type: "stopProcessing",
  });

  // Note: Don't switch state here - wait for backend confirmation
}

// Manage button state between send, processing, and stop
function setProcessingState(state) {
  if (state === "processing") {
    // Show processing state (grey, disabled)
    isProcessing = true;
    sendButton.setAttribute("data-state", "processing");
    sendButton.setAttribute("title", "Processing...");
    sendIcon.style.display = "none";
    stopIcon.style.display = "none";
    sendButton.disabled = true;
    messageInput.disabled = true;
  } else if (state === "stop") {
    // Show stop button (red, enabled)
    isProcessing = true;
    sendButton.setAttribute("data-state", "stop");
    sendButton.setAttribute("title", "Stop processing");
    sendIcon.style.display = "none";
    stopIcon.style.display = "inline";
    sendButton.disabled = false;
    messageInput.disabled = true;
  } else {
    // Show send button (blue, enabled/disabled based on input)
    isProcessing = false;
    sendButton.setAttribute("data-state", "send");
    sendButton.setAttribute("title", "Send message");
    sendIcon.style.display = "inline";
    stopIcon.style.display = "none";
    sendButton.disabled = !messageInput.value.trim();
    messageInput.disabled = false;
    messageInput.focus();
  }
}

// Initialize send button state
sendButton.disabled = true;

function clearChat() {
  vscode.postMessage({ type: "clearChat" });
}

function insertCode(code) {
  vscode.postMessage({
    type: "insertCode",
    code: code,
  });
}

function addMessage(text, isUser) {
  const messageDiv = document.createElement("div");
  messageDiv.className = isUser ? "message user-message" : "message ai-message";

  if (isUser) {
    messageDiv.textContent = text;
  } else {
    messageDiv.innerHTML = formatMarkdown(text);
    addInsertButtons(messageDiv);
  }

  chatContainer.appendChild(messageDiv);
  chatContainer.scrollTop = chatContainer.scrollHeight;
  return messageDiv;
}

function formatMarkdown(text) {
  // Simple markdown formatting - use data attributes instead of inline onclick
  text = text.replace(/```(\w+)?\n([\s\S]*?)```/g, (match, lang, code) => {
    lang = lang || "code";
    return (
      '<pre data-code="' +
      escapeHtml(code.trim()) +
      '"><div class="code-block-header"><span class="code-language">' +
      lang +
      '</span><button class="insert-button">Insert</button></div><code class="language-' +
      lang +
      '">' +
      escapeHtml(code.trim()) +
      "</code></pre>"
    );
  });

  text = text.replace(
    /`([^`]+)`/g,
    '<code style="background-color: #1a1a1a; padding: 2px 6px; border-radius: 3px; font-size: 12px;">$1</code>'
  );
  text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/\*([^*]+)\*/g, "<em>$1</em>");

  // Handle numbered lists (e.g., "1. ", "2. ")
  text = text.replace(/^(\d+)\.\s+(.+)$/gm, "<li>$2</li>");

  // Wrap consecutive list items in <ol>
  text = text.replace(/(<li>.*<\/li>\s*)+/g, (match) => {
    return "<ol>" + match + "</ol>";
  });

  // Handle unordered lists (e.g., "- ", "* ")
  text = text.replace(/^[\-\*]\s+(.+)$/gm, "<li>$1</li>");

  // Replace double line breaks with paragraph breaks
  text = text.replace(/\n\n/g, "</p><p>");

  // Replace single line breaks with <br> tags
  text = text.replace(/\n/g, "<br>");

  return "<p>" + text + "</p>";
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

function addInsertButtons(messageDiv) {
  // Add click handlers to insert buttons using event delegation
  const buttons = messageDiv.querySelectorAll(".insert-button");
  buttons.forEach((button) => {
    button.addEventListener("click", function () {
      const pre = this.closest("pre");
      const code = pre.querySelector("code");
      if (code) {
        insertCode(code.textContent);
      }
    });
  });
}

// Show terminal in VS Code
function showTerminal(terminalId) {
  vscode.postMessage({
    type: "showTerminal",
    terminalId: terminalId,
  });
  terminalDropdown.classList.remove("show");
}

// Agent tab rendering functions
function loadAgentMonaco() {
  return new Promise((resolve, reject) => {
    if (window.monaco) {
      agentIsMonacoLoaded = true;
      resolve(window.monaco);
      return;
    }

    const script = document.createElement("script");
    script.src =
      "https://cdn.jsdelivr.net/npm/monaco-editor@0.45.0/min/vs/loader.js";
    script.onload = () => {
      require.config({
        paths: {
          vs: "https://cdn.jsdelivr.net/npm/monaco-editor@0.45.0/min/vs",
        },
      });
      require(["vs/editor/editor.main"], (monaco) => {
        window.monaco = monaco;
        agentIsMonacoLoaded = true;
        resolve(monaco);
      });
    };
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

// Pre-load Monaco for agent tab
if (agentMessageContent) {
  loadAgentMonaco().catch((err) => {
    console.error("Failed to load Monaco for agent tab:", err);
  });
}

function formatAgentMarkdown(text) {
  if (!text) return [];

  const parts = [];
  let lastIndex = 0;
  const codeBlockMarkers = [];
  let searchIndex = 0;

  // Find all ``` markers
  while (true) {
    const markerIndex = text.indexOf("```", searchIndex);
    if (markerIndex === -1) break;
    codeBlockMarkers.push(markerIndex);
    searchIndex = markerIndex + 3;
  }

  // Process code blocks
  for (let i = 0; i < codeBlockMarkers.length; i += 2) {
    const openIndex = codeBlockMarkers[i];
    const closeIndex =
      i + 1 < codeBlockMarkers.length ? codeBlockMarkers[i + 1] : -1;

    if (openIndex > lastIndex) {
      parts.push({
        type: "text",
        content: text.substring(lastIndex, openIndex),
      });
    }

    const codeStart = openIndex + 3;
    const lineEnd = text.indexOf("\n", codeStart);
    const firstLine =
      lineEnd !== -1
        ? text.substring(codeStart, lineEnd)
        : text.substring(codeStart);
    const langMatch = firstLine.match(/^(\w+)/);
    const lang = langMatch ? langMatch[1] : "code";
    const codeStartPos = codeStart + (langMatch ? langMatch[0].length : 0);
    const actualCodeStart = codeStartPos + (lineEnd !== -1 ? 1 : 0);

    if (closeIndex !== -1) {
      const code = text.substring(actualCodeStart, closeIndex);
      parts.push({ type: "code", lang: lang, code: code, incomplete: false });
      lastIndex = closeIndex + 3;
    } else {
      const code = text.substring(actualCodeStart);
      parts.push({ type: "code", lang: lang, code: code, incomplete: true });
      lastIndex = text.length;
      break;
    }
  }

  if (lastIndex < text.length) {
    parts.push({ type: "text", content: text.substring(lastIndex) });
  }

  if (parts.length === 0) {
    parts.push({ type: "text", content: text });
  }

  return parts;
}

function formatAgentTextContent(text) {
  let html = text
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/^### (.*$)/gm, "<h3>$1</h3>")
    .replace(/^## (.*$)/gm, "<h2>$1</h2>")
    .replace(/^# (.*$)/gm, "<h1>$1</h1>")
    .replace(/\n\n/g, "</p><p>")
    .replace(/\n/g, "<br>");

  if (!html.startsWith("<")) {
    html = "<p>" + html + "</p>";
  }
  return html;
}

async function createAgentMonacoEditor(containerId, code, language) {
  if (!agentIsMonacoLoaded) {
    await loadAgentMonaco();
  }
  const monaco = window.monaco;
  const container = document.getElementById(containerId);

  if (!container) return null;

  const editor = monaco.editor.create(container, {
    value: code,
    language: language,
    theme: "vs-dark",
    readOnly: true,
    fontSize: 13,
    fontFamily: '"IBM Plex Mono", Consolas, Monaco, monospace',
    automaticLayout: true,
    minimap: { enabled: false },
    lineNumbers: "on",
    scrollBeyondLastLine: false,
    wordWrap: "on",
    renderLineHighlight: "none",
    contextmenu: false,
    padding: { top: 12, bottom: 12 },
  });

  return editor;
}

function getAgentStructureHash(parts) {
  return parts.map((p) => p.type + (p.lang || "")).join("|");
}

function renderAgentContent(text) {
  if (!agentMessageContent) return;

  if (!text.trim()) {
    agentMessageContent.innerHTML = "";
    if (agentCharCount) agentCharCount.textContent = "0";
    if (agentProgressFill) agentProgressFill.style.width = "0%";
    return;
  }

  // Remove empty state if present
  const emptyState = agentMessageContent.querySelector(".agent-empty-state");
  if (emptyState) {
    emptyState.remove();
  }

  const parts = formatAgentMarkdown(text);
  const hasCodeBlocks = parts.some((p) => p.type === "code");

  // No code blocks - update text immediately
  if (!hasCodeBlocks) {
    const textElement = agentMessageContent.querySelector(
      ".agent-text-content"
    );
    if (textElement) {
      textElement.innerHTML = formatAgentTextContent(text);
    } else {
      agentMessageContent.innerHTML =
        '<div class="agent-text-content">' +
        formatAgentTextContent(text) +
        "</div>";
    }
    return;
  }

  // Check if structure changed (new code block appeared)
  const currentStructure = getAgentStructureHash(parts);
  const structureChanged = currentStructure !== agentLastStructure;

  if (structureChanged) {
    agentLastStructure = currentStructure;

    // Dispose old editors
    agentCodeBlockEditors.forEach((editor) => {
      try {
        editor.dispose();
      } catch (e) {}
    });
    agentCodeBlockEditors.clear();

    // Rebuild entire HTML
    let html = "";
    agentCodeBlockIds = []; // Reset IDs
    parts.forEach((part, index) => {
      if (part.type === "code") {
        const containerId = "agent-monaco-" + index;
        agentCodeBlockIds.push(containerId);
        html +=
          '<div class="agent-code-block-container">' +
          '<div class="agent-code-block-header">' +
          '<span class="agent-code-language' +
          (part.incomplete ? " streaming" : "") +
          '">' +
          part.lang.toUpperCase() +
          "</span>" +
          "</div>" +
          '<div id="' +
          containerId +
          '" class="agent-monaco-container"></div>' +
          "</div>";
      } else {
        const content = part.content || "";
        if (content.trim()) {
          html +=
            '<div class="agent-text-content">' +
            formatAgentTextContent(content) +
            "</div>";
        }
      }
    });

    agentMessageContent.innerHTML = html;

    // Create Monaco editors IMMEDIATELY
    if (agentIsMonacoLoaded) {
      parts.forEach((part, index) => {
        if (part.type === "code") {
          const containerId = agentCodeBlockIds[index];
          const container = document.getElementById(containerId);
          if (container) {
            createAgentMonacoEditor(containerId, part.code, part.lang)
              .then((editor) => {
                if (editor) {
                  agentCodeBlockEditors.set(containerId, editor);
                }
              })
              .catch(console.error);
          }
        }
      });
    }
  } else {
    // Structure same - just update content
    const textElements = agentMessageContent.querySelectorAll(
      ".agent-text-content"
    );
    let textIndex = 0;
    parts.forEach((part) => {
      if (part.type === "text" && part.content.trim()) {
        if (textElements[textIndex]) {
          textElements[textIndex].innerHTML = formatAgentTextContent(
            part.content
          );
        }
        textIndex++;
      }
    });

    // Update code editors
    let codeIndex = 0;
    parts.forEach((part) => {
      if (part.type === "code") {
        const containerId = agentCodeBlockIds[codeIndex];
        if (containerId) {
          const editor = agentCodeBlockEditors.get(containerId);
          if (editor) {
            try {
              const currentValue = editor.getValue();
              if (currentValue !== part.code) {
                editor.setValue(part.code);
              }
            } catch (e) {}
          } else if (agentIsMonacoLoaded) {
            const container = document.getElementById(containerId);
            if (container) {
              createAgentMonacoEditor(containerId, part.code, part.lang)
                .then((ed) => {
                  if (ed) agentCodeBlockEditors.set(containerId, ed);
                })
                .catch(console.error);
            }
          }

          // Update streaming indicator
          const container = document.getElementById(containerId);
          if (container) {
            const header = container.previousElementSibling;
            if (header) {
              const langSpan = header.querySelector(".agent-code-language");
              if (langSpan) {
                if (part.incomplete) {
                  langSpan.classList.add("streaming");
                } else {
                  langSpan.classList.remove("streaming");
                }
              }
            }
          }
        }
        codeIndex++;
      }
    });
  }
}

// Update terminal list
function updateTerminalList(terminals) {
  terminalCount.textContent = terminals.length;

  if (terminals.length === 0) {
    terminalEmpty.style.display = "block";
    terminalList.style.display = "none";
    return;
  }

  terminalEmpty.style.display = "none";
  terminalList.style.display = "block";
  terminalList.innerHTML = "";

  terminals.forEach((terminal) => {
    const item = document.createElement("button");
    item.className = "terminal-item";
    item.onclick = () => showTerminal(terminal.id);

    const name = document.createElement("div");
    name.className = "terminal-item-name";
    name.textContent = terminal.name;

    const info = document.createElement("div");
    info.className = "terminal-item-info";

    const time = new Date(terminal.createdAt);
    const timeStr = time.toLocaleTimeString();
    info.textContent = timeStr;

    item.appendChild(name);
    item.appendChild(info);

    if (terminal.lastCommand) {
      const command = document.createElement("div");
      command.className = "terminal-item-command";
      command.textContent = terminal.lastCommand;
      item.appendChild(command);
    }

    terminalList.appendChild(item);
  });
}

// Handle confirmation response
function handleConfirmation(confirmationId, response) {
  vscode.postMessage({
    type: "confirmationResponse",
    confirmationId: confirmationId,
    response: response,
  });

  // Remove the confirmation message from the UI
  const confirmationElement = document.querySelector(
    `[data-confirmation-id="${confirmationId}"]`
  );
  if (confirmationElement) {
    confirmationElement.remove();
  }
}

// Add confirmation message
function addConfirmationMessage(data) {
  const messageDiv = document.createElement("div");
  messageDiv.className = "confirmation-message";
  messageDiv.setAttribute("data-confirmation-id", data.id);

  const header = document.createElement("div");
  header.className = "confirmation-header";
  header.innerHTML = `
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
      <path d="M8 1.5a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM0 8a8 8 0 1116 0A8 8 0 010 8z"/>
      <path d="M7.002 11a1 1 0 112 0 1 1 0 01-2 0zM7.1 4.995a.905.905 0 111.8 0l-.35 3.507a.552.552 0 01-1.1 0L7.1 4.995z"/>
    </svg>
    ${data.title || "Confirmation Required"}
  `;

  const body = document.createElement("div");
  body.className = "confirmation-body";
  body.textContent = data.message;

  messageDiv.appendChild(header);
  messageDiv.appendChild(body);

  // Add code/command display if present
  if (data.code) {
    const code = document.createElement("div");
    code.className = "confirmation-code";
    code.textContent = data.code;
    messageDiv.appendChild(code);
  }

  // Add action buttons
  const actions = document.createElement("div");
  actions.className = "confirmation-actions";

  data.actions.forEach((action) => {
    const button = document.createElement("button");
    button.className = "confirmation-button";
    if (action.style === "primary") {
      button.classList.add("primary");
    } else if (action.style === "danger") {
      button.classList.add("danger");
    }
    button.textContent = action.label;
    button.onclick = () => handleConfirmation(data.id, action.value);
    actions.appendChild(button);
  });

  messageDiv.appendChild(actions);
  chatContainer.appendChild(messageDiv);
  chatContainer.scrollTop = chatContainer.scrollHeight;
}

// Handle messages from extension
window.addEventListener("message", (event) => {
  const message = event.data;

  switch (message.type) {
    case "userMessage":
      addMessage(message.text, true);
      break;

    case "aiMessageStart":
      const typingDiv = document.createElement("div");
      typingDiv.className = "typing-indicator";
      typingDiv.innerHTML = "<span></span><span></span><span></span>";
      chatContainer.appendChild(typingDiv);
      chatContainer.scrollTop = chatContainer.scrollHeight;

      currentAiMessage = {
        text: "",
        element: typingDiv,
      };

      // Initialize agent tab
      if (agentMessageContent) {
        agentCurrentText = "";
        agentLastStructure = "";
        agentCodeBlockIds = [];
        agentMessageContent.innerHTML = "";

        // Dispose old editors
        agentCodeBlockEditors.forEach((editor) => {
          try {
            editor.dispose();
          } catch (e) {}
        });
        agentCodeBlockEditors.clear();

        if (agentStatusText) agentStatusText.textContent = "Streaming";
        if (agentStatusDot) agentStatusDot.classList.add("active");
        if (agentCharCount) agentCharCount.textContent = "0";
        if (agentTotalChars) agentTotalChars.textContent = "0";
        if (agentProgressFill) agentProgressFill.style.width = "0%";
      }

      // Transition from processing to stop state (now streaming)
      setProcessingState("stop");
      break;

    case "aiMessageToken":
      if (currentAiMessage) {
        currentAiMessage.text += message.token;

        // Replace typing indicator with actual message
        if (currentAiMessage.element.className === "typing-indicator") {
          const messageDiv = document.createElement("div");
          messageDiv.className = "message ai-message";
          currentAiMessage.element.replaceWith(messageDiv);
          currentAiMessage.element = messageDiv;
        }

        // Optimize: Show tokens immediately as plain text for instant feedback
        // Then debounce markdown formatting to avoid blocking on every token
        let textNode =
          currentAiMessage.element.querySelector(".streaming-text");
        if (!textNode) {
          // First token - create streaming text container
          textNode = document.createElement("div");
          textNode.className = "streaming-text";
          currentAiMessage.element.appendChild(textNode);
        }

        // Update text immediately (fast - no formatting)
        textNode.textContent = currentAiMessage.text;

        // Debounce markdown formatting (format every 100ms or after 10 tokens)
        if (markdownUpdateTimeout) {
          clearTimeout(markdownUpdateTimeout);
        }

        markdownUpdateTimeout = setTimeout(() => {
          if (currentAiMessage && currentAiMessage.element) {
            // Format markdown and replace streaming text
            const formatted = formatMarkdown(currentAiMessage.text);
            const streamingText =
              currentAiMessage.element.querySelector(".streaming-text");
            if (streamingText) {
              streamingText.outerHTML = formatted;
            } else {
              currentAiMessage.element.innerHTML = formatted;
            }
            markdownUpdateTimeout = null;
          }
        }, 100); // Format markdown every 100ms max

        chatContainer.scrollTop = chatContainer.scrollHeight;
      }

      // Update agent tab
      if (agentMessageContent) {
        agentCurrentText += message.token;
        renderAgentContent(agentCurrentText);

        if (agentCharCount) {
          agentCharCount.textContent = agentCurrentText.length;
        }
        if (agentTotalChars && agentTotalChars.textContent === "0") {
          // Estimate total chars (will be updated on end)
          agentTotalChars.textContent = Math.max(agentCurrentText.length, 1000);
        }
        if (agentProgressFill && agentTotalChars) {
          const total = parseInt(agentTotalChars.textContent) || 1000;
          const progress = Math.min(
            (agentCurrentText.length / total) * 100,
            100
          );
          agentProgressFill.style.width = progress + "%";
        }
      }
      break;

    case "aiMessageEnd":
      if (currentAiMessage) {
        // Cancel any pending markdown update
        if (markdownUpdateTimeout) {
          clearTimeout(markdownUpdateTimeout);
          markdownUpdateTimeout = null;
        }

        // Final markdown formatting to ensure everything is properly formatted
        const formatted = formatMarkdown(currentAiMessage.text);
        const streamingText =
          currentAiMessage.element.querySelector(".streaming-text");
        if (streamingText) {
          streamingText.outerHTML = formatted;
        } else {
          currentAiMessage.element.innerHTML = formatted;
        }

        addInsertButtons(currentAiMessage.element);
        currentAiMessage = null;
      }

      // Finalize agent tab
      if (agentMessageContent) {
        renderAgentContent(agentCurrentText);
        if (agentTotalChars) {
          agentTotalChars.textContent = agentCurrentText.length;
        }
        if (agentProgressFill) {
          agentProgressFill.style.width = "100%";
        }
        if (agentStatusText) {
          agentStatusText.textContent = "Complete";
        }
        if (agentStatusDot) {
          agentStatusDot.classList.remove("active");
        }
      }

      // Switch back to send state
      setProcessingState("send");
      break;

    case "error":
      const errorDiv = document.createElement("div");
      errorDiv.className = "error-message";
      errorDiv.textContent = "Error: " + message.text;
      chatContainer.appendChild(errorDiv);
      chatContainer.scrollTop = chatContainer.scrollHeight;
      // Switch back to send state
      setProcessingState("send");
      currentAiMessage = null;
      break;

    case "clearChat":
      chatContainer.innerHTML = "";
      currentAiMessage = null;

      // Clear agent tab
      if (agentMessageContent) {
        agentCurrentText = "";
        agentLastStructure = "";
        agentMessageContent.innerHTML =
          '<div class="agent-empty-state">' +
          '<svg class="agent-empty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">' +
          '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />' +
          "</svg>" +
          '<span class="agent-empty-text">Click Start to begin streaming</span>' +
          "</div>";
        if (agentCharCount) agentCharCount.textContent = "0";
        if (agentTotalChars) agentTotalChars.textContent = "0";
        if (agentProgressFill) agentProgressFill.style.width = "0%";
        if (agentStatusText) agentStatusText.textContent = "Ready";
        if (agentStatusDot) agentStatusDot.classList.remove("active");

        // Dispose editors
        agentCodeBlockEditors.forEach((editor) => {
          try {
            editor.dispose();
          } catch (e) {}
        });
        agentCodeBlockEditors.clear();
      }

      // Reset to send state
      setProcessingState("send");
      break;

    case "modelInfo":
      if (message.provider && message.model) {
        const providerLabels = {
          openai: "OpenAI",
          claude: "Claude",
          gemini: "Gemini",
        };
        const providerLabel = providerLabels[message.provider] || "OpenAI";

        currentProvider = message.provider;
        currentModel = message.model;

        // Update provider dropdown selection
        providerText.textContent = providerLabel;
        document.querySelectorAll(".provider-option").forEach((option) => {
          option.classList.remove("selected");
        });
        const selectedOption = document.querySelector(
          `.provider-option[data-provider="${message.provider}"]`
        );
        if (selectedOption) {
          selectedOption.classList.add("selected");
        }

        // Populate model dropdown and set current model
        populateModelDropdown(message.provider);
        modelText.textContent = message.model;

        // Update selected model in dropdown
        document.querySelectorAll(".model-option").forEach((option) => {
          option.classList.remove("selected");
        });
        const selectedModelOption = document.querySelector(
          `.model-option[data-model="${message.model}"]`
        );
        if (selectedModelOption) {
          selectedModelOption.classList.add("selected");
        }
      }
      break;

    case "terminalList":
      updateTerminalList(message.terminals);
      break;

    case "confirmationRequest":
      addConfirmationMessage(message.data);
      break;

    case "processingStopped":
      console.log("UI: Received processingStopped message");
      console.log("UI: currentAiMessage exists:", !!currentAiMessage);
      if (currentAiMessage) {
        console.log(
          "UI: currentAiMessage.element.className:",
          currentAiMessage.element.className
        );
      }
      // Processing was stopped - remove typing indicator and reset to send state
      if (
        currentAiMessage &&
        currentAiMessage.element.className === "typing-indicator"
      ) {
        console.log("UI: Removing typing indicator");
        currentAiMessage.element.remove();
        currentAiMessage = null;
      } else {
        console.log("UI: No typing indicator to remove");
      }
      setProcessingState("send");
      break;
  }
});
