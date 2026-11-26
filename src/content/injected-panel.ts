import type { BackgroundResult } from '../core/message-protocol';

/**
 * Renders a floating, draggable translation window and performs the
 * translation through the background service worker.
 *
 * IMPORTANT: this function is serialized by `chrome.scripting.executeScript`
 * with `func`, which copies only this function's body. It must stay fully
 * self-contained and must not call module-level helpers.
 */
export function translationPanelMain(
  text: string,
  anchorX?: number,
  anchorY?: number,
): void {
  const globals = globalThis as unknown as {
    chrome?: {
      runtime?: { sendMessage(message: unknown): Promise<unknown> };
    };
    browser?: {
      runtime?: { sendMessage(message: unknown): Promise<unknown> };
    };
    crypto?: { randomUUID?: () => string };
  };

  // Prefer the Promise-based `browser` namespace (Firefox). Chrome's `chrome`
  // namespace is also Promise-based for sendMessage in MV3.
  const runtime = globals.browser?.runtime ?? globals.chrome?.runtime;
  if (!runtime) return;

  const existing = document.getElementById('let-it-read-panel-root');
  if (existing) existing.remove();

  const host = document.createElement('div');
  host.id = 'let-it-read-panel-root';
  const panelWidth = 380;
  const initialLeft =
    anchorX != null
      ? Math.min(
          window.innerWidth - panelWidth - 8,
          Math.max(8, anchorX),
        )
      : Math.max(8, window.innerWidth - panelWidth - 24);
  const initialTop =
    anchorY != null
      ? Math.min(window.innerHeight - 64, Math.max(8, anchorY))
      : 24;
  host.style.cssText =
    'all: initial; display: block; position: fixed; z-index: 2147483647;' +
    ` width: ${panelWidth}px; max-width: calc(100vw - 16px);` +
    ` left: ${initialLeft}px; top: ${initialTop}px;`;
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = [
    '.window { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background: #1e1e2e; color: #e6e6ef; border: 1px solid #3a3a4a; border-radius: 12px; box-shadow: 0 18px 50px rgba(0,0,0,.45); overflow: hidden; }',
    '.titlebar { display: flex; align-items: center; justify-content: space-between; padding: 10px 12px; background: #2a2a3c; cursor: move; user-select: none; }',
    '.titlebar .title { font-weight: 600; font-size: 14px; pointer-events: none; }',
    '.titlebar button { background: none; border: none; color: #e6e6ef; font-size: 16px; cursor: pointer; padding: 0 2px; }',
    '.body { padding: 12px; }',
    '.status { font-size: 14px; line-height: 1.5; white-space: pre-wrap; word-break: break-word; max-height: 300px; overflow: auto; }',
    '.status.error { color: #f28b82; }',
    '.actions { display: flex; gap: 8px; padding: 0 12px 12px; }',
    '.actions button { flex: 1; padding: 8px 12px; border-radius: 8px; border: 1px solid #44445a; background: #2a2a3c; color: #e6e6ef; font-size: 13px; cursor: pointer; }',
    '.actions button:hover { background: #34344a; }',
  ].join('\n');
  shadow.appendChild(style);

  const windowEl = document.createElement('div');
  windowEl.className = 'window';
  shadow.appendChild(windowEl);

  const titlebar = document.createElement('div');
  titlebar.className = 'titlebar';
  const title = document.createElement('span');
  title.className = 'title';
  title.textContent = 'Let It Read';
  const closeButton = document.createElement('button');
  closeButton.textContent = '\u2715';
  closeButton.setAttribute('aria-label', 'Close');
  titlebar.append(title, closeButton);
  windowEl.appendChild(titlebar);

  const body = document.createElement('div');
  body.className = 'body';
  const status = document.createElement('div');
  status.className = 'status';
  status.textContent = 'Translating\u2026';
  body.appendChild(status);
  windowEl.appendChild(body);

  const actions = document.createElement('div');
  actions.className = 'actions';
  const cancelButton = document.createElement('button');
  cancelButton.textContent = 'Cancel';
  const copyButton = document.createElement('button');
  copyButton.textContent = 'Copy';
  copyButton.style.display = 'none';
  actions.append(cancelButton, copyButton);
  windowEl.appendChild(actions);

  const requestId = globals.crypto?.randomUUID
    ? globals.crypto.randomUUID()
    : `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
  let finished = false;

  const closePanel = () => {
    if (!finished) {
      finished = true;
      void runtime.sendMessage({ type: 'CANCEL_TRANSLATION', requestId });
    }
    host.remove();
  };

  closeButton.addEventListener('click', closePanel);
  cancelButton.addEventListener('click', closePanel);

  const renderResult = (translation: string) => {
    finished = true;
    status.textContent = translation;
    cancelButton.style.display = 'none';
    copyButton.style.display = '';
  };

  const renderFailure = (message: string) => {
    finished = true;
    status.textContent = message;
    status.className = 'status error';
    cancelButton.textContent = 'Close';
  };

  copyButton.addEventListener('click', () => {
    const value = status.textContent ?? '';
    void (async () => {
      try {
        await navigator.clipboard.writeText(value);
        copyButton.textContent = 'Copied!';
        setTimeout(() => {
          copyButton.textContent = 'Copy';
        }, 1_200);
      } catch {
        const textarea = document.createElement('textarea');
        textarea.value = value;
        textarea.style.cssText = 'position: fixed; left: -9999px;';
        shadow.appendChild(textarea);
        textarea.select();
        try {
          document.execCommand('copy');
          copyButton.textContent = 'Copied!';
          setTimeout(() => {
            copyButton.textContent = 'Copy';
          }, 1_200);
        } catch {
          copyButton.textContent = 'Copy failed';
        }
        textarea.remove();
      }
    })();
  });

  // Dragging by the title bar.
  let dragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragOriginLeft = 0;
  let dragOriginTop = 0;

  titlebar.addEventListener('pointerdown', (event) => {
    if (event.target === closeButton) return;
    dragging = true;
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    dragOriginLeft = parseFloat(host.style.left) || 0;
    dragOriginTop = parseFloat(host.style.top) || 0;
    titlebar.setPointerCapture?.(event.pointerId);
  });
  titlebar.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    host.style.left = `${dragOriginLeft + (event.clientX - dragStartX)}px`;
    host.style.top = `${dragOriginTop + (event.clientY - dragStartY)}px`;
  });
  const endDrag = () => {
    dragging = false;
  };
  titlebar.addEventListener('pointerup', endDrag);
  titlebar.addEventListener('pointercancel', endDrag);

  runtime
    .sendMessage({ type: 'TRANSLATE_SELECTION', requestId, text })
    .then((raw) => {
      if (finished) return;
      const result = raw as BackgroundResult;
      if (
        result &&
        result.ok === true &&
        'text' in result &&
        typeof result.text === 'string'
      ) {
        renderResult(result.text);
      } else if (result && result.ok === false) {
        renderFailure(result.message ?? 'Translation failed.');
      } else {
        renderFailure('Translation failed unexpectedly.');
      }
    })
    .catch(() => {
      if (finished) return;
      renderFailure('Translation failed unexpectedly.');
    });

  document.documentElement.appendChild(host);
}

export function readSelectionText(): string {
  return window.getSelection()?.toString() ?? '';
}
