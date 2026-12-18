import type { ContentScriptResponse } from '../types';
import { blobToDataUrl, copyImageBlobToClipboard } from './images';

async function waitForTabComplete(tabId: number, timeoutMs = 15_000): Promise<void> {
  const existing = await chrome.tabs.get(tabId);
  if (existing.status === 'complete') {
    return;
  }

  await new Promise<void>((resolve) => {
    const timer = window.setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve();
    }, timeoutMs);

    const onUpdated = (updatedTabId: number, info: chrome.tabs.TabChangeInfo) => {
      if (updatedTabId === tabId && info.status === 'complete') {
        window.clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(onUpdated);
        resolve();
      }
    };

    chrome.tabs.onUpdated.addListener(onUpdated);
  });
}

async function ensureContentScriptReady(tabId: number): Promise<void> {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'PING' });
  } catch {
    // Inject content script on demand if tab was already open before extension loaded
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content/linkedin.js'],
    });
  }
}

export async function preparePostInLinkedIn(params: {
  text: string;
  imageBlob?: Blob | null;
  imageName?: string | null;
  imageMimeType?: string | null;
}): Promise<ContentScriptResponse> {
  // Pre-copy image to clipboard while the Assistant still has user-gesture focus,
  // so if LinkedIn rejects untrusted synthetic file uploads, the user only needs Ctrl+V.
  let preCopiedImage = false;
  if (params.imageBlob) {
    try {
      await copyImageBlobToClipboard(params.imageBlob);
      preCopiedImage = true;
    } catch {
      preCopiedImage = false;
    }
  }

  const response = (await chrome.runtime.sendMessage({
    type: 'OPEN_LINKEDIN_TAB',
    focus: true,
  })) as { ok: boolean; tabId?: number; error?: string };

  if (!response?.ok || response.tabId === undefined) {
    return {
      ok: false,
      stage: 'fallback_needed',
      message: response?.error ?? 'Could not open LinkedIn tab.',
    };
  }

  const tabId = response.tabId;
  await waitForTabComplete(tabId);

  let imageDataUrl: string | null = null;
  if (params.imageBlob) {
    imageDataUrl = await blobToDataUrl(params.imageBlob);
  }

  try {
    await ensureContentScriptReady(tabId);
    const result = (await chrome.tabs.sendMessage(tabId, {
      type: 'PREPARE_LINKEDIN_COMPOSER',
      payload: {
        text: params.text,
        imageDataUrl,
        imageName: params.imageName ?? 'linkedin-post-image.png',
        imageMimeType: params.imageMimeType ?? params.imageBlob?.type ?? 'image/png',
      },
    })) as ContentScriptResponse;

    if (result.ok && params.imageBlob && !result.imageAttached && preCopiedImage) {
      return {
        ...result,
        message:
          'Composer prepared! Caption is filled in and your image is already copied to clipboard — just press Ctrl+V in the editor, then click Post.',
      };
    }

    return result;
  } catch (err) {
    return {
      ok: false,
      stage: 'fallback_needed',
      message:
        err instanceof Error
          ? `LinkedIn tab opened, but auto-fill could not attach (${err.message}). Use Copy Text / Copy Image and press Ctrl+V.`
          : 'LinkedIn tab opened. Use Copy Text / Copy Image and press Ctrl+V.',
    };
  }
}
