import { describe, expect, it } from 'vitest';
import { validateEndpoint } from '../src/core/endpoint-validation';

const HTTPS = { allowHttp: false, allowPrivateNetwork: false };
const HTTP_OK = { allowHttp: true, allowPrivateNetwork: false };
const PRIVATE_OK = { allowHttp: false, allowPrivateNetwork: true };

describe('validateEndpoint', () => {
  it('accepts a valid HTTPS endpoint and normalizes it', () => {
    const result = validateEndpoint('https://api.example.com/v1', HTTPS);
    expect(result.valid).toBe(true);
    expect(result.normalizedUrl).toBe('https://api.example.com/v1');
    expect(result.hostname).toBe('api.example.com');
    expect(result.originPattern).toBe('https://api.example.com/*');
  });

  it('rejects HTTP when opt-in is disabled', () => {
    const result = validateEndpoint('http://api.example.com/v1', HTTPS);
    expect(result.valid).toBe(false);
    expect(result.errorCode).toBe('HTTP_NOT_ALLOWED');
    expect(result.requiresHttpConfirmation).toBe(true);
  });

  it('accepts HTTP when opt-in is enabled', () => {
    const result = validateEndpoint('http://api.example.com/v1', HTTP_OK);
    expect(result.valid).toBe(true);
    expect(result.originPattern).toBe('http://api.example.com/*');
  });

  it('rejects malformed URLs', () => {
    const result = validateEndpoint('not a url', HTTPS);
    expect(result.valid).toBe(false);
    expect(result.errorCode).toBe('MALFORMED_URL');
  });

  it('rejects URLs with embedded credentials', () => {
    const result = validateEndpoint('https://user:pass@api.example.com', HTTPS);
    expect(result.valid).toBe(false);
    expect(result.errorCode).toBe('EMBEDDED_CREDENTIALS');
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'ftp://example.com'])(
    'rejects unsupported protocol %s',
    (input) => {
      const result = validateEndpoint(input, HTTPS);
      expect(result.valid).toBe(false);
      expect(result.errorCode).toBe('UNSUPPORTED_PROTOCOL');
    },
  );

  it('rejects localhost by default', () => {
    const result = validateEndpoint('https://localhost:8080/v1', HTTPS);
    expect(result.valid).toBe(false);
    expect(result.errorCode).toBe('PRIVATE_NETWORK_NOT_ALLOWED');
  });

  it.each(['127.0.0.1', '10.0.0.5', '172.16.0.2', '192.168.1.10', '169.254.1.1', '0.0.0.0'])(
    'rejects private IPv4 literal %s',
    (host) => {
      const result = validateEndpoint(`https://${host}/v1`, HTTPS);
      expect(result.valid).toBe(false);
      expect(result.errorCode).toBe('PRIVATE_NETWORK_NOT_ALLOWED');
    },
  );

  it.each(['[::1]', '[fe80::1]', '[fd00::1]'])(
    'rejects private IPv6 literal %s',
    (host) => {
      const result = validateEndpoint(`https://${host}/v1`, HTTPS);
      expect(result.valid).toBe(false);
      expect(result.errorCode).toBe('PRIVATE_NETWORK_NOT_ALLOWED');
    },
  );

  it('allows private-network endpoints only with explicit opt-in', () => {
    const result = validateEndpoint('https://192.168.1.10/v1', PRIVATE_OK);
    expect(result.valid).toBe(true);
  });

  it('rejects empty input', () => {
    const result = validateEndpoint('   ', HTTPS);
    expect(result.valid).toBe(false);
    expect(result.errorCode).toBe('MALFORMED_URL');
  });
});
