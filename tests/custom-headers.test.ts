import { describe, expect, it } from 'vitest';
import { validateCustomHeaders } from '../src/core/custom-headers';

describe('validateCustomHeaders', () => {
  it('accepts valid headers', () => {
    const result = validateCustomHeaders([
      { name: 'X-Request-Id', value: 'abc123' },
      { name: 'X-Team', value: 'core' },
    ]);
    expect(result.valid).toBe(true);
  });

  it('rejects too many headers', () => {
    const headers = Array.from({ length: 11 }, (_, i) => ({
      name: `X-Header-${i}`,
      value: 'v',
    }));
    const result = validateCustomHeaders(headers);
    expect(result.valid).toBe(false);
    expect(result.errorCode).toBe('TOO_MANY_HEADERS');
  });

  it.each(['Authorization', 'Content-Type', 'Host', 'Cookie', 'User-Agent'])(
    'rejects forbidden header %s',
    (name) => {
      const result = validateCustomHeaders([{ name, value: 'x' }]);
      expect(result.valid).toBe(false);
      expect(result.errorCode).toBe('FORBIDDEN_NAME');
    },
  );

  it('rejects duplicate header names case-insensitively', () => {
    const result = validateCustomHeaders([
      { name: 'X-Trace', value: 'a' },
      { name: 'x-trace', value: 'b' },
    ]);
    expect(result.valid).toBe(false);
    expect(result.errorCode).toBe('DUPLICATE_NAME');
  });

  it('rejects header names with invalid characters', () => {
    const result = validateCustomHeaders([{ name: 'Bad Header', value: 'x' }]);
    expect(result.valid).toBe(false);
    expect(result.errorCode).toBe('INVALID_NAME');
  });

  it('rejects header values containing control characters', () => {
    const result = validateCustomHeaders([{ name: 'X-Test', value: 'a\r\nb' }]);
    expect(result.valid).toBe(false);
    expect(result.errorCode).toBe('INVALID_VALUE');
  });
});
