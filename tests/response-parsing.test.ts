import { describe, expect, it } from 'vitest';
import {
  parseChatCompletion,
  extractProviderErrorMessage,
  ResponseParseError,
} from '../src/core/response-parsing';

describe('parseChatCompletion', () => {
  it('parses a valid chat completion response', () => {
    const result = parseChatCompletion({
      choices: [{ message: { role: 'assistant', content: '  你好  ' }, finish_reason: 'stop' }],
    });
    expect(result.text).toBe('你好');
    expect(result.finishReason).toBe('stop');
  });

  it('joins text parts from array-style content', () => {
    const result = parseChatCompletion({
      choices: [
        {
          message: {
            content: [
              { type: 'text', text: 'a' },
              { type: 'text', text: 'b' },
            ],
          },
        },
      ],
    });
    expect(result.text).toBe('ab');
  });

  it('throws when choices are missing', () => {
    expect(() => parseChatCompletion({})).toThrow(ResponseParseError);
  });

  it('throws on empty translation', () => {
    expect(() =>
      parseChatCompletion({ choices: [{ message: { content: '   ' } }] }),
    ).toThrow(ResponseParseError);
  });
});

describe('extractProviderErrorMessage', () => {
  it('extracts a provider error message', () => {
    expect(extractProviderErrorMessage({ error: { message: 'bad key' } })).toBe('bad key');
  });

  it('returns undefined for unrelated objects', () => {
    expect(extractProviderErrorMessage({ choices: [] })).toBeUndefined();
  });
});
