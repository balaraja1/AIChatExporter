#!/opt/homebrew/bin/node

'use strict';

const fs = require('fs');
const path = require('path');

// Chrome native messaging protocol:
// - Messages are framed with a 4-byte (uint32) length prefix (little-endian)
// - Content is JSON encoded as UTF-8

function readMessage() {
  return new Promise((resolve, reject) => {
    // Read 4-byte length prefix
    const headerBuf = Buffer.alloc(4);
    let headerBytesRead = 0;

    function readHeader() {
      const chunk = process.stdin.read(4 - headerBytesRead);
      if (!chunk) {
        process.stdin.once('readable', readHeader);
        return;
      }
      chunk.copy(headerBuf, headerBytesRead);
      headerBytesRead += chunk.length;

      if (headerBytesRead < 4) {
        process.stdin.once('readable', readHeader);
        return;
      }

      const messageLength = headerBuf.readUInt32LE(0);
      if (messageLength === 0) {
        resolve(null);
        return;
      }

      readBody(messageLength);
    }

    function readBody(length) {
      const bodyBuf = Buffer.alloc(length);
      let bodyBytesRead = 0;

      function readChunk() {
        const remaining = length - bodyBytesRead;
        const chunk = process.stdin.read(remaining);
        if (!chunk) {
          process.stdin.once('readable', readChunk);
          return;
        }
        chunk.copy(bodyBuf, bodyBytesRead);
        bodyBytesRead += chunk.length;

        if (bodyBytesRead < length) {
          process.stdin.once('readable', readChunk);
          return;
        }

        try {
          const message = JSON.parse(bodyBuf.toString('utf-8'));
          resolve(message);
        } catch (e) {
          reject(new Error('Failed to parse message JSON: ' + e.message));
        }
      }

      readChunk();
    }

    readHeader();
  });
}

function sendMessage(message) {
  const json = JSON.stringify(message);
  const buf = Buffer.from(json, 'utf-8');
  const header = Buffer.alloc(4);
  header.writeUInt32LE(buf.length, 0);
  process.stdout.write(header);
  process.stdout.write(buf);
}

async function handleMessage(message) {
  if (!message || !message.action) {
    sendMessage({ success: false, error: 'Unknown action' });
    return;
  }

  const { action, filePath } = message;

  if (!filePath || typeof filePath !== 'string') {
    sendMessage({ success: false, error: 'Missing or invalid filePath' });
    return;
  }

  try {
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });

    if (action === 'writeFile') {
      if (message.content === undefined || message.content === null) {
        sendMessage({ success: false, error: 'Missing content' });
        return;
      }
      fs.writeFileSync(filePath, message.content, 'utf-8');
      sendMessage({ success: true, path: filePath });
    } else if (action === 'writeBinaryFile') {
      if (!message.base64) {
        sendMessage({ success: false, error: 'Missing base64 content' });
        return;
      }
      const buffer = Buffer.from(message.base64, 'base64');
      fs.writeFileSync(filePath, buffer);
      sendMessage({ success: true, path: filePath });
    } else {
      sendMessage({ success: false, error: 'Unknown action: ' + action });
    }
  } catch (e) {
    sendMessage({ success: false, error: e.message });
  }
}

async function main() {
  process.stdin.on('end', () => process.exit(0));

  while (true) {
    try {
      const message = await readMessage();
      if (message === null) break;
      await handleMessage(message);
    } catch (e) {
      sendMessage({ success: false, error: e.message });
      break;
    }
  }
}

main().catch((e) => {
  process.stderr.write('Native host error: ' + e.message + '\n');
  process.exit(1);
});
