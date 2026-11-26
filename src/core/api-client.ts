import { validateEndpoint } from './endpoint-validation';
import { validateCustomHeaders } from './custom-headers';
import { buildTranslationMessages } from './prompt';
import {
  parseChatCompletion,
  extractProviderErrorMessage,
  ResponseParseError,
} from './response-parsing';
import { LIMITS } from './limits';
import type { AppSettings } from './types';

export type TranslationErrorCode =
  | 'CANCELLED'
  | 'TIMEOUT'
  | 'NETWORK'
  | 'INVALID_ENDPOINT'
  | 'INVALID_SETTINGS'
  | 'INPUT_TOO_LARGE'
  | 'HTTP_ERROR'
  | 'INVALID_RESPONSE'
  | 'RESPONSE_TOO_LARGE'
  | 'REDIRECT_NOT_ALLOWED';

export class TranslationError extends Error {
  readonly code: TranslationErrorCode;
  readonly status?: number;

  constructor(code: TranslationErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'TranslationError';
    this.code = code;
    this.status = status;
  }
}

export interface TranslationResult {
  text: string;
  finishReason?: string;
}

export interface TranslateParams {
  text: string;
  settings: AppSettings;
  signal: AbortSignal;
  fetchImpl?: typeof fetch;
}

export interface ConnectionTestParams {
  settings: AppSettings;
  signal: AbortSignal;
  fetchImpl?: typeof fetch;
}

export interface ConnectionTestResult {
  ok: boolean;
  status?: number;
  message: string;
}

interface RequestOptions {
  method: string;
  headers: Headers;
  body: string;
  signal: AbortSignal;
  fetchImpl?: typeof fetch;
}

export function buildChatCompletionsUrl(baseUrl: string): string {
  const normalized = baseUrl.trim().replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(normalized)) return normalized;
  return `${normalized}/chat/completions`;
}

export async function translateText(params: TranslateParams): Promise<TranslationResult> {
  const { text, settings } = params;

  if (text.length === 0) {
    throw new TranslationError('INVALID_SETTINGS', 'There is no text to translate.');
  }
  if (text.length > LIMITS.MAX_TEXT_LENGTH) {
    throw new TranslationError(
      'INPUT_TOO_LARGE',
      `Selected text exceeds the ${LIMITS.MAX_TEXT_LENGTH.toLocaleString()} character limit.`,
    );
  }
  if (!settings.api.apiKey) {
    throw new TranslationError('INVALID_SETTINGS', 'An API key has not been configured.');
  }

  const endpoint = validateEndpoint(settings.api.baseUrl, {
    allowHttp: settings.api.allowInsecureHttp,
    allowPrivateNetwork: settings.api.allowPrivateNetwork,
  });
  if (!endpoint.valid || !endpoint.normalizedUrl) {
    throw new TranslationError('INVALID_ENDPOINT', endpoint.errorMessage ?? 'Invalid API endpoint.');
  }

  const headerResult = validateCustomHeaders(settings.api.customHeaders);
  if (!headerResult.valid) {
    throw new TranslationError(
      'INVALID_SETTINGS',
      headerResult.errorMessage ?? 'Invalid custom headers.',
    );
  }

  const url = buildChatCompletionsUrl(endpoint.normalizedUrl);
  const messages = buildTranslationMessages({
    text,
    sourceLanguage: settings.translation.sourceLanguage,
    targetLanguage: settings.translation.targetLanguage,
    profile: settings.translation.profile,
    customInstruction: settings.translation.customInstruction,
  });

  const headers = buildHeaders(settings);
  const body: Record<string, unknown> = {
    model: settings.api.model,
    messages: [
      { role: 'system', content: messages.system },
      { role: 'user', content: messages.user },
    ],
    temperature: clampTemperature(settings.api.temperature),
    stream: false,
  };
  if (settings.api.maxTokens && settings.api.maxTokens > 0) {
    body.max_tokens = settings.api.maxTokens;
  }

  const response = await requestWithTimeout(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: params.signal,
    fetchImpl: params.fetchImpl,
  });

  return readTranslationResponse(response);
}

export async function testConnection(
  params: ConnectionTestParams,
): Promise<ConnectionTestResult> {
  const { settings } = params;

  if (!settings.api.apiKey) {
    return { ok: false, message: 'An API key has not been configured.' };
  }
  const endpoint = validateEndpoint(settings.api.baseUrl, {
    allowHttp: settings.api.allowInsecureHttp,
    allowPrivateNetwork: settings.api.allowPrivateNetwork,
  });
  if (!endpoint.valid || !endpoint.normalizedUrl) {
    return { ok: false, message: endpoint.errorMessage ?? 'Invalid API endpoint.' };
  }

  const url = buildChatCompletionsUrl(endpoint.normalizedUrl);
  const headers = buildHeaders(settings);
  const body = JSON.stringify({
    model: settings.api.model,
    messages: [{ role: 'user', content: 'Reply with "ok".' }],
    max_tokens: 1,
    temperature: 0,
    stream: false,
  });

  try {
    const response = await requestWithTimeout(url, {
      method: 'POST',
      headers,
      body,
      signal: params.signal,
      fetchImpl: params.fetchImpl,
    });
    if (response.type === 'opaqueredirect' || response.status === 0) {
      return { ok: false, message: 'The endpoint attempted a redirect, which is not allowed.' };
    }
    if (response.status === 200 || response.status === 201) {
      return { ok: true, status: response.status, message: 'Connection successful.' };
    }
    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        status: response.status,
        message: `Authentication failed (HTTP ${response.status}).`,
      };
    }
    if (response.status === 429) {
      return { ok: false, status: response.status, message: 'Rate limited (HTTP 429).' };
    }
    return {
      ok: false,
      status: response.status,
      message: `Connection test failed (HTTP ${response.status}).`,
    };
  } catch (err) {
    if (err instanceof TranslationError) {
      return { ok: false, message: err.message };
    }
    return { ok: false, message: 'The connection test failed.' };
  }
}

function buildHeaders(settings: AppSettings): Headers {
  const headers = new Headers();
  headers.set('Authorization', `Bearer ${settings.api.apiKey}`);
  headers.set('Content-Type', 'application/json');
  for (const header of settings.api.customHeaders) {
    headers.set(header.name.trim(), header.value);
  }
  return headers;
}

async function requestWithTimeout(url: string, options: RequestOptions): Promise<Response> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const controller = new AbortController();
  let timedOut = false;

  const onOuterAbort = () => {
    controller.abort(options.signal.reason);
  };
  options.signal.addEventListener('abort', onOuterAbort, { once: true });
  if (options.signal.aborted) {
    controller.abort(options.signal.reason);
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, LIMITS.REQUEST_TIMEOUT_MS);

  try {
    return await fetchImpl(url, {
      method: options.method,
      headers: options.headers,
      body: options.body,
      signal: controller.signal,
      redirect: 'manual',
    });
  } catch (err) {
    if (options.signal.aborted) {
      throw new TranslationError('CANCELLED', 'Translation was cancelled.');
    }
    if (timedOut) {
      throw new TranslationError('TIMEOUT', 'The request timed out.');
    }
    if (err instanceof TypeError) {
      throw new TranslationError(
        'NETWORK',
        'A network error occurred while contacting the API endpoint.',
      );
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new TranslationError('TIMEOUT', 'The request timed out.');
    }
    throw new TranslationError('NETWORK', 'An unexpected network error occurred.');
  } finally {
    clearTimeout(timer);
    options.signal.removeEventListener('abort', onOuterAbort);
  }
}

async function readTranslationResponse(response: Response): Promise<TranslationResult> {
  if (response.type === 'opaqueredirect' || response.status === 0) {
    throw new TranslationError(
      'REDIRECT_NOT_ALLOWED',
      'The API endpoint attempted to redirect the request. Redirects are not allowed because they could send credentials to a different origin.',
    );
  }
  if (!response.ok) {
    const detail = await readErrorDetail(response);
    throw new TranslationError(
      'HTTP_ERROR',
      detail ?? `The API returned HTTP ${response.status}.`,
      response.status,
    );
  }

  const body = await response.text();
  const bytes = new TextEncoder().encode(body).length;
  if (bytes > LIMITS.MAX_RESPONSE_BYTES) {
    throw new TranslationError(
      'RESPONSE_TOO_LARGE',
      'The API response exceeded the configured size limit.',
    );
  }

  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    throw new TranslationError('INVALID_RESPONSE', 'The API returned a response that is not valid JSON.');
  }

  try {
    return parseChatCompletion(json);
  } catch (err) {
    if (err instanceof ResponseParseError) {
      throw new TranslationError('INVALID_RESPONSE', err.message);
    }
    throw err;
  }
}

async function readErrorDetail(response: Response): Promise<string | undefined> {
  try {
    const text = await response.text();
    if (text.length > 100_000) return undefined;
    const json: unknown = JSON.parse(text);
    const message = extractProviderErrorMessage(json);
    if (message) return `${message} (HTTP ${response.status})`;
    return undefined;
  } catch {
    return undefined;
  }
}

function clampTemperature(value: number): number {
  return Math.min(2, Math.max(0, value));
}
