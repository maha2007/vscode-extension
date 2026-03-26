#!/usr/bin/env node

/**
 * Development server for webview UI files
 * Serves chat.js, styles.css, and template.html on port 4200
 * Allows hot-reloading during development
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 4200;
const UI_DIR = path.join(__dirname, 'src', 'chat', 'ui');

const MIME_TYPES = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
};

const server = http.createServer((req, res) => {
  // Enable CORS for VS Code webview
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  // Parse URL
  const urlPath = req.url === '/' ? '/template.html' : req.url;
  const filePath = path.join(UI_DIR, urlPath);
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'text/plain';

  // Security: only serve files from UI directory
  if (!filePath.startsWith(UI_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }

  // Check if file exists
  fs.access(filePath, fs.constants.F_OK, (err) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('File not found');
      return;
    }

    // Read and serve file
    fs.readFile(filePath, 'utf8', (err, data) => {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Error reading file');
        return;
      }

      res.writeHead(200, { 'Content-Type': contentType });
      res.end(data);
    });
  });
});

server.listen(PORT, () => {
  console.log(`🚀 Webview UI Dev Server running on http://localhost:${PORT}`);
  console.log(`📁 Serving files from: ${UI_DIR}`);
  console.log(`\nAvailable endpoints:`);
  console.log(`  - http://localhost:${PORT}/template.html`);
  console.log(`  - http://localhost:${PORT}/chat.js`);
  console.log(`  - http://localhost:${PORT}/styles.css`);
  console.log(`\nPress Ctrl+C to stop the server\n`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`❌ Port ${PORT} is already in use.`);
    console.error(`   Kill the process using: lsof -ti:${PORT} | xargs kill -9`);
  } else {
    console.error('Server error:', err);
  }
  process.exit(1);
});

