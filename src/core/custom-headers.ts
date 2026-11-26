import { LIMITS } from './limits';
import type { CustomHeader } from './types';

export type CustomHeaderErrorCode =
  | 'TOO_MANY_HEADERS'
  | 'INVALID_NAME'
  | 'FORBIDDEN_NAME'
  | 'DUPLICATE_NAME'
  | 'INVALID_VALUE';

export interface CustomHeaderValidationResult {
  valid: boolean;
  errorCode?: CustomHeaderErrorCode;
  errorMessage?: string;
}

const HEADER_NAME_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

const FORBIDDEN_HEADER_NAMES = new Set([
  'authorization',
  'proxy-authorization',
  'host',
  'content-length',
  'content-type',
  'connection',
  'transfer-encoding',
  'te',
  'trailer',
  'upgrade',
  'expect',
  'cookie',
  'set-cookie',
  'user-agent',
  'origin',
  'referer',
  'accept',
  'accept-encoding',
  'accept-language',
  'range',
  'content-encoding',
  'keep-alive',
]);

export function validateCustomHeaders(
  headers: CustomHeader[],
): CustomHeaderValidationResult {
  if (headers.length > LIMITS.MAX_CUSTOM_HEADERS) {
    return {
      valid: false,
      errorCode: 'TOO_MANY_HEADERS',
      errorMessage: `At most ${LIMITS.MAX_CUSTOM_HEADERS} custom headers are allowed.`,
    };
  }

  const seen = new Set<string>();
  for (const header of headers) {
    const name = header.name.trim();
    if (!name) {
      return {
        valid: false,
        errorCode: 'INVALID_NAME',
        errorMessage: 'Header names cannot be empty.',
      };
    }
    if (name.length > LIMITS.MAX_HEADER_NAME_LENGTH) {
      return {
        valid: false,
        errorCode: 'INVALID_NAME',
        errorMessage: `Header name "${name}" is too long.`,
      };
    }
    if (!HEADER_NAME_RE.test(name)) {
      return {
        valid: false,
        errorCode: 'INVALID_NAME',
        errorMessage: `Header name "${name}" contains invalid characters.`,
      };
    }

    const lower = name.toLowerCase();
    if (FORBIDDEN_HEADER_NAMES.has(lower)) {
      return {
        valid: false,
        errorCode: 'FORBIDDEN_NAME',
        errorMessage: `Header "${name}" is managed by the extension and cannot be overridden.`,
      };
    }
    if (seen.has(lower)) {
      return {
        valid: false,
        errorCode: 'DUPLICATE_NAME',
        errorMessage: `Header "${name}" is defined more than once.`,
      };
    }
    if (header.value.length > LIMITS.MAX_HEADER_VALUE_LENGTH) {
      return {
        valid: false,
        errorCode: 'INVALID_VALUE',
        errorMessage: `Header "${name}" value is too long.`,
      };
    }
    if (hasControlCharacters(header.value)) {
      return {
        valid: false,
        errorCode: 'INVALID_VALUE',
        errorMessage: `Header "${name}" value contains invalid characters.`,
      };
    }
    seen.add(lower);
  }

  return { valid: true };
}

function hasControlCharacters(value: string): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}
