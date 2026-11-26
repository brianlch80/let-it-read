// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TranslationForm } from '../src/components/TranslationForm';
import type { Messenger } from '../src/messaging/client';
import { DEFAULT_SETTINGS } from '../src/core/types';

function makeMessenger(translationText: string): Messenger {
  const send = vi.fn(async (message: { type: string; requestId?: string }) => {
    if (message.type === 'GET_SETTINGS') {
      return { ok: true as const, settings: DEFAULT_SETTINGS };
    }
    if (message.type === 'TRANSLATE_TEXT') {
      return { ok: true as const, requestId: message.requestId!, text: translationText };
    }
    if (message.type === 'CANCEL_TRANSLATION') {
      return { ok: true as const, requestId: message.requestId! };
    }
    return { ok: false as const, code: 'UNKNOWN', message: 'unexpected' };
  });
  return { send };
}

describe('TranslationForm', () => {
  it('translates entered text and displays the result', async () => {
    const user = userEvent.setup();
    const messenger = makeMessenger('translated text');
    render(<TranslationForm messenger={messenger} />);

    await user.type(screen.getByLabelText('Text to translate'), 'hello');
    await user.click(screen.getByRole('button', { name: 'Translate' }));

    expect(await screen.findByText('translated text')).toBeInTheDocument();
    expect(messenger.send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'TRANSLATE_TEXT', text: 'hello' }),
    );
  });

  it('renders malicious output as inert text', async () => {
    const user = userEvent.setup();
    const payload = '<img src=x onerror=alert(1)><script>alert(1)</script>';
    const messenger = makeMessenger(payload);
    const { container } = render(<TranslationForm messenger={messenger} />);

    await user.type(screen.getByLabelText('Text to translate'), 'hello');
    await user.click(screen.getByRole('button', { name: 'Translate' }));

    expect(await screen.findByText(payload)).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
  });
});
