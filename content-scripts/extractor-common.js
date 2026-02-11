/* global TurndownService */
'use strict';

/**
 * Shared utilities for all platform extractors.
 */

/**
 * Create a Turndown instance with custom rules for code blocks and other formatting.
 */
function createTurndownService() {
  const td = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '*',
  });

  // Custom rule: fenced code blocks with language annotation
  td.addRule('fencedCodeBlock', {
    filter(node) {
      return (
        node.nodeName === 'PRE' &&
        node.querySelector('code')
      );
    },
    replacement(_content, node) {
      const code = node.querySelector('code');
      const text = code.textContent || '';
      // Try to detect language from class (e.g. "language-python", "hljs language-js")
      const langMatch = (code.className || '').match(/language-(\w+)/);
      const lang = langMatch ? langMatch[1] : '';
      return '\n\n```' + lang + '\n' + text.replace(/\n$/, '') + '\n```\n\n';
    },
  });

  // Custom rule: inline code
  td.addRule('inlineCode', {
    filter(node) {
      return (
        node.nodeName === 'CODE' &&
        node.parentNode &&
        node.parentNode.nodeName !== 'PRE'
      );
    },
    replacement(_content, node) {
      const text = node.textContent || '';
      if (text.includes('`')) {
        return '`` ' + text + ' ``';
      }
      return '`' + text + '`';
    },
  });

  return td;
}

/**
 * Try multiple selectors on a parent, return the first non-null result.
 */
function queryFallback(parent, selectors) {
  for (const sel of selectors) {
    try {
      const result = parent.querySelector(sel);
      if (result) return result;
    } catch (_e) {
      // Invalid selector, skip
    }
  }
  return null;
}

/**
 * Try multiple selectors on a parent, return all matches from the first selector that yields results.
 */
function queryAllFallback(parent, selectors) {
  for (const sel of selectors) {
    try {
      const results = parent.querySelectorAll(sel);
      if (results.length > 0) return Array.from(results);
    } catch (_e) {
      // Invalid selector, skip
    }
  }
  return [];
}

/**
 * Convert a string to a URL/filename-safe slug.
 */
function slugify(text) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .substring(0, 80);
}

/**
 * Assemble the final markdown document.
 * @param {string} title - Chat title
 * @param {string} platform - Platform name (ChatGPT, Claude, Gemini)
 * @param {{role: string, content: string}[]} messages - Extracted messages
 * @param {boolean} includeMetadata - Whether to include the metadata header
 * @returns {{markdown: string, messageCount: number}}
 */
function assembleMarkdown(title, platform, messages, includeMetadata = true) {
  const lines = [];

  lines.push('# ' + title);
  lines.push('');

  if (includeMetadata) {
    const now = new Date();
    const timestamp = now.getFullYear() + '-' +
      String(now.getMonth() + 1).padStart(2, '0') + '-' +
      String(now.getDate()).padStart(2, '0') + ' ' +
      String(now.getHours()).padStart(2, '0') + ':' +
      String(now.getMinutes()).padStart(2, '0') + ':' +
      String(now.getSeconds()).padStart(2, '0');

    lines.push('**Platform**: ' + platform);
    lines.push('**Exported**: ' + timestamp);
    lines.push('**Messages**: ' + messages.length);
    lines.push('');
  }

  lines.push('---');
  lines.push('');

  for (const msg of messages) {
    const roleLabel = msg.role.charAt(0).toUpperCase() + msg.role.slice(1);
    lines.push('## ' + roleLabel);
    lines.push('');
    lines.push(msg.content.trim());
    lines.push('');
    lines.push('---');
    lines.push('');
  }

  lines.push('*Exported by AI Chat Exporter*');
  lines.push('');

  return {
    markdown: lines.join('\n'),
    messageCount: messages.length,
  };
}

/**
 * Get today's date as YYYY-MM-DD.
 */
function getDateString() {
  const now = new Date();
  return now.getFullYear() + '-' +
    String(now.getMonth() + 1).padStart(2, '0') + '-' +
    String(now.getDate()).padStart(2, '0');
}
