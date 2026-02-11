/* global createTurndownService, queryFallback, slugify, assembleMarkdown, getDateString */
'use strict';

/**
 * Claude.ai DOM extractor.
 *
 * Tested against claude.ai (Feb 2026).
 *
 * DOM structure:
 *   .flex-1.flex.flex-col.px-4.max-w-3xl  (conversation column)
 *     div  (turn — alternating user / assistant)
 *       [data-testid="user-message"]        for user turns
 *       .font-claude-response               for assistant turns
 *         .grid .row-start-1                   thinking summary
 *         .grid .row-start-2                   actual response body
 *           .font-claude-response-body           paragraph content
 *
 * Artifacts:
 *   .artifact-block-cell                    clickable artifact card in chat
 *   right panel after click:
 *     .standard-markdown                    rendered text artifact content
 *   Download API for file artifacts:
 *     /api/organizations/{orgId}/conversations/{convId}/wiggle/download-file?path={path}
 */

(function () {
  const turndown = createTurndownService();

  function getTitle() {
    const pageTitle = document.title || '';
    if (pageTitle && pageTitle !== 'Claude') {
      return pageTitle.replace(/\s*[-–—]\s*Claude$/, '').trim() || 'Untitled Chat';
    }

    const heading = queryFallback(document, [
      'button[data-testid="chat-title-button"]',
      'button[data-testid="chat-title"]',
      'h1',
    ]);
    if (heading) {
      return heading.textContent.trim() || 'Untitled Chat';
    }

    return 'Untitled Chat';
  }

  function isStreaming() {
    return !!document.querySelector('[data-is-streaming="true"]');
  }

  function extractMessages() {
    const messages = [];

    const convCol = document.querySelector('.flex-1.flex.flex-col.px-4.max-w-3xl');
    if (!convCol) return messages;

    for (const turn of convCol.children) {
      if (turn.tagName !== 'DIV') continue;

      const userEl = turn.querySelector('[data-testid="user-message"]');
      const assistantEl = turn.querySelector('.font-claude-response');

      if (userEl) {
        const html = userEl.innerHTML;
        if (html.trim()) {
          messages.push({ role: 'user', content: turndown.turndown(html) });
        }
      } else if (assistantEl) {
        const bodyContainer = assistantEl.querySelector('.row-start-2') || assistantEl;
        const html = bodyContainer.innerHTML;
        if (html.trim()) {
          messages.push({ role: 'assistant', content: turndown.turndown(html) });
        }
      }
    }

    return messages;
  }

  /**
   * Discover all artifact blocks in the conversation.
   * Returns metadata for each without opening them yet.
   */
  function discoverArtifacts() {
    const blocks = document.querySelectorAll('.artifact-block-cell');
    const seen = new Set();
    const artifacts = [];

    for (const block of blocks) {
      const text = block.textContent.trim().replace(/\n+/g, ' ');

      // Determine type: file artifacts say "Document · DOCX" etc.
      const isFile = /\b(DOCX|PDF|CSV|XLSX|ZIP|PNG|JPG|SVG)\b/.test(text);
      const fileTypeMatch = text.match(/\b(DOCX|PDF|CSV|XLSX|ZIP|PNG|JPG|SVG)\b/);
      const fileType = fileTypeMatch ? fileTypeMatch[1].toLowerCase() : null;

      // Extract title: text before "Document" or "Code" label
      let title = text
        .replace(/Document\s*·\s*\w+\s*(Download)?/i, '')
        .replace(/Code\s*·\s*\w+/i, '')
        .replace(/\s*Download\s*$/, '')
        .trim();

      // Deduplicate by title (same artifact appears multiple times if revised)
      if (!title || seen.has(title)) continue;
      seen.add(title);

      const clickTarget = block.closest('[role="button"]') || block;
      artifacts.push({ title, isFile, fileType, clickTarget, element: block });
    }

    return artifacts;
  }

  /**
   * Wait for the artifact panel to render after clicking an artifact block.
   */
  function waitForPanel(expectedTitle, timeout = 3000) {
    return new Promise((resolve) => {
      const start = Date.now();

      function check() {
        // Look for .standard-markdown in the right panel area
        const panels = document.querySelectorAll('.standard-markdown');
        for (const panel of panels) {
          const rect = panel.getBoundingClientRect();
          // Panel is on the right side of the viewport
          if (rect.left > window.innerWidth * 0.4 && rect.width > 100 && rect.height > 50) {
            resolve(panel);
            return;
          }
        }

        if (Date.now() - start > timeout) {
          resolve(null);
          return;
        }

        requestAnimationFrame(check);
      }

      // Small initial delay to let the click register
      setTimeout(check, 200);
    });
  }

  /**
   * Get the org ID and conversation ID for constructing download URLs.
   */
  function getApiIds() {
    const orgMatch = document.cookie.match(/lastActiveOrg=([^;]+)/);
    const orgId = orgMatch ? orgMatch[1] : null;

    const convMatch = window.location.pathname.match(/\/chat\/([a-f0-9-]+)/);
    const convId = convMatch ? convMatch[1] : null;

    return { orgId, convId };
  }

  /**
   * Fetch a file artifact as a base64-encoded string.
   */
  async function fetchFileArtifact(title, fileType) {
    const { orgId, convId } = getApiIds();
    if (!orgId || !convId) return null;

    // Construct the filename from the title (Claude uses snake_case for file outputs)
    const fileName = title.replace(/\s+/g, '_') + '.' + fileType;
    const filePath = '/mnt/user-data/outputs/' + fileName;
    const url = '/api/organizations/' + orgId + '/conversations/' + convId +
      '/wiggle/download-file?path=' + encodeURIComponent(filePath);

    try {
      const response = await fetch(url, { credentials: 'include' });
      if (!response.ok) {
        return { error: 'Download failed (HTTP ' + response.status + '). The conversation sandbox may have expired.' };
      }

      const blob = await response.blob();
      // Convert to base64 for sending through Chrome messaging
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          // reader.result is "data:<mime>;base64,<data>"
          const base64 = reader.result.split(',')[1];
          resolve({ base64, mimeType: blob.type, fileName });
        };
        reader.onerror = () => resolve({ error: 'Failed to read file data' });
        reader.readAsDataURL(blob);
      });
    } catch (e) {
      return { error: e.message };
    }
  }

  /**
   * Extract all artifacts: text content and file downloads.
   * This is async because it needs to click each artifact and wait for the panel.
   */
  async function extractArtifacts() {
    const artifacts = discoverArtifacts();
    if (artifacts.length === 0) return [];

    const results = [];

    for (const artifact of artifacts) {
      if (artifact.isFile) {
        // File artifact — try to download via API
        const fileResult = await fetchFileArtifact(artifact.title, artifact.fileType);
        if (fileResult && !fileResult.error) {
          results.push({
            type: 'file',
            title: artifact.title,
            fileName: fileResult.fileName,
            base64: fileResult.base64,
            mimeType: fileResult.mimeType,
          });
        } else {
          results.push({
            type: 'file',
            title: artifact.title,
            fileName: artifact.title + '.' + artifact.fileType,
            error: fileResult ? fileResult.error : 'Download failed',
          });
        }
      } else {
        // Text artifact — click to open panel, then scrape
        artifact.clickTarget.click();
        const panel = await waitForPanel(artifact.title);

        if (panel) {
          const html = panel.innerHTML;
          const markdown = turndown.turndown(html);
          results.push({
            type: 'text',
            title: artifact.title,
            markdown,
          });
        } else {
          results.push({
            type: 'text',
            title: artifact.title,
            error: 'Panel did not open',
          });
        }
      }
    }

    return results;
  }

  // Listen for extraction requests
  chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    if (request.action === 'extractChat') {
      if (isStreaming()) {
        sendResponse({ success: false, error: 'Claude is still streaming a response. Wait for it to finish.' });
        return true;
      }

      try {
        const title = getTitle();
        const messages = extractMessages();

        if (messages.length === 0) {
          sendResponse({ success: false, error: 'No messages found. Make sure you have a conversation open.' });
          return true;
        }

        const includeMetadata = request.includeMetadata !== false;
        const { markdown, messageCount } = assembleMarkdown(title, 'Claude', messages, includeMetadata);
        const hasArtifacts = document.querySelectorAll('.artifact-block-cell').length > 0;

        sendResponse({
          success: true,
          platform: 'claude',
          title,
          slug: slugify(title),
          dateString: getDateString(),
          markdown,
          messageCount,
          hasArtifacts,
        });
      } catch (e) {
        sendResponse({ success: false, error: 'Extraction failed: ' + e.message });
      }

      return true;
    }

    if (request.action === 'extractArtifacts') {
      extractArtifacts()
        .then((artifacts) => {
          sendResponse({ success: true, artifacts });
        })
        .catch((e) => {
          sendResponse({ success: false, error: 'Artifact extraction failed: ' + e.message });
        });

      return true; // async
    }

    return false;
  });
})();
