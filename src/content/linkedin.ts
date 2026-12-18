import type { ContentScriptResponse } from '../types';

interface PreparePayload {
  text: string;
  imageDataUrl?: string | null;
  imageName?: string | null;
  imageMimeType?: string | null;
}

type SearchRoot = Document | ShadowRoot;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/**
 * Collects the main document plus all nested ShadowRoots and same-origin iframe documents.
 * LinkedIn's newer /sharing/compose modal often mounts inside a Shadow DOM (#interop-outlet)
 * or a same-origin iframe where plain document.querySelectorAll() cannot reach.
 */
function collectSearchRoots(startRoot: SearchRoot = document): SearchRoot[] {
  const roots: SearchRoot[] = [startRoot];
  const queue: SearchRoot[] = [startRoot];

  while (queue.length > 0) {
    const current = queue.shift()!;
    const elements = current.querySelectorAll('*');
    for (const el of elements) {
      if (el.shadowRoot && !roots.includes(el.shadowRoot)) {
        roots.push(el.shadowRoot);
        queue.push(el.shadowRoot);
      }
      if (el.tagName === 'IFRAME') {
        try {
          const iframeDoc = (el as HTMLIFrameElement).contentDocument;
          if (iframeDoc && !roots.includes(iframeDoc)) {
            roots.push(iframeDoc);
            queue.push(iframeDoc);
          }
        } catch {
          // Cross-origin iframe — safely skip
        }
      }
    }
  }

  return roots;
}

function isElementVisible(el: HTMLElement): boolean {
  const win = el.ownerDocument.defaultView ?? window;
  const style = win.getComputedStyle(el);
  if (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    Number.parseFloat(style.opacity || '1') === 0
  ) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width >= 60 && rect.height >= 16;
}

function getElementDescriptor(el: HTMLElement): string {
  const attrs = [
    el.getAttribute('aria-label'),
    el.getAttribute('aria-placeholder'),
    el.getAttribute('data-placeholder'),
    el.getAttribute('placeholder'),
    el.getAttribute('data-testid'),
    el.className && typeof el.className === 'string' ? el.className : '',
  ]
    .filter(Boolean)
    .join(' ');

  const parentText = (el.parentElement?.textContent ?? '').slice(0, 120);
  return `${attrs} ${parentText}`.toLowerCase();
}

function isExcludedTextbox(el: HTMLElement, descriptor: string): boolean {
  // Exclude LinkedIn messaging drawer, comment boxes, and global search inputs
  if (
    el.closest(
      '.msg-overlay-list-bubble, .msg-overlay-conversation-bubble, .msg-form, [class*="msg-form"], .comments-comment-box, .comments-comment-texteditor, header[role="banner"], nav',
    )
  ) {
    return true;
  }

  const excludedHints = [
    'write a message',
    'add a comment',
    'add a reply',
    'search',
    'messaging',
  ];
  return excludedHints.some((hint) => descriptor.includes(hint));
}

function scoreComposerCandidate(el: HTMLElement): number {
  const descriptor = getElementDescriptor(el);
  if (isExcludedTextbox(el, descriptor)) {
    return -1;
  }

  let score = 0;

  // Strongest signals: LinkedIn's exact post composer placeholders & labels
  const composerHints = [
    'share your thoughts',
    'what do you want to talk about',
    'text editor for creating content',
    'create a post',
    'start a post',
    'share-creation',
    'share-box',
  ];
  if (composerHints.some((hint) => descriptor.includes(hint))) {
    score += 100;
  }

  // Modal / dialog container signals (works for both classic and new /sharing/compose)
  const modalAncestor = el.closest(
    '[role="dialog"], dialog, [aria-modal="true"], .artdeco-modal, .share-creation-state, [class*="share-box"], [class*="compose"]',
  );
  if (modalAncestor) {
    score += 60;
    const modalText = (modalAncestor.textContent ?? '').toLowerCase();
    if (
      modalText.includes('post to anyone') ||
      modalText.includes('improve your post') ||
      modalText.includes('add collaborators') ||
      modalText.includes('share your thoughts')
    ) {
      score += 80;
    }
  }

  // Check if the owning root itself looks like the /sharing/compose modal (e.g., Shadow DOM or iframe)
  const rootNode = el.getRootNode();
  if (rootNode instanceof ShadowRoot || rootNode instanceof Document) {
    const rootText = (
      rootNode instanceof Document ? rootNode.body?.textContent : rootNode.textContent
    )?.toLowerCase() ?? '';
    if (
      rootText.includes('post to anyone') ||
      rootText.includes('improve your post') ||
      rootText.includes('share your thoughts')
    ) {
      score += 50;
    }
  }

  // Rich-text editor markers (Quill, Lexical, ProseMirror, TipTap)
  if (
    el.classList.contains('ql-editor') ||
    el.classList.contains('ProseMirror') ||
    el.getAttribute('data-lexical-editor') === 'true' ||
    el.getAttribute('role') === 'textbox'
  ) {
    score += 30;
  }

  // Size heuristic: post composer is noticeably wide/tall
  const rect = el.getBoundingClientRect();
  if (rect.width >= 300 && rect.height >= 60) {
    score += 20;
  }

  // Bonus if URL is already /sharing/compose
  if (window.location.pathname.includes('/sharing/compose')) {
    score += 25;
  }

  return score;
}

function findComposerTextbox(): HTMLElement | null {
  const roots = collectSearchRoots(document);
  const seen = new Set<HTMLElement>();
  let bestEl: HTMLElement | null = null;
  let bestScore = 19; // Minimum threshold so we don't pick unrelated inputs

  const selector = [
    '[contenteditable="true"]',
    '[contenteditable="plaintext-only"]',
    '[role="textbox"]',
    'textarea',
  ].join(', ');

  for (const root of roots) {
    const elements = root.querySelectorAll<HTMLElement>(selector);
    for (const el of elements) {
      if (seen.has(el)) continue;
      seen.add(el);

      if (el.tagName === 'INPUT') continue;
      if (!isElementVisible(el)) continue;

      const score = scoreComposerCandidate(el);
      if (score > bestScore) {
        bestScore = score;
        bestEl = el;
      }
    }
  }

  return bestEl;
}

function findStartPostTrigger(): HTMLElement | null {
  const roots = collectSearchRoots(document);

  for (const root of roots) {
    const direct = root.querySelector<HTMLElement>(
      'button.share-box-feed-entry__trigger, [data-control-name="share.sharebox_focus"]',
    );
    if (direct && isElementVisible(direct)) return direct;

    const buttons = root.querySelectorAll<HTMLElement>('button, [role="button"], a');
    for (const btn of buttons) {
      const label = (btn.getAttribute('aria-label') || btn.textContent || '')
        .trim()
        .toLowerCase();
      if (label === 'start a post' || label.startsWith('start a post')) {
        if (isElementVisible(btn)) return btn;
      }
    }
  }

  return null;
}

async function waitForComposerTextbox(timeoutMs = 8_000): Promise<HTMLElement | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const box = findComposerTextbox();
    if (box) return box;
    await sleep(180);
  }
  return null;
}

function getPlainEditorText(editor: HTMLElement): string {
  if (editor instanceof HTMLTextAreaElement) {
    return editor.value.trim();
  }
  const text = (editor.innerText || editor.textContent || '').trim();
  // Ignore LinkedIn placeholder text if it renders inside a child span
  if (
    text.toLowerCase() === 'share your thoughts ...' ||
    text.toLowerCase() === 'share your thoughts...' ||
    text.toLowerCase() === 'what do you want to talk about?'
  ) {
    return '';
  }
  return text;
}

async function insertTextIntoComposer(editor: HTMLElement, text: string): Promise<boolean> {
  const doc = editor.ownerDocument;
  const win = doc.defaultView ?? window;

  editor.focus();
  editor.click();
  await sleep(50);

  // Case 1: Native <textarea>
  if (editor.tagName === 'TEXTAREA') {
    const textarea = editor as HTMLTextAreaElement;
    const setter = Object.getOwnPropertyDescriptor(
      win.HTMLTextAreaElement.prototype,
      'value',
    )?.set;
    if (setter) {
      setter.call(textarea, text);
    } else {
      textarea.value = text;
    }
    textarea.dispatchEvent(new InputEvent('input', { bubbles: true, data: text }));
    textarea.dispatchEvent(new Event('change', { bubbles: true }));
    return textarea.value.trim().length > 0;
  }

  // Case 2: Rich-text contenteditable (Quill, ProseMirror, TipTap, Lexical)
  const selectAll = () => {
    const selection = win.getSelection();
    const range = doc.createRange();
    range.selectNodeContents(editor);
    selection?.removeAllRanges();
    selection?.addRange(range);
  };

  // Strategy A: Synthetic paste event (cleanest across Lexical, ProseMirror, TipTap, Quill)
  try {
    selectAll();
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    const pasteEvent = new ClipboardEvent('paste', {
      bubbles: true,
      cancelable: true,
      clipboardData: dt,
    });
    editor.dispatchEvent(pasteEvent);
    await sleep(100);
    if (getPlainEditorText(editor).length > 0) {
      return true;
    }
  } catch {
    // Fall through to execCommand
  }

  // Strategy B: execCommand('insertText') on the editor's own document
  try {
    editor.focus();
    selectAll();
    doc.execCommand('insertText', false, text);
    await sleep(80);
    if (getPlainEditorText(editor).length > 0) {
      return true;
    }
  } catch {
    // Fall through to paragraph DOM insertion
  }

  // Strategy C: Direct paragraph DOM + beforeinput/input events
  editor.innerHTML = '';
  const paragraphs = text.split(/\r?\n/);
  for (const line of paragraphs) {
    const p = doc.createElement('p');
    if (line.length === 0) {
      p.appendChild(doc.createElement('br'));
    } else {
      p.textContent = line;
    }
    editor.appendChild(p);
  }
  editor.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      cancelable: true,
      inputType: 'insertText',
      data: text,
    }),
  );

  return getPlainEditorText(editor).length > 0;
}

async function dataUrlToFile(
  dataUrl: string,
  fileName: string,
  mimeType: string,
): Promise<File> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], fileName, { type: mimeType || blob.type || 'image/png' });
}

function findModalContainer(editor: HTMLElement): ParentNode {
  const modal = editor.closest<HTMLElement>(
    '[role="dialog"], dialog, [aria-modal="true"], .artdeco-modal, .share-creation-state, [class*="share-box"], [class*="compose"]',
  );
  if (modal) return modal;
  const root = editor.getRootNode();
  if (root instanceof ShadowRoot) return root;
  return editor.ownerDocument.body;
}

function countPreviewImages(scope: ParentNode): { total: number; blobOrData: number } {
  const imgs = Array.from(scope.querySelectorAll<HTMLImageElement>('img'));
  let blobOrData = 0;
  for (const img of imgs) {
    const src = img.getAttribute('src') || '';
    if (src.startsWith('blob:') || src.startsWith('data:image/')) {
      blobOrData++;
    }
  }
  return { total: imgs.length, blobOrData };
}

async function waitForImagePreview(
  scope: ParentNode,
  before: { total: number; blobOrData: number },
  timeoutMs = 1_100,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const now = countPreviewImages(scope);
    if (now.blobOrData > before.blobOrData || now.total > before.total) {
      return true;
    }
    await sleep(140);
  }
  return false;
}

async function tryAttachImage(
  editor: HTMLElement,
  payload: PreparePayload,
): Promise<boolean> {
  if (!payload.imageDataUrl) return false;

  const file = await dataUrlToFile(
    payload.imageDataUrl,
    payload.imageName ?? 'linkedin-post-image.png',
    payload.imageMimeType ?? 'image/png',
  );

  const modalScope = findModalContainer(editor);
  const beforeImgs = countPreviewImages(modalScope);

  // Strategy 1: Search for an <input type="file"> inside the editor's root/modal first, then all roots
  const editorRoot = editor.getRootNode();
  const orderedRoots: SearchRoot[] = [];
  if (editorRoot instanceof Document || editorRoot instanceof ShadowRoot) {
    orderedRoots.push(editorRoot);
  }
  for (const r of collectSearchRoots(document)) {
    if (!orderedRoots.includes(r)) {
      orderedRoots.push(r);
    }
  }

  for (const root of orderedRoots) {
    const fileInputs = Array.from(root.querySelectorAll<HTMLInputElement>('input[type="file"]'));
    const imageInput =
      fileInputs.find((inp) => (inp.accept || '').toLowerCase().includes('image')) ??
      fileInputs[0];

    if (imageInput) {
      try {
        const dt = new DataTransfer();
        dt.items.add(file);
        imageInput.files = dt.files;
        imageInput.dispatchEvent(new Event('input', { bubbles: true }));
        imageInput.dispatchEvent(new Event('change', { bubbles: true }));
        if (await waitForImagePreview(modalScope, beforeImgs, 1_200)) {
          return true;
        }
      } catch {
        // Continue to next strategy
      }
    }
  }

  // Strategy 2: Synthetic drag-and-drop onto the composer / modal (supported by LinkedIn's dropzone)
  const dropTargets: HTMLElement[] = [editor];
  if (modalScope instanceof HTMLElement && modalScope !== editor) {
    dropTargets.push(modalScope);
  }

  for (const target of dropTargets) {
    try {
      const dt = new DataTransfer();
      dt.items.add(file);
      for (const type of ['dragenter', 'dragover', 'drop'] as const) {
        const dragEvent = new DragEvent(type, {
          bubbles: true,
          cancelable: true,
          dataTransfer: dt,
        });
        target.dispatchEvent(dragEvent);
      }
      if (await waitForImagePreview(modalScope, beforeImgs, 900)) {
        return true;
      }
    } catch {
      // Continue to next strategy
    }
  }

  // Strategy 3: Synthetic paste of the image file onto the focused editor
  try {
    editor.focus();
    const dt = new DataTransfer();
    dt.items.add(file);
    const pasteEvent = new ClipboardEvent('paste', {
      bubbles: true,
      cancelable: true,
      clipboardData: dt,
    });
    editor.dispatchEvent(pasteEvent);
    if (await waitForImagePreview(modalScope, beforeImgs, 900)) {
      return true;
    }
  } catch {
    // Fall through
  }

  // Leave focus in editor so a single Ctrl+V attaches the pre-copied image immediately
  editor.focus();
  return false;
}

async function handlePrepareComposer(
  payload: PreparePayload,
): Promise<ContentScriptResponse> {
  let textbox = findComposerTextbox();

  if (!textbox) {
    const trigger = findStartPostTrigger();
    if (!trigger) {
      return {
        ok: false,
        stage: 'fallback_needed',
        message:
          'Opened LinkedIn, but could not locate "Start a post" (make sure you are logged in on the Feed). Use Copy Text / Copy Image and press Ctrl+V.',
      };
    }

    trigger.click();
    textbox = await waitForComposerTextbox(8_000);
  }

  if (!textbox) {
    return {
      ok: false,
      stage: 'opened_only',
      message:
        'Clicked "Start a post" on LinkedIn, but could not locate the editor inside the modal. Use Copy Text and press Ctrl+V into the open modal.',
    };
  }

  const inserted = await insertTextIntoComposer(textbox, payload.text);
  if (!inserted) {
    return {
      ok: false,
      stage: 'opened_only',
      message:
        'Found the LinkedIn modal, but LinkedIn blocked programmatic typing. Click Copy Text and press Ctrl+V into the editor.',
    };
  }

  let imageAttached = false;
  if (payload.imageDataUrl) {
    await sleep(250);
    imageAttached = await tryAttachImage(textbox, payload);
  }

  const imageNote = payload.imageDataUrl
    ? imageAttached
      ? ' Caption and image are ready — review and click Post on LinkedIn.'
      : ' Caption is filled in! Click "Copy Image" in LinkedIn Agent and press Ctrl+V (or use the photo icon), then click Post.'
    : ' Caption is filled in LinkedIn composer — review and click Post when ready.';

  return {
    ok: true,
    stage: 'filled',
    imageAttached,
    message: `Composer prepared.${imageNote}`,
  };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'PING') {
    sendResponse({ ok: true });
    return false;
  }

  if (message?.type === 'PREPARE_LINKEDIN_COMPOSER') {
    (async () => {
      const result = await handlePrepareComposer(message.payload as PreparePayload);
      sendResponse(result);
    })();
    return true;
  }

  return false;
});
