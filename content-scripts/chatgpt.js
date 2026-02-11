/* global createTurndownService, queryFallback, queryAllFallback, slugify, assembleMarkdown, getDateString */
'use strict';

/**
 * ChatGPT DOM extractor.
 *
 * Tested against chatgpt.com (Feb 2026).
 * Selectors ordered by stability: data-testid > semantic attributes > class names.
 */

(function () {
  const turndown = createTurndownService();

  /**
   * Extract the chat title from the page.
   */
  function getTitle() {
    // Try the page <title> which is usually "ChatGPT - <conversation title>"
    const pageTitle = document.title || '';
    if (pageTitle && pageTitle !== 'ChatGPT') {
      return pageTitle.replace(/^ChatGPT\s*[-–—]\s*/, '').trim() || 'Untitled Chat';
    }

    // Fallback: first heading in the sidebar active item
    const activeNav = queryFallback(document, [
      'nav a[aria-current="page"]',
      'nav .bg-token-sidebar-surface-secondary',
    ]);
    if (activeNav) {
      return activeNav.textContent.trim() || 'Untitled Chat';
    }

    return 'Untitled Chat';
  }

  /**
   * Extract all conversation messages.
   */
  function extractMessages() {
    const messages = [];

    // Primary: article elements with conversation-turn data-testid
    const turnSelectors = [
      'article[data-testid^="conversation-turn-"]',
      '[data-testid^="conversation-turn-"]',
      'div.group\\/conversation-turn',
    ];

    const turns = queryAllFallback(document, turnSelectors);

    for (const turn of turns) {
      // Detect role
      const roleAttr = turn.querySelector('[data-message-author-role]');
      let role = 'unknown';
      if (roleAttr) {
        role = roleAttr.getAttribute('data-message-author-role');
      } else {
        // Fallback: check for user/assistant indicators
        if (turn.querySelector('.whitespace-pre-wrap') && !turn.querySelector('.markdown')) {
          role = 'user';
        } else if (turn.querySelector('.markdown')) {
          role = 'assistant';
        }
      }

      // Map roles
      if (role === 'user') role = 'user';
      else if (role === 'assistant') role = 'assistant';
      else if (role === 'system' || role === 'tool') continue; // skip system/tool messages
      else continue; // skip unknown

      // Extract content
      let contentHtml = '';
      if (role === 'assistant') {
        const contentEl = queryFallback(turn, [
          '.markdown.prose',
          '.markdown',
          '[data-message-author-role="assistant"] .whitespace-pre-wrap',
        ]);
        if (contentEl) {
          contentHtml = contentEl.innerHTML;
        }
      } else {
        const contentEl = queryFallback(turn, [
          '[data-message-author-role="user"] .whitespace-pre-wrap',
          '.whitespace-pre-wrap',
        ]);
        if (contentEl) {
          contentHtml = contentEl.innerHTML;
        }
      }

      if (!contentHtml.trim()) continue;

      const markdown = turndown.turndown(contentHtml);
      messages.push({ role, content: markdown });
    }

    return messages;
  }

  // Listen for extraction requests from popup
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
      const { markdown, messageCount } = assembleMarkdown(title, 'ChatGPT', messages, includeMetadata);

      sendResponse({
        success: true,
        platform: 'chatgpt',
        title,
        slug: slugify(title),
        dateString: getDateString(),
        markdown,
        messageCount,
      });
    } catch (e) {
      sendResponse({ success: false, error: 'Extraction failed: ' + e.message });
    }

    return true; // keep message channel open for async response
  });
})();
