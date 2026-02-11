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
const artifactsOption = document.getElementById('artifacts-option');
const includeArtifactsCheckbox = document.getElementById('include-artifacts');
const pathInputs = {
  chatgpt: document.getElementById('path-chatgpt'),
  claude: document.getElementById('path-claude'),
  gemini: document.getElementById('path-gemini'),
};
const metadataCheckbox = document.getElementById('include-metadata');
const saveSettingsBtn = document.getElementById('save-settings');

let currentPlatform = null;
let currentTabId = null;

async function detectPlatform() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url) return null;

  currentTabId = tab.id;

  for (const [platform, pattern] of Object.entries(PLATFORM_PATTERNS)) {
    if (pattern.test(tab.url)) return platform;
  }
  return null;
}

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

function showStatus(message, type = 'info') {
  statusEl.textContent = message;
  statusEl.className = 'status status-' + type;
  statusEl.classList.remove('hidden');
}

function hideStatus() {
  statusEl.classList.add('hidden');
}

/**
 * Save artifacts to disk. Returns a summary string.
 */
async function saveArtifacts(artifacts, basePath, chatSlug, dateString) {
  const artifactDir = basePath + '/' + dateString + '_' + chatSlug + '_artifacts';
  let savedCount = 0;
  let errorCount = 0;
  const errors = [];

  for (const artifact of artifacts) {
    if (artifact.error) {
      errorCount++;
      errors.push(artifact.title + ': ' + artifact.error);
      continue;
    }

    if (artifact.type === 'text') {
      // Save as markdown file
      const fileName = artifact.title.replace(/[^\w\s-]/g, '').replace(/\s+/g, '-').substring(0, 60) + '.md';
      const filePath = artifactDir + '/' + fileName;

      const result = await chrome.runtime.sendMessage({
        action: 'saveFile',
        filePath,
        content: artifact.markdown,
      });

      if (result && result.success) {
        savedCount++;
      } else {
        errorCount++;
        errors.push(artifact.title + ': ' + (result?.error || 'Save failed'));
      }
    } else if (artifact.type === 'file' && artifact.base64) {
      // Save binary file
      const filePath = artifactDir + '/' + artifact.fileName;

      const result = await chrome.runtime.sendMessage({
        action: 'saveBinaryFile',
        filePath,
        base64: artifact.base64,
      });

      if (result && result.success) {
        savedCount++;
      } else {
        errorCount++;
        errors.push(artifact.title + ': ' + (result?.error || 'Save failed'));
      }
    }
  }

  let summary = savedCount + ' artifact' + (savedCount !== 1 ? 's' : '') + ' saved';
  if (errorCount > 0) {
    summary += ', ' + errorCount + ' failed';
    if (errors.length > 0) {
      summary += ' (' + errors[0] + (errors.length > 1 ? ', ...' : '') + ')';
    }
  }
  return summary;
}

async function runExport() {
  if (!currentPlatform || !currentTabId) return;

  exportBtn.disabled = true;
  exportBtn.textContent = 'Exporting...';
  exportBtn.classList.add('exporting');
  hideStatus();

  try {
    const settings = await chrome.storage.sync.get({
      paths: DEFAULT_PATHS,
      includeMetadata: true,
    });

    // 1. Extract chat messages
    const extractResult = await chrome.tabs.sendMessage(currentTabId, {
      action: 'extractChat',
      includeMetadata: settings.includeMetadata,
    });

    if (!extractResult || !extractResult.success) {
      showStatus(extractResult?.error || 'Failed to extract chat.', 'error');
      return;
    }

    // 2. Save chat markdown
    const basePath = settings.paths[currentPlatform] || DEFAULT_PATHS[currentPlatform];
    const filename = extractResult.dateString + '_' + extractResult.slug + '.md';
    const filePath = basePath + '/' + filename;

    const saveResult = await chrome.runtime.sendMessage({
      action: 'saveFile',
      filePath,
      content: extractResult.markdown,
    });

    if (!saveResult || !saveResult.success) {
      showStatus('Save failed: ' + (saveResult?.error || 'Unknown error'), 'error');
      return;
    }

    let statusMsg = 'Exported ' + extractResult.messageCount + ' messages to ' + filename;

    // 3. Extract and save artifacts if applicable
    const wantArtifacts = includeArtifactsCheckbox.checked;
    if (wantArtifacts && extractResult.hasArtifacts && currentPlatform === 'claude') {
      exportBtn.textContent = 'Exporting artifacts...';

      const artifactResult = await chrome.tabs.sendMessage(currentTabId, {
        action: 'extractArtifacts',
      });

      if (artifactResult && artifactResult.success && artifactResult.artifacts.length > 0) {
        const artifactSummary = await saveArtifacts(
          artifactResult.artifacts,
          basePath,
          extractResult.slug,
          extractResult.dateString
        );
        statusMsg += '\n' + artifactSummary;
      }
    }

    showStatus(statusMsg, 'success');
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

async function init() {
  await loadSettings();

  currentPlatform = await detectPlatform();

  if (currentPlatform) {
    badgeEl.textContent = PLATFORM_LABELS[currentPlatform];
    badgeEl.className = 'badge ' + currentPlatform;
    badgeEl.classList.remove('hidden');
    exportBtn.disabled = false;
    notSupportedEl.classList.add('hidden');

    // Show artifacts checkbox only for Claude
    if (currentPlatform === 'claude') {
      artifactsOption.classList.remove('hidden');
    }
  } else {
    badgeEl.classList.add('hidden');
    exportBtn.disabled = true;
    notSupportedEl.classList.remove('hidden');
  }
}

exportBtn.addEventListener('click', runExport);
saveSettingsBtn.addEventListener('click', saveSettings);

init();
