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

    // Find the conversation column that contains all turns
    const convCol = document.querySelector('.flex-1.flex.flex-col.px-4.max-w-3xl');
    if (!convCol) return messages;

    // Each direct child div is a turn (user or assistant)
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
        // The response body is inside .row-start-2 to skip the thinking summary in .row-start-1
        const bodyContainer = assistantEl.querySelector('.row-start-2') || assistantEl;
        const html = bodyContainer.innerHTML;
        if (html.trim()) {
          messages.push({ role: 'assistant', content: turndown.turndown(html) });
        }
      }
    }

    return messages;
  }

  chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    if (request.action !== 'extractChat') return false;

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

      sendResponse({
        success: true,
        platform: 'claude',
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
