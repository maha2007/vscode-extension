/**
 * Simulation Tab Controller - Handles streaming simulation functionality
 */
(function() {
    // Sample markdown content
    const sampleContent = '# Welcome to Streaming Test\n\n' +
        'This is a **test** of streaming markdown content with code blocks.\n\n' +
        'Here\'s some regular text that will stream character by character.\n\n' +
        '## Code Example\n\n' +
        'Let\'s see a TypeScript example:\n\n' +
        '```typescript\n' +
        'interface User {\n' +
        '  id: number;\n' +
        '  name: string;\n' +
        '  email: string;\n' +
        '}\n\n' +
        'function greetUser(user: User): string {\n' +
        '  return `Hello, ${user.name}!`;\n' +
        '}\n\n' +
        'const user: User = {\n' +
        '  id: 1,\n' +
        '  name: "John",\n' +
        '  email: "john@example.com"\n' +
        '};\n\n' +
        'console.log(greetUser(user));\n' +
        '```\n\n' +
        'After the code block, we continue with more text.\n\n' +
        'Here\'s a Python example:\n\n' +
        '```python\n' +
        'def calculate_sum(numbers):\n' +
        '    total = 0\n' +
        '    for num in numbers:\n' +
        '        total += num\n' +
        '    return total\n\n' +
        'result = calculate_sum([1, 2, 3, 4, 5])\n' +
        'print(f"Sum: {result}")\n' +
        '```\n\n' +
        'And finally, some JavaScript:\n\n' +
        '```javascript\n' +
        'const data = {\n' +
        '  users: [\n' +
        '    { id: 1, name: "Alice" },\n' +
        '    { id: 2, name: "Bob" }\n' +
        '  ]\n' +
        '};\n\n' +
        'data.users.forEach(user => {\n' +
        '  console.log(`User: ${user.name}`);\n' +
        '});\n' +
        '```\n\n' +
        'That\'s the end of our test content!';

    let currentIndex = 0;
    let isStreaming = false;
    let streamInterval = null;
    let currentText = '';

    const startBtn = document.getElementById('simulationStartBtn');
    const stopBtn = document.getElementById('simulationStopBtn');
    const statusText = document.getElementById('simulationStatusText');
    const statusDot = document.getElementById('simulationStatusDot');
    const charCount = document.getElementById('simulationCharCount');
    const totalChars = document.getElementById('simulationTotalChars');
    const progressFill = document.getElementById('simulationProgressFill');
    const messageContent = document.getElementById('simulationMessageContent');

    if (startBtn && stopBtn && statusText && statusDot && charCount && totalChars && progressFill && messageContent) {
        // Set total chars
        totalChars.textContent = sampleContent.length;

        // Load Monaco Editor from CDN
        function loadMonaco() {
            return new Promise((resolve, reject) => {
                if (window.monaco) {
                    resolve(window.monaco);
                    return;
                }

                const script = document.createElement('script');
                script.src = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.45.0/min/vs/loader.js';
                script.onload = () => {
                    require.config({ paths: { vs: 'https://cdn.jsdelivr.net/npm/monaco-editor@0.45.0/min/vs' } });
                    require(['vs/editor/editor.main'], (monaco) => {
                        window.monaco = monaco;
                        resolve(monaco);
                    });
                };
                script.onerror = reject;
                document.head.appendChild(script);
            });
        }

        function formatMarkdown(text) {
            if (!text) return [];

            const parts = [];
            let lastIndex = 0;
            const codeBlockMarkers = [];
            let searchIndex = 0;

            // Find all ``` markers
            while (true) {
                const markerIndex = text.indexOf('```', searchIndex);
                if (markerIndex === -1) break;
                codeBlockMarkers.push(markerIndex);
                searchIndex = markerIndex + 3;
            }

            // Process code blocks
            for (let i = 0; i < codeBlockMarkers.length; i += 2) {
                const openIndex = codeBlockMarkers[i];
                const closeIndex = i + 1 < codeBlockMarkers.length ? codeBlockMarkers[i + 1] : -1;

                if (openIndex > lastIndex) {
                    parts.push({ type: 'text', content: text.substring(lastIndex, openIndex) });
                }

                const codeStart = openIndex + 3;
                const lineEnd = text.indexOf('\n', codeStart);
                const firstLine = lineEnd !== -1 ? text.substring(codeStart, lineEnd) : text.substring(codeStart);
                const langMatch = firstLine.match(/^(\w+)/);
                const lang = langMatch ? langMatch[1] : 'code';
                const codeStartPos = codeStart + (langMatch ? langMatch[0].length : 0);
                const actualCodeStart = codeStartPos + (lineEnd !== -1 ? 1 : 0);

                if (closeIndex !== -1) {
                    const code = text.substring(actualCodeStart, closeIndex);
                    parts.push({ type: 'code', lang: lang, code: code, incomplete: false });
                    lastIndex = closeIndex + 3;
                } else {
                    const code = text.substring(actualCodeStart);
                    parts.push({ type: 'code', lang: lang, code: code, incomplete: true });
                    lastIndex = text.length;
                    break;
                }
            }

            if (lastIndex < text.length) {
                parts.push({ type: 'text', content: text.substring(lastIndex) });
            }

            if (parts.length === 0) {
                parts.push({ type: 'text', content: text });
            }

            return parts;
        }

        function formatTextContent(text) {
            let html = text
                .replace(/`([^`\n]+)`/g, '<code>$1</code>')
                .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
                .replace(/\*([^*]+)\*/g, '<em>$1</em>')
                .replace(/^### (.*$)/gm, '<h3>$1</h3>')
                .replace(/^## (.*$)/gm, '<h2>$1</h2>')
                .replace(/^# (.*$)/gm, '<h1>$1</h1>')
                .replace(/\n\n/g, '</p><p>')
                .replace(/\n/g, '<br>');

            if (!html.startsWith('<')) {
                html = '<p>' + html + '</p>';
            }
            return html;
        }

        async function createMonacoEditor(containerId, code, language) {
            const monaco = await loadMonaco();
            const container = document.getElementById(containerId);

            if (!container) return null;

            const editor = monaco.editor.create(container, {
                value: code,
                language: language,
                theme: 'vs-dark',
                readOnly: true,
                fontSize: 13,
                fontFamily: '"IBM Plex Mono", Consolas, Monaco, monospace',
                automaticLayout: true,
                minimap: { enabled: false },
                lineNumbers: 'on',
                scrollBeyondLastLine: false,
                wordWrap: 'on',
                renderLineHighlight: 'none',
                contextmenu: false,
                padding: { top: 12, bottom: 12 },
            });

            return editor;
        }

        const codeBlockEditors = new Map();
        let isMonacoLoaded = false;
        let lastStructure = '';

        // Pre-load Monaco
        loadMonaco().then(() => {
            isMonacoLoaded = true;
            console.log('Monaco loaded');
        }).catch(err => {
            console.error('Failed to load Monaco:', err);
        });

        function getStructureHash(parts) {
            return parts.map(p => p.type + (p.lang || '')).join('|');
        }

        function renderContent(text) {
            if (!text.trim()) {
                messageContent.innerHTML = '';
                return;
            }

            const parts = formatMarkdown(text);
            const hasCodeBlocks = parts.some(p => p.type === 'code');

            // No code blocks - update text immediately
            if (!hasCodeBlocks) {
                const textElement = messageContent.querySelector('.simulation-text-content');
                if (textElement) {
                    textElement.innerHTML = formatTextContent(text);
                } else {
                    messageContent.innerHTML = '<div class="simulation-text-content">' + formatTextContent(text) + '</div>';
                }
                return;
            }

            // Check if structure changed (new code block appeared)
            const currentStructure = getStructureHash(parts);
            const structureChanged = currentStructure !== lastStructure;

            if (structureChanged) {
                lastStructure = currentStructure;

                // Dispose old editors
                codeBlockEditors.forEach(editor => {
                    try { editor.dispose(); } catch (e) { }
                });
                codeBlockEditors.clear();

                // Rebuild entire HTML
                let html = '';
                parts.forEach((part, index) => {
                    if (part.type === 'code') {
                        const containerId = 'simulation-monaco-' + index;
                        html += '<div class="simulation-code-block-container">' +
                            '<div class="simulation-code-block-header">' +
                            '<span class="simulation-code-language' + (part.incomplete ? ' streaming' : '') + '">' + part.lang.toUpperCase() + '</span>' +
                            '</div>' +
                            '<div id="' + containerId + '" class="simulation-monaco-container"></div>' +
                            '</div>';
                    } else {
                        const content = part.content || '';
                        if (content.trim()) {
                            html += '<div class="simulation-text-content">' + formatTextContent(content) + '</div>';
                        }
                    }
                });

                messageContent.innerHTML = html;

                // Create Monaco editors IMMEDIATELY
                if (isMonacoLoaded) {
                    parts.forEach((part, index) => {
                        if (part.type === 'code') {
                            const containerId = 'simulation-monaco-' + index;
                            const container = document.getElementById(containerId);
                            if (container) {
                                createMonacoEditor(containerId, part.code, part.lang).then(editor => {
                                    if (editor) {
                                        codeBlockEditors.set(containerId, editor);
                                    }
                                }).catch(console.error);
                            }
                        }
                    });
                }
            } else {
                // Structure same - just update content
                const textElements = messageContent.querySelectorAll('.simulation-text-content');
                let textIndex = 0;
                parts.forEach((part) => {
                    if (part.type === 'text' && part.content.trim()) {
                        if (textElements[textIndex]) {
                            textElements[textIndex].innerHTML = formatTextContent(part.content);
                        }
                        textIndex++;
                    }
                });

                // Update code editors
                parts.forEach((part, index) => {
                    if (part.type === 'code') {
                        const containerId = 'simulation-monaco-' + index;
                        const editor = codeBlockEditors.get(containerId);
                        if (editor) {
                            try {
                                const currentValue = editor.getValue();
                                if (currentValue !== part.code) {
                                    editor.setValue(part.code);
                                }
                            } catch (e) { }
                        } else if (isMonacoLoaded) {
                            const container = document.getElementById(containerId);
                            if (container) {
                                createMonacoEditor(containerId, part.code, part.lang).then(ed => {
                                    if (ed) codeBlockEditors.set(containerId, ed);
                                }).catch(console.error);
                            }
                        }

                        // Update streaming indicator
                        const header = document.querySelector('#' + containerId)?.previousElementSibling;
                        if (header) {
                            const langSpan = header.querySelector('.simulation-code-language');
                            if (langSpan) {
                                if (part.incomplete) {
                                    langSpan.classList.add('streaming');
                                } else {
                                    langSpan.classList.remove('streaming');
                                }
                            }
                        }
                    }
                });
            }
        }

        function startStreaming() {
            if (isStreaming) return;

            isStreaming = true;
            currentIndex = 0;
            currentText = '';
            lastStructure = '';
            messageContent.innerHTML = '';

            // Dispose editors
            codeBlockEditors.forEach(editor => {
                try { editor.dispose(); } catch (e) { }
            });
            codeBlockEditors.clear();

            startBtn.disabled = true;
            stopBtn.disabled = false;
            statusText.textContent = 'Streaming';
            statusDot.classList.add('active');

            streamInterval = setInterval(() => {
                if (currentIndex >= sampleContent.length) {
                    stopStreaming();
                    return;
                }

                currentText += sampleContent[currentIndex];
                currentIndex++;

                renderContent(currentText);

                charCount.textContent = currentIndex;
                progressFill.style.width = ((currentIndex / sampleContent.length) * 100) + '%';
            }, 12);
        }

        function stopStreaming() {
            if (!isStreaming) return;

            isStreaming = false;
            if (streamInterval) {
                clearInterval(streamInterval);
                streamInterval = null;
            }

            startBtn.disabled = false;
            stopBtn.disabled = true;
            statusText.textContent = currentIndex >= sampleContent.length ? 'Complete' : 'Stopped';
            statusDot.classList.remove('active');
        }

        startBtn.addEventListener('click', startStreaming);
        stopBtn.addEventListener('click', stopStreaming);
    }
})();

