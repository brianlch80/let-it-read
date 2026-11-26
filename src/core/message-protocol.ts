import type { AppSettings } from './types';
import { LIMITS } from './limits';
import { isRecord } from './util';

export const REQUEST_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

export type ClientToBackgroundMessage =
  | { type: 'TRANSLATE_SELECTION'; requestId: string; text: string }
  | { type: 'TRANSLATE_TEXT'; requestId: string; text: string }
  | { type: 'CANCEL_TRANSLATION'; requestId: string }
  | { type: 'GET_SETTINGS' }
  | { type: 'SAVE_SETTINGS'; settings: AppSettings }
  | { type: 'TEST_CONNECTION' }
  | { type: 'CLEAR_SETTINGS' }
  | { type: 'DELETE_API_KEY' }
  | { type: 'GET_STATUS' };

export interface EndpointStatus {
  configured: boolean;
  baseUrl: string;
  model: string;
  endpointValid: boolean;
  permissionGranted: boolean;
  insecureHttp: boolean;
}

export type BackgroundResult =
  | {
      ok: true;
      requestId: string;
      text: string;
      finishReason?: string;
    }
  | { ok: true; requestId: string }
  | { ok: true; settings: AppSettings }
  | { ok: true; status: EndpointStatus }
  | { ok: true; message: string }
  | { ok: false; code: string; message: string; requestId?: string };

export type MessageParseResult =
  | { ok: true; message: ClientToBackgroundMessage }
  | { ok: false; code: 'INVALID_MESSAGE'; message: string };

export function parseClientMessage(raw: unknown): MessageParseResult {
  if (!isRecord(raw)) {
    return invalid('Message must be an object.');
  }
  const type = raw.type;
  if (typeof type !== 'string') {
    return invalid('Message is missing a "type".');
  }

  switch (type) {
    case 'TRANSLATE_SELECTION':
    case 'TRANSLATE_TEXT': {
      if (!exactKeys(raw, ['type', 'requestId', 'text'])) {
        return invalid('Unexpected fields on translation message.');
      }
      if (!isValidRequestId(raw.requestId)) {
        return invalid('Invalid request ID.');
      }
      if (
        typeof raw.text !== 'string' ||
        raw.text.length === 0 ||
        raw.text.length > LIMITS.MAX_TEXT_LENGTH
      ) {
        return invalid('Invalid text payload.');
      }
      return {
        ok: true,
        message: { type, requestId: raw.requestId, text: raw.text },
      };
    }

    case 'CANCEL_TRANSLATION': {
      if (!exactKeys(raw, ['type', 'requestId'])) {
        return invalid('Unexpected fields on cancellation message.');
      }
      if (!isValidRequestId(raw.requestId)) {
        return invalid('Invalid request ID.');
      }
      return { ok: true, message: { type, requestId: raw.requestId } };
    }

    case 'GET_SETTINGS':
    case 'GET_STATUS':
    case 'TEST_CONNECTION':
    case 'DELETE_API_KEY':
    case 'CLEAR_SETTINGS': {
      if (!exactKeys(raw, ['type'])) {
        return invalid('Unexpected fields on message.');
      }
      return { ok: true, message: { type } };
    }

    case 'SAVE_SETTINGS': {
      if (!exactKeys(raw, ['type', 'settings'])) {
        return invalid('Unexpected fields on settings message.');
      }
      if (!isAppSettingsShape(raw.settings)) {
        return invalid('Invalid settings payload.');
      }
      return {
        ok: true,
        message: { type, settings: raw.settings as AppSettings },
      };
    }

    default:
      return invalid(`Unknown message type "${type}".`);
  }
}

export function isValidRequestId(value: unknown): value is string {
  return typeof value === 'string' && REQUEST_ID_RE.test(value);
}

function exactKeys(obj: Record<string, unknown>, keys: string[]): boolean {
  const actual = Object.keys(obj);
  return actual.length === keys.length && keys.every((key) => actual.includes(key));
}

function invalid(message: string): MessageParseResult {
  return { ok: false, code: 'INVALID_MESSAGE', message };
}

function isAppSettingsShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const api = value.api;
  const translation = value.translation;
  if (!isRecord(api) || !isRecord(translation)) return false;

  return (
    typeof api.baseUrl === 'string' &&
    typeof api.apiKey === 'string' &&
    typeof api.model === 'string' &&
    typeof api.allowInsecureHttp === 'boolean' &&
    typeof api.allowPrivateNetwork === 'boolean' &&
    typeof api.temperature === 'number' &&
    (api.maxTokens === null || typeof api.maxTokens === 'number') &&
    Array.isArray(api.customHeaders) &&
    api.customHeaders.every(
      (header) =>
        isRecord(header) &&
        typeof header.name === 'string' &&
        typeof header.value === 'string',
    ) &&
    typeof translation.sourceLanguage === 'string' &&
    typeof translation.targetLanguage === 'string' &&
    ['general', 'natural', 'formal', 'technical', 'custom'].includes(
      String(translation.profile),
    ) &&
    typeof translation.customInstruction === 'string'
  );
}
