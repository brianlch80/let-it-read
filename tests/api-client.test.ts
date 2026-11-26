import { describe, expect, it, vi } from 'vitest';
import {
  translateText,
  testConnection,
  buildChatCompletionsUrl,
} from '../src/core/api-client';
import { DEFAULT_SETTINGS } from '../src/core/types';

type FetchMock = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

function settings(overrides: Partial<typeof DEFAULT_SETTINGS.api> = {}) {
  return {
    ...DEFAULT_SETTINGS,
    api: { ...DEFAULT_SETTINGS.api, apiKey: 'sk-test', ...overrides },
  };
}

function okResponse(text: string, status = 200): Response {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content: text }, finish_reason: 'stop' }],
    }),
    { status, headers: { 'content-type': 'application/json' } },
  );
}

function redirectResponse(): Response {
  return {
    type: 'opaqueredirect',
    status: 0,
    ok: false,
    text: async () => '',
  } as unknown as Response;
}

describe('buildChatCompletionsUrl', () => {
  it('appends the chat completions path when missing', () => {
    expect(buildChatCompletionsUrl('https://api.example.com/v1')).toBe(
      'https://api.example.com/v1/chat/completions',
    );
  });

  it('does not duplicate an existing path', () => {
    expect(buildChatCompletionsUrl('https://api.example.com/v1/chat/completions')).toBe(
      'https://api.example.com/v1/chat/completions',
    );
  });
});

describe('translateText', () => {
  it('translates text and parses the response', async () => {
    const fetchImpl = vi.fn<FetchMock>(async () => okResponse('你好'));
    const result = await translateText({
      text: 'hello',
      settings: settings(),
      signal: new AbortController().signal,
      fetchImpl,
    });
    expect(result.text).toBe('你好');

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    const headers = init?.headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer sk-test');
    const body = JSON.parse(init?.body as string);
    expect(body.messages[0].content).toContain('untrusted data');
  });

  it('rejects when no API key is configured', async () => {
    await expect(
      translateText({
        text: 'hello',
        settings: settings({ apiKey: '' }),
        signal: new AbortController().signal,
        fetchImpl: vi.fn<FetchMock>(),
      }),
    ).rejects.toMatchObject({ code: 'INVALID_SETTINGS' });
  });

  it('rejects HTTP endpoints without opt-in', async () => {
    await expect(
      translateText({
        text: 'hello',
        settings: settings({ baseUrl: 'http://api.example.com/v1' }),
        signal: new AbortController().signal,
        fetchImpl: vi.fn<FetchMock>(),
      }),
    ).rejects.toMatchObject({ code: 'INVALID_ENDPOINT' });
  });

  it('accepts HTTP endpoints with opt-in', async () => {
    const fetchImpl = vi.fn<FetchMock>(async () => okResponse('ok'));
    const result = await translateText({
      text: 'hello',
      settings: settings({
        baseUrl: 'http://api.example.com/v1',
        allowInsecureHttp: true,
      }),
      signal: new AbortController().signal,
      fetchImpl,
    });
    expect(result.text).toBe('ok');
    expect(fetchImpl.mock.calls[0][0]).toBe('http://api.example.com/v1/chat/completions');
  });

  it('rejects redirects to prevent credential leakage', async () => {
    await expect(
      translateText({
        text: 'hello',
        settings: settings(),
        signal: new AbortController().signal,
        fetchImpl: vi.fn<FetchMock>(async () => redirectResponse()),
      }),
    ).rejects.toMatchObject({ code: 'REDIRECT_NOT_ALLOWED' });
  });

  it('maps HTTP errors with status codes', async () => {
    const fetchImpl = vi.fn<FetchMock>(
      async () =>
        new Response(JSON.stringify({ error: { message: 'bad key' } }), { status: 401 }),
    );
    await expect(
      translateText({
        text: 'hello',
        settings: settings(),
        signal: new AbortController().signal,
        fetchImpl,
      }),
    ).rejects.toMatchObject({ code: 'HTTP_ERROR', status: 401 });
  });

  it('rejects oversized responses', async () => {
    const fetchImpl = vi.fn<FetchMock>(
      async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: 'x'.repeat(2 * 1024 * 1024) } }],
          }),
          { status: 200 },
        ),
    );
    await expect(
      translateText({
        text: 'hello',
        settings: settings(),
        signal: new AbortController().signal,
        fetchImpl,
      }),
    ).rejects.toMatchObject({ code: 'RESPONSE_TOO_LARGE' });
  });

  it('rejects malformed JSON responses', async () => {
    await expect(
      translateText({
        text: 'hello',
        settings: settings(),
        signal: new AbortController().signal,
        fetchImpl: vi.fn<FetchMock>(async () => new Response('not json', { status: 200 })),
      }),
    ).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('maps cancellation to a CANCELLED error', async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn<FetchMock>(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );
    const promise = translateText({
      text: 'hello',
      settings: settings(),
      signal: controller.signal,
      fetchImpl,
    });
    controller.abort();
    await expect(promise).rejects.toMatchObject({ code: 'CANCELLED' });
  });

  it('rejects invalid custom headers', async () => {
    await expect(
      translateText({
        text: 'hello',
        settings: settings({
          customHeaders: [{ name: 'Authorization', value: 'override' }],
        }),
        signal: new AbortController().signal,
        fetchImpl: vi.fn<FetchMock>(),
      }),
    ).rejects.toMatchObject({ code: 'INVALID_SETTINGS' });
  });
});

describe('testConnection', () => {
  it('reports success on HTTP 200', async () => {
    const result = await testConnection({
      settings: settings(),
      signal: new AbortController().signal,
      fetchImpl: vi.fn<FetchMock>(async () => okResponse('ok')),
    });
    expect(result.ok).toBe(true);
    expect(result.message).toContain('successful');
  });

  it('reports authentication failure on HTTP 401 without exposing the key', async () => {
    const fetchImpl = vi.fn<FetchMock>(
      async () =>
        new Response(JSON.stringify({ error: { message: 'bad key' } }), { status: 401 }),
    );
    const result = await testConnection({
      settings: settings(),
      signal: new AbortController().signal,
      fetchImpl,
    });
    expect(result.ok).toBe(false);
    expect(result.message).toContain('401');
    expect(JSON.stringify(result)).not.toContain('sk-test');
  });

  it('reports an invalid endpoint', async () => {
    const result = await testConnection({
      settings: settings({ baseUrl: 'http://api.example.com/v1' }),
      signal: new AbortController().signal,
      fetchImpl: vi.fn<FetchMock>(),
    });
    expect(result.ok).toBe(false);
    expect(result.message).toContain('HTTP');
  });
});
