import { defineContentScript } from 'wxt/utils/define-content-script';
import { browser } from 'wxt/browser';
import { translationPanelMain } from '../src/content/injected-panel';

export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  runAt: 'document_idle',
  main() {
    let buttonHost: HTMLElement | null = null;
    let currentText = '';
    let currentRect: DOMRect | null = null;

    function hideButton() {
      buttonHost?.remove();
      buttonHost = null;
      currentText = '';
      currentRect = null;
    }

    function showButton(rect: DOMRect) {
      currentRect = rect;
      if (!buttonHost) {
        buttonHost = document.createElement('div');
        buttonHost.id = 'let-it-read-button-root';
        buttonHost.style.cssText =
          'all: initial; display: block; position: fixed; z-index: 2147483646;';
        const shadow = buttonHost.attachShadow({ mode: 'open' });

        const style = document.createElement('style');
        style.textContent = [
          'button { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; display: inline-flex; align-items: center; gap: 4px; padding: 7px 12px; border: 1px solid #3a3a4a; border-radius: 999px; background: #1e1e2e; color: #e6e6ef; font-size: 13px; cursor: pointer; box-shadow: 0 8px 24px rgba(0,0,0,.35); }',
          'button:hover { background: #2a2a3c; }',
        ].join('\n');
        shadow.appendChild(style);

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Translate';
        button.setAttribute('aria-label', 'Translate selected text');

        button.addEventListener('mousedown', (event) => {
          event.preventDefault();
          event.stopPropagation();
        });
        button.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          const text = currentText;
          const anchorX = currentRect?.left ?? 8;
          const anchorY = (currentRect?.bottom ?? 8) + 8;
          hideButton();
          if (text) {
            translationPanelMain(text, anchorX, anchorY);
          }
        });

        shadow.appendChild(button);
        document.documentElement.appendChild(buttonHost);
      }

      const left = Math.max(8, Math.min(rect.left, window.innerWidth - 120));
      const top = Math.max(
        8,
        Math.min(rect.bottom + 8, window.innerHeight - 48),
      );
      buttonHost.style.left = `${left}px`;
      buttonHost.style.top = `${top}px`;
    }

    function handleSelectionChange() {
      window.requestAnimationFrame(() => {
        const selection = window.getSelection();
        const text = selection?.toString().trim() ?? '';
        if (!text || !selection || selection.rangeCount === 0) {
          hideButton();
          return;
        }

        const rect = selection.getRangeAt(0).getBoundingClientRect();
        if (!rect || (rect.width === 0 && rect.height === 0)) {
          hideButton();
          return;
        }

        currentText = text;
        showButton(rect);
      });
    }

    document.addEventListener('mouseup', handleSelectionChange);
    document.addEventListener('keyup', handleSelectionChange);
    document.addEventListener('selectionchange', handleSelectionChange);
    window.addEventListener('scroll', hideButton, true);

    browser.runtime.onMessage.addListener((message: unknown) => {
      if (
        message &&
        typeof message === 'object' &&
        (message as { type?: unknown }).type === 'SHOW_TRANSLATION' &&
        typeof (message as { text?: unknown }).text === 'string'
      ) {
        translationPanelMain((message as { text: string }).text);
      }
    });
  },
});
