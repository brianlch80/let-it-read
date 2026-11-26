import { describe, expect, it, vi } from 'vitest';
import {
  createBackgroundRuntime,
  type BackgroundDeps,
  type ScriptingApi,
  type TabsApi,
} from '../src/background/runtime';
import { createMemorySettingsStore } from '../src/core/settings-storage';
import type { PermissionsApi } from '../src/core/permissions';
import { DEFAULT_SETTINGS } from '../src/core/types';

const RUNTIME_ID = 'extension-id';
const requestId = 'abcd1234efgh5678';

function makePermissions({
  granted = true,
}: {
  granted?: boolean;
} = {}): PermissionsApi {
  const origins = new Set<string>(granted ? ['https://api.openai.com/*'] : []);
  return {
    async contains({ origins: requested = [] }) {
      return requested.every((origin) => origins.has(origin));
    },
    async request({ origins: requested = [] }) {
      requested.forEach((origin) => origins.add(origin));
      return true;
    },
    async remove({ origins: requested = [] }) {
      requested.forEach((origin) => origins.delete(origin));
      return true;
    },
    async getAll() {
      return { origins: [...origins] };
    },
  };
}

function makeDeps(overrides: Partial<BackgroundDeps> = {}): BackgroundDeps {
  const storage = createMemorySettingsStore({
    ...DEFAULT_SETTINGS,
    api: { ...DEFAULT_SETTINGS.api, apiKey: 'sk-test' },
  });
  return {
    storage,
    permissions: makePermissions(),
    scripting: {
      async executeScript<T>(injection: {
        target: { tabId: number };
        func: (...args: never[]) => T | Promise<T>;
        args?: unknown[];
      }): Promise<{ result: T }[]> {
        return [
          { result: await injection.func(...((injection.args ?? []) as never[])) },
        ];
      },
    },
    tabs: {
      async query() {
        return [{ id: 42 }];
      },
      sendMessage: vi.fn(async () => undefined),
    } as unknown as TabsApi,
    contextMenus: {
      create: vi.fn(),
      removeAll: vi.fn(),
    },
    runtimeId: RUNTIME_ID,
    fetchImpl: vi.fn(async () => new Response('{}', { status: 200 })),
    ...overrides,
  };
}

function okTranslationResponse() {
  return new Response(
    JSON.stringify({ choices: [{ message: { content: '你好' }, finish_reason: 'stop' }] }),
    { status: 200 },
  );
}

describe('background runtime message handling', () => {
  it('translates a trusted message and returns the result', async () => {
    const deps = makeDeps({ fetchImpl: vi.fn(async () => okTranslationResponse()) });
    const runtime = createBackgroundRuntime(deps);

    const result = await runtime.handleMessage(
      { type: 'TRANSLATE_TEXT', requestId, text: 'hello' },
      { id: RUNTIME_ID },
    );

    expect(result).toEqual({
      ok: true,
      requestId,
      text: '你好',
      finishReason: 'stop',
    });
  });

  it('rejects unknown message types', async () => {
    const runtime = createBackgroundRuntime(makeDeps());
    const result = await runtime.handleMessage(
      { type: 'UNKNOWN' },
      { id: RUNTIME_ID },
    );
    expect(result).toMatchObject({ ok: false, code: 'INVALID_MESSAGE' });
  });

  it('rejects unauthorized senders', async () => {
    const runtime = createBackgroundRuntime(makeDeps());
    const result = await runtime.handleMessage(
      { type: 'GET_STATUS' },
      { id: 'attacker' },
    );
    expect(result).toMatchObject({ ok: false, code: 'UNAUTHORIZED_SENDER' });
  });

  it('rejects oversized text before contacting the API', async () => {
    const fetchImpl = vi.fn();
    const runtime = createBackgroundRuntime(makeDeps({ fetchImpl }));
    const result = await runtime.handleMessage(
      { type: 'TRANSLATE_TEXT', requestId, text: 'a'.repeat(50_001) },
      { id: RUNTIME_ID },
    );
    expect(result).toMatchObject({ ok: false, code: 'INVALID_MESSAGE' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('returns API_KEY_MISSING when no key is stored', async () => {
    const deps = makeDeps();
    await deps.storage.save({
      ...DEFAULT_SETTINGS,
      api: { ...DEFAULT_SETTINGS.api, apiKey: '' },
    });
    const runtime = createBackgroundRuntime(deps);
    const result = await runtime.handleMessage(
      { type: 'TRANSLATE_TEXT', requestId, text: 'hello' },
      { id: RUNTIME_ID },
    );
    expect(result).toMatchObject({ ok: false, code: 'API_KEY_MISSING' });
  });

  it('returns HOST_PERMISSION_MISSING when permission is not granted', async () => {
    const deps = makeDeps({ permissions: makePermissions({ granted: false }) });
    const runtime = createBackgroundRuntime(deps);
    const result = await runtime.handleMessage(
      { type: 'TRANSLATE_TEXT', requestId, text: 'hello' },
      { id: RUNTIME_ID },
    );
    expect(result).toMatchObject({ ok: false, code: 'HOST_PERMISSION_MISSING' });
  });

  it('rejects HTTP endpoints on SAVE_SETTINGS without opt-in', async () => {
    const runtime = createBackgroundRuntime(makeDeps());
    const result = await runtime.handleMessage(
      {
        type: 'SAVE_SETTINGS',
        settings: {
          ...DEFAULT_SETTINGS,
          api: { ...DEFAULT_SETTINGS.api, baseUrl: 'http://api.example.com/v1' },
        },
      },
      { id: RUNTIME_ID },
    );
    expect(result).toMatchObject({ ok: false, code: 'HTTP_NOT_ALLOWED' });
  });

  it('redacts the API key from GET_SETTINGS responses', async () => {
    const runtime = createBackgroundRuntime(makeDeps());
    const result = await runtime.handleMessage(
      { type: 'GET_SETTINGS' },
      { id: RUNTIME_ID },
    );
    expect(result).toMatchObject({ ok: true });
    if (result.ok && 'settings' in result) {
      expect(result.settings.api.apiKey).toBe('');
    }
  });

  it('preserves the stored key when SAVE_SETTINGS sends an empty key', async () => {
    const deps = makeDeps();
    const runtime = createBackgroundRuntime(deps);
    await runtime.handleMessage(
      {
        type: 'SAVE_SETTINGS',
        settings: {
          ...DEFAULT_SETTINGS,
          api: { ...DEFAULT_SETTINGS.api, apiKey: '' },
        },
      },
      { id: RUNTIME_ID },
    );
    await expect(deps.storage.get()).resolves.toMatchObject({
      api: { apiKey: 'sk-test' },
    });
  });

  it('deletes the API key on DELETE_API_KEY', async () => {
    const deps = makeDeps();
    const runtime = createBackgroundRuntime(deps);
    await runtime.handleMessage({ type: 'DELETE_API_KEY' }, { id: RUNTIME_ID });
    await expect(deps.storage.get()).resolves.toMatchObject({
      api: { apiKey: '' },
    });
  });

  it('clears settings and permissions on CLEAR_SETTINGS', async () => {
    const permissions = makePermissions();
    const deps = makeDeps({ permissions });
    const runtime = createBackgroundRuntime(deps);
    await runtime.handleMessage({ type: 'CLEAR_SETTINGS' }, { id: RUNTIME_ID });
    await expect(deps.storage.get()).resolves.toEqual(DEFAULT_SETTINGS);
    await expect(permissions.getAll?.()).resolves.toEqual({ origins: [] });
  });
});

describe('background runtime user flows', () => {
  it('shows the translation panel for a context-menu selection', async () => {
    const sendMessage = vi.fn(async () => undefined);
    const deps = makeDeps({
      tabs: {
        query: vi.fn(async () => [{ id: 42 }]),
        sendMessage,
      } as unknown as TabsApi,
    });
    const runtime = createBackgroundRuntime(deps);

    await runtime.onContextMenuClicked(
      { menuItemId: 'let-it-read-translate-selection', selectionText: '  hello ' },
      { id: 42 },
    );

    expect(sendMessage).toHaveBeenCalledWith(42, {
      type: 'SHOW_TRANSLATION',
      text: 'hello',
    });
  });

  it('reads the active selection on the keyboard command', async () => {
    const executeScript = vi.fn(
      async (injection: { args?: unknown[] }) =>
        injection.args && injection.args.length > 0
          ? [{ result: undefined }]
          : [{ result: 'hello' }],
    );
    const sendMessage = vi.fn(async () => undefined);
    const tabs = {
      query: vi.fn(async () => [{ id: 42 }]),
      sendMessage,
    } as unknown as TabsApi;
    const deps = makeDeps({
      scripting: { executeScript } as unknown as ScriptingApi,
      tabs,
    });
    const runtime = createBackgroundRuntime(deps);

    await runtime.onCommand('translate-selection');

    expect(tabs.query).toHaveBeenCalled();
    expect(executeScript).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith(42, {
      type: 'SHOW_TRANSLATION',
      text: 'hello',
    });
  });
});
