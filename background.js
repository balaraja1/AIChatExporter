'use strict';

const NATIVE_HOST_NAME = 'com.aichatexporter.host';

/**
 * Send a message to the native messaging host and return the response.
 */
function sendToNativeHost(message) {
  return new Promise((resolve, reject) => {
    let port;
    try {
      port = chrome.runtime.connectNative(NATIVE_HOST_NAME);
    } catch (e) {
      reject(new Error('Cannot connect to native host. Run install.sh first.'));
      return;
    }

    let responded = false;

    port.onMessage.addListener((response) => {
      responded = true;
      port.disconnect();
      resolve(response);
    });

    port.onDisconnect.addListener(() => {
      if (!responded) {
        const err = chrome.runtime.lastError;
        reject(new Error(
          err ? err.message : 'Native host disconnected unexpectedly. Is install.sh run?'
        ));
      }
    });

    port.postMessage(message);
  });
}

/**
 * Handle messages from popup.
 */
chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
  if (request.action === 'saveFile') {
    sendToNativeHost({
      action: 'writeFile',
      filePath: request.filePath,
      content: request.content,
    })
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ success: false, error: err.message }));

    return true;
  }

  if (request.action === 'saveBinaryFile') {
    sendToNativeHost({
      action: 'writeBinaryFile',
      filePath: request.filePath,
      base64: request.base64,
    })
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ success: false, error: err.message }));

    return true;
  }

  if (request.action === 'ping') {
    sendResponse({ success: true });
    return true;
  }

  return false;
});
