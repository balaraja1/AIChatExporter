/* global createTurndownService, queryFallback, slugify, assembleMarkdown, getDateString */
'use strict';

/**
 * Gemini (gemini.google.com) DOM extractor.
 *
 * Tested against gemini.google.com (Feb 2026).
 *
 * DOM structure:
 *   <user-query>
 *     .query-text                          user's prompt text
 *   <model-response>
 *     <message-content>
 *       .markdown                          model's response content
 */

(function () {
  const turndown = createTurndownService();

  function getTitle() {
    const pageTitle = document.title || '';
    if (pageTitle && pageTitle !== 'Gemini' && pageTitle !== 'Google Gemini') {
      return pageTitle
        .replace(/\s*[-–—]\s*Google\s*Gemini$/, '')
        .replace(/\s*[-–—]\s*Gemini$/, '')
        .trim() || 'Untitled Chat';
    }

    // Fallback: active sidebar conversation
    const activeConv = queryFallback(document, [
      'side-nav-entry-button.selected',
      '.conversation-title.selected',
    ]);
    if (activeConv) {
      return activeConv.textContent.trim() || 'Untitled Chat';
    }

    return 'Untitled Chat';
  }

  function extractMessages() {
    const messages = [];

    // Gemini uses custom elements <user-query> and <model-response> in document order
    const turns = document.querySelectorAll('user-query, model-response');

    for (const turn of turns) {
      const tag = turn.tagName.toLowerCase();

      if (tag === 'user-query') {
        const contentEl = turn.querySelector('.query-text');
        if (contentEl) {
          const html = contentEl.innerHTML;
          if (html.trim()) {
            messages.push({ role: 'user', content: turndown.turndown(html) });
          }
        }
      } else if (tag === 'model-response') {
        // Prefer .markdown inside message-content for formatted output
        const contentEl = queryFallback(turn, [
          'message-content .markdown',
          'message-content',
        ]);
        if (contentEl) {
          const html = contentEl.innerHTML;
          if (html.trim()) {
            messages.push({ role: 'assistant', content: turndown.turndown(html) });
          }
        }
      }
    }

    return messages;
  }

  chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    if (request.action !== 'extractChat') return false;

    try {
      const title = getTitle();
      const messages = extractMessages();

      if (messages.length === 0) {
        sendResponse({ success: false, error: 'No messages found. Make sure you have a conversation open.' });
        return true;
      }

      const includeMetadata = request.includeMetadata !== false;
      const { markdown, messageCount } = assembleMarkdown(title, 'Gemini', messages, includeMetadata);

      sendResponse({
        success: true,
        platform: 'gemini',
        title,
        slug: slugify(title),
        dateString: getDateString(),
        markdown,
        messageCount,
      });
    } catch (e) {
      sendResponse({ success: false, error: 'Extraction failed: ' + e.message });
    }

    return true;
  });
})();
