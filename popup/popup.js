'use strict';

const DEFAULT_PATHS = {
  chatgpt: '/Users/balaraja/Documents/chatgpt-exports',
  claude: '/Users/balaraja/Documents/claude-exports',
  gemini: '/Users/balaraja/Documents/gemini-exports',
};

const PLATFORM_PATTERNS = {
  chatgpt: /^https:\/\/(chatgpt\.com|chat\.openai\.com)\//,
  claude: /^https:\/\/claude\.ai\//,
  gemini: /^https:\/\/gemini\.google\.com\//,
};

const PLATFORM_LABELS = {
  chatgpt: 'ChatGPT',
  claude: 'Claude',
  gemini: 'Gemini',
};

// DOM elements
const exportBtn = document.getElementById('export-btn');
const statusEl = document.getElementById('status');
const badgeEl = document.getElementById('platform-badge');
const notSupportedEl = document.getElementById('not-supported');
const pathInputs = {
  chatgpt: document.getElementById('path-chatgpt'),
  claude: document.getElementById('path-claude'),
  gemini: document.getElementById('path-gemini'),
};
const metadataCheckbox = document.getElementById('include-metadata');
const saveSettingsBtn = document.getElementById('save-settings');

let currentPlatform = null;
let currentTabId = null;

/**
 * Detect which platform the active tab is on.
 */
async function detectPlatform() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url) return null;

  currentTabId = tab.id;

  for (const [platform, pattern] of Object.entries(PLATFORM_PATTERNS)) {
    if (pattern.test(tab.url)) return platform;
  }
  return null;
}

/**
 * Load saved settings from chrome.storage.sync.
 */
async function loadSettings() {
  const result = await chrome.storage.sync.get({
    paths: DEFAULT_PATHS,
    includeMetadata: true,
  });

  for (const [platform, input] of Object.entries(pathInputs)) {
    input.value = result.paths[platform] || DEFAULT_PATHS[platform];
  }
  metadataCheckbox.checked = result.includeMetadata;
}

/**
 * Save settings to chrome.storage.sync.
 */
async function saveSettings() {
  const paths = {};
  for (const [platform, input] of Object.entries(pathInputs)) {
    paths[platform] = input.value.trim() || DEFAULT_PATHS[platform];
  }

  await chrome.storage.sync.set({
    paths,
    includeMetadata: metadataCheckbox.checked,
  });

  showStatus('Settings saved.', 'info');
}

/**
 * Show a status message.
 */
function showStatus(message, type = 'info') {
  statusEl.textContent = message;
  statusEl.className = 'status status-' + type;
  statusEl.classList.remove('hidden');
}

/**
 * Hide the status message.
 */
function hideStatus() {
  statusEl.classList.add('hidden');
}

/**
 * Run the export flow.
 */
async function runExport() {
  if (!currentPlatform || !currentTabId) return;

  exportBtn.disabled = true;
  exportBtn.textContent = 'Exporting...';
  exportBtn.classList.add('exporting');
  hideStatus();

  try {
    // 1. Get settings
    const settings = await chrome.storage.sync.get({
      paths: DEFAULT_PATHS,
      includeMetadata: true,
    });

    // 2. Send extraction request to content script
    const extractResult = await chrome.tabs.sendMessage(currentTabId, {
      action: 'extractChat',
      includeMetadata: settings.includeMetadata,
    });

    if (!extractResult || !extractResult.success) {
      showStatus(extractResult?.error || 'Failed to extract chat.', 'error');
      return;
    }

    // 3. Build file path
    const basePath = settings.paths[currentPlatform] || DEFAULT_PATHS[currentPlatform];
    const filename = extractResult.dateString + '_' + extractResult.slug + '.md';
    const filePath = basePath + '/' + filename;

    // 4. Send to background for native host write
    const saveResult = await chrome.runtime.sendMessage({
      action: 'saveFile',
      filePath,
      content: extractResult.markdown,
    });

    if (saveResult && saveResult.success) {
      showStatus(
        'Exported ' + extractResult.messageCount + ' messages to ' + filename,
        'success'
      );
    } else {
      showStatus(
        'Save failed: ' + (saveResult?.error || 'Unknown error'),
        'error'
      );
    }
  } catch (e) {
    const msg = e.message || String(e);
    if (msg.includes('Could not establish connection') || msg.includes('Receiving end does not exist')) {
      showStatus('Content script not loaded. Try refreshing the page.', 'error');
    } else if (msg.includes('Native host')) {
      showStatus('Native host not installed. Run install.sh first.', 'error');
    } else {
      showStatus('Error: ' + msg, 'error');
    }
  } finally {
    exportBtn.disabled = false;
    exportBtn.textContent = 'Export as Markdown';
    exportBtn.classList.remove('exporting');
  }
}

// Initialize popup
async function init() {
  await loadSettings();

  currentPlatform = await detectPlatform();

  if (currentPlatform) {
    badgeEl.textContent = PLATFORM_LABELS[currentPlatform];
    badgeEl.className = 'badge ' + currentPlatform;
    badgeEl.classList.remove('hidden');
    exportBtn.disabled = false;
    notSupportedEl.classList.add('hidden');
  } else {
    badgeEl.classList.add('hidden');
    exportBtn.disabled = true;
    notSupportedEl.classList.remove('hidden');
  }
}

// Event listeners
exportBtn.addEventListener('click', runExport);
saveSettingsBtn.addEventListener('click', saveSettings);

init();
