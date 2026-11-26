import { describe, expect, it } from 'vitest';
import {
  parseClientMessage,
  isValidRequestId,
} from '../src/core/message-protocol';
import { DEFAULT_SETTINGS } from '../src/core/types';

const requestId = 'abc12345defg';

describe('parseClientMessage', () => {
  it('parses a translation message', () => {
    const result = parseClientMessage({
      type: 'TRANSLATE_TEXT',
      requestId,
      text: 'hello',
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.message).toMatchObject({ text: 'hello' });
  });

  it('rejects unknown message types', () => {
    const result = parseClientMessage({ type: 'DO_SOMETHING_ELSE' });
    expect(result.ok).toBe(false);
  });

  it('rejects malformed request IDs', () => {
    const result = parseClientMessage({
      type: 'TRANSLATE_TEXT',
      requestId: 'not valid!',
      text: 'hello',
    });
    expect(result.ok).toBe(false);
  });

  it('rejects oversized text', () => {
    const result = parseClientMessage({
      type: 'TRANSLATE_TEXT',
      requestId,
      text: 'a'.repeat(50_001),
    });
    expect(result.ok).toBe(false);
  });

  it('rejects unexpected payload fields', () => {
    const result = parseClientMessage({
      type: 'GET_SETTINGS',
      extra: true,
    });
    expect(result.ok).toBe(false);
  });

  it('accepts SAVE_SETTINGS with a valid shape', () => {
    const result = parseClientMessage({ type: 'SAVE_SETTINGS', settings: DEFAULT_SETTINGS });
    expect(result.ok).toBe(true);
  });

  it('rejects SAVE_SETTINGS with an invalid shape', () => {
    const result = parseClientMessage({
      type: 'SAVE_SETTINGS',
      settings: { api: { baseUrl: 42 } },
    });
    expect(result.ok).toBe(false);
  });
});

describe('isValidRequestId', () => {
  it('accepts UUIDs and compact ids', () => {
    expect(isValidRequestId('a'.repeat(8))).toBe(true);
    expect(isValidRequestId('123e4567-e89b-12d3-a456-426614174000')).toBe(true);
  });

  it('rejects short, long, and invalid ids', () => {
    expect(isValidRequestId('short')).toBe(false);
    expect(isValidRequestId('a'.repeat(65))).toBe(false);
    expect(isValidRequestId('with space!')).toBe(false);
  });
});
