#!/bin/bash

# AI Chat Exporter - Native Messaging Host Installer (macOS)
# Run this once after loading the extension to register the native messaging host.
#
# Usage:
#   ./install.sh <extension-id>
#
# The extension ID is shown in chrome://extensions when the extension is loaded unpacked.

set -e

EXTENSION_ID="${1:-}"
HOST_NAME="com.aichatexporter.host"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
HOST_SCRIPT="$SCRIPT_DIR/ai_chat_exporter_host.js"
MANIFEST_SRC="$SCRIPT_DIR/$HOST_NAME.json"
TARGET_DIR="$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
TARGET_FILE="$TARGET_DIR/$HOST_NAME.json"

if [ -z "$EXTENSION_ID" ]; then
  echo "Usage: $0 <extension-id>"
  echo ""
  echo "Find your extension ID at chrome://extensions (enable Developer mode)"
  exit 1
fi

# Make the host script executable
chmod +x "$HOST_SCRIPT"

# Create target directory if needed
mkdir -p "$TARGET_DIR"

# Generate the manifest with correct path and extension ID
cat > "$TARGET_FILE" <<EOF
{
  "name": "$HOST_NAME",
  "description": "AI Chat Exporter native messaging host - writes exported markdown files to disk",
  "path": "$HOST_SCRIPT",
  "type": "stdio",
  "allowed_origins": [
    "chrome-extension://$EXTENSION_ID/"
  ]
}
EOF

echo "Native messaging host installed successfully."
echo ""
echo "  Manifest: $TARGET_FILE"
echo "  Host script: $HOST_SCRIPT"
echo "  Extension ID: $EXTENSION_ID"
echo ""
echo "You may need to restart Chrome for the native host to be recognized."
