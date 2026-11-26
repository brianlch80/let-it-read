// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiSettingsForm } from '../src/components/ApiSettingsForm';
import { DEFAULT_SETTINGS } from '../src/core/types';

function makeMessenger() {
  const send = vi.fn(async (message: { type: string }) => {
    if (message.type === 'SAVE_SETTINGS') {
      return { ok: true as const, message: 'Settings saved.' };
    }
    return { ok: false as const, code: 'UNKNOWN', message: 'unexpected' };
  });
  return { send };
}

describe('ApiSettingsForm', () => {
  it('blocks saving an HTTP endpoint without the opt-in', async () => {
    const user = userEvent.setup();
    const messenger = makeMessenger();
    render(
      <ApiSettingsForm
        settings={DEFAULT_SETTINGS}
        status={null}
        messenger={messenger}
        permissions={null}
      />,
    );

    const baseUrl = screen.getByLabelText('API Base URL');
    await user.clear(baseUrl);
    await user.type(baseUrl, 'http://api.example.com/v1');
    await user.click(screen.getByRole('button', { name: 'Save settings' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('HTTP');
    expect(messenger.send).not.toHaveBeenCalled();
  });

  it('saves an HTTP endpoint once the opt-in is enabled', async () => {
    const user = userEvent.setup();
    const messenger = makeMessenger();
    render(
      <ApiSettingsForm
        settings={DEFAULT_SETTINGS}
        status={null}
        messenger={messenger}
        permissions={null}
      />,
    );

    const baseUrl = screen.getByLabelText('API Base URL');
    await user.clear(baseUrl);
    await user.type(baseUrl, 'http://api.example.com/v1');
    await user.click(screen.getByLabelText(/Allow Insecure HTTP/));
    await user.click(screen.getByRole('button', { name: 'Save settings' }));

    expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
    expect(messenger.send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'SAVE_SETTINGS',
        settings: expect.objectContaining({
          api: expect.objectContaining({
            baseUrl: 'http://api.example.com/v1',
            allowInsecureHttp: true,
          }),
        }),
      }),
    );
  });
});
