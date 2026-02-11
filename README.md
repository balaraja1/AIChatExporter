# AI Chat Exporter

A Chrome extension that exports full chat transcripts from **ChatGPT**, **Claude.ai**, and **Gemini** as Markdown files with one click.

Uses a native messaging host to save files to any location on your filesystem — not limited to `~/Downloads`.

## Features

- One-click export from the extension popup
- Supports ChatGPT, Claude.ai, and Google Gemini
- Converts HTML to clean Markdown (code blocks, formatting, tables preserved)
- **Claude artifact export** — text artifacts are saved as Markdown, file artifacts (DOCX, PDF, etc.) are downloaded in their original format
- Configurable save paths per platform
- Metadata header with platform, timestamp, and message count
- Automatic filename generation: `YYYY-MM-DD_slugified-title.md`

## Output

### Chat transcript

```markdown
# Chat Title

**Platform**: ChatGPT
**Exported**: 2026-02-10 14:30:05
**Messages**: 12

---

## User

What is React?

---

## Assistant

React is a JavaScript library for building user interfaces...

---

*Exported by AI Chat Exporter*
```

### Artifacts (Claude only)

When "Include artifacts" is checked, artifacts are saved alongside the chat transcript:

```
claude-exports/
├── 2026-02-10_my-conversation.md                      # Chat transcript
└── 2026-02-10_my-conversation_artifacts/
    ├── Research-Summary.md                             # Text artifact → Markdown
    └── Project_Proposal.docx                           # File artifact → original format
```

Text artifacts (documents, analyses) are converted to Markdown. File artifacts (DOCX, PDF, CSV, etc.) are downloaded via Claude's API in their original format. File downloads require an active conversation sandbox — older conversations may return errors.

## Prerequisites

- Google Chrome
- Node.js (for the native messaging host)

## Installation

### 1. Load the extension

1. Open `chrome://extensions`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked** and select this project directory
4. Note the **Extension ID** shown on the card

### 2. Install the native messaging host

```bash
cd native-host
./install.sh <your-extension-id>
```

This registers a small Node.js script that Chrome can communicate with to write files to disk. On macOS it installs the host manifest to `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/`.

### 3. Restart Chrome

Close and reopen Chrome so it picks up the native messaging host registration.

## Usage

1. Open a conversation on ChatGPT, Claude.ai, or Gemini
2. Click the AI Chat Exporter icon in the toolbar
3. Click **Export as Markdown**
4. The file is saved to the configured path

Default save paths:

| Platform | Default path |
|----------|-------------|
| ChatGPT  | `~/Documents/chatgpt-exports/` |
| Claude   | `~/Documents/claude-exports/` |
| Gemini   | `~/Documents/gemini-exports/` |

Paths are configurable in the **Settings** section of the popup.

## Architecture

```
popup.js  →  content script (extracts DOM, converts to Markdown)
          →  background.js  →  native messaging host (writes file to disk)
```

The extension injects platform-specific content scripts that know how to extract messages from each site's DOM. [Turndown](https://github.com/mixmark-io/turndown) handles HTML-to-Markdown conversion. The native messaging host is a Node.js script that receives content via Chrome's [native messaging protocol](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) and writes it to an absolute file path — either as UTF-8 text (chat transcripts, text artifacts) or raw binary (file artifacts).

## Project Structure

```
AIChatExporter/
├── manifest.json                     # Chrome extension manifest (V3)
├── background.js                     # Service worker — routes messages to native host
├── popup/
│   ├── popup.html
│   ├── popup.js                      # Export orchestration and settings UI
│   └── popup.css
├── content-scripts/
│   ├── extractor-common.js           # Shared: Turndown config, helpers, markdown assembly
│   ├── chatgpt.js                    # ChatGPT DOM extractor
│   ├── claude.js                     # Claude.ai DOM extractor + artifact extraction
│   └── gemini.js                     # Gemini DOM extractor
├── lib/
│   └── turndown.js                   # Turndown library (HTML → Markdown)
├── native-host/
│   ├── ai_chat_exporter_host.js      # Node.js native messaging host (text + binary writes)
│   ├── com.aichatexporter.host.json  # Host manifest template
│   └── install.sh                    # Registers the native host with Chrome
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

## Troubleshooting

| Error | Fix |
|-------|-----|
| "Content script not loaded" | Refresh the chat page |
| "Native host has exited" | Re-run `install.sh`, restart Chrome. Verify `node` is at the path in the host script shebang |
| "Run install.sh first" | The native messaging host isn't registered — run `./native-host/install.sh <extension-id>` |
| "No messages found" | Make sure you have an actual conversation open, not the new-chat page |
| "Wait for response to finish" | Claude is still streaming — wait for it to complete |
| Artifact download returns 503 | The conversation sandbox has expired. This is a Claude server-side limitation for older conversations |

## Platform Compatibility

Currently macOS only. The native messaging host manifest path in `install.sh` targets:

```
~/Library/Application Support/Google/Chrome/NativeMessagingHosts/
```

For Linux, the path is `~/.config/google-chrome/NativeMessagingHosts/`. Modify `install.sh` accordingly.

## License

MIT
