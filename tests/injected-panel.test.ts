// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { translationPanelMain } from '../src/content/injected-panel';

describe('translationPanelMain', () => {
  it('is self-contained so executeScript serialization does not drop helpers', () => {
    const source = translationPanelMain.toString();
    expect(source).not.toContain('getRuntime');
    expect(source).not.toContain('generateRequestId');
    expect(source).not.toContain('clamp');
  });

  it('renders the translation result as inert text', async () => {
    const payload = '<img src=x onerror=alert(1)>';
    const sendMessage = vi.fn(async () => ({
      ok: true,
      requestId: 'abcd1234efgh5678',
      text: payload,
    }));
    (globalThis as unknown as { chrome: unknown }).chrome = {
      runtime: { sendMessage },
    };

    translationPanelMain('hello');

    const host = document.getElementById('let-it-read-panel-root');
    expect(host).not.toBeNull();
    const shadowRoot = host!.shadowRoot as unknown as HTMLElement;

    await vi.waitFor(() => {
      expect(shadowRoot.textContent).toContain(payload);
    });
    expect(shadowRoot.querySelector('img')).toBeNull();
    expect(shadowRoot.querySelector('.titlebar')).not.toBeNull();
    expect(shadowRoot.querySelector('button[aria-label="Close"]')).not.toBeNull();
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'TRANSLATE_SELECTION', text: 'hello' }),
    );
  });

  it('closes the window when the close button is clicked after a result', async () => {
    const sendMessage = vi.fn(async () => ({
      ok: true,
      requestId: 'abcd1234efgh5678',
      text: 'translated',
    }));
    (globalThis as unknown as { chrome: unknown }).chrome = {
      runtime: { sendMessage },
    };

    translationPanelMain('hello');

    const host = document.getElementById('let-it-read-panel-root');
    expect(host).not.toBeNull();
    const shadowRoot = host!.shadowRoot as unknown as HTMLElement;
    await vi.waitFor(() => {
      expect(shadowRoot.textContent).toContain('translated');
    });

    const closeButton = shadowRoot.querySelector(
      'button[aria-label="Close"]',
    ) as HTMLButtonElement;
    closeButton.click();

    expect(document.getElementById('let-it-read-panel-root')).toBeNull();
  });
});
