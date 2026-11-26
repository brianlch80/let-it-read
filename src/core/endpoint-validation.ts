import { LIMITS } from './limits';

export type EndpointErrorCode =
  | 'MALFORMED_URL'
  | 'UNSUPPORTED_PROTOCOL'
  | 'HTTP_NOT_ALLOWED'
  | 'EMBEDDED_CREDENTIALS'
  | 'PRIVATE_NETWORK_NOT_ALLOWED';

export interface EndpointValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  hostname?: string;
  origin?: string;
  originPattern?: string;
  requiresHttpConfirmation?: boolean;
  requiresPrivateNetworkConfirmation?: boolean;
  errorCode?: EndpointErrorCode;
  errorMessage?: string;
}

export interface EndpointPolicy {
  allowHttp: boolean;
  allowPrivateNetwork: boolean;
}

export function validateEndpoint(
  input: string,
  policy: EndpointPolicy,
): EndpointValidationResult {
  const raw = (input ?? '').trim();
  if (!raw) {
    return fail('MALFORMED_URL', 'API Base URL is required.');
  }
  if (raw.length > LIMITS.MAX_BASE_URL_LENGTH) {
    return fail('MALFORMED_URL', 'API Base URL is too long.');
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return fail('MALFORMED_URL', 'API Base URL is not a valid URL.');
  }

  const protocol = url.protocol.toLowerCase();
  if (protocol !== 'https:' && protocol !== 'http:') {
    return fail('UNSUPPORTED_PROTOCOL', 'Only HTTPS and HTTP endpoints are supported.');
  }
  if (url.username || url.password) {
    return fail(
      'EMBEDDED_CREDENTIALS',
      'The API Base URL must not contain a username or password.',
    );
  }

  if (protocol === 'http:' && !policy.allowHttp) {
    return {
      valid: false,
      requiresHttpConfirmation: true,
      errorCode: 'HTTP_NOT_ALLOWED',
      errorMessage: 'HTTP endpoints require the "Allow Insecure HTTP" opt-in.',
    };
  }

  const hostname = url.hostname.toLowerCase();
  if (isPrivateOrReservedHost(hostname) && !policy.allowPrivateNetwork) {
    return {
      valid: false,
      requiresPrivateNetworkConfirmation: true,
      errorCode: 'PRIVATE_NETWORK_NOT_ALLOWED',
      errorMessage:
        'Localhost and private-network endpoints require an explicit opt-in.',
    };
  }

  const normalizedUrl = url.href.replace(/#.*$/, '');
  const originPattern = `${url.origin}/*`;

  return {
    valid: true,
    normalizedUrl,
    hostname,
    origin: url.origin,
    originPattern,
  };
}

export function isPrivateOrReservedHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  if (!lower) return true;
  if (lower === 'localhost' || lower.endsWith('.localhost')) return true;
  if (lower.endsWith('.local')) return true;
  if (lower.endsWith('.internal')) return true;
  if (lower === '0' || lower === '0.0.0.0') return true;
  if (lower.includes(':')) return isPrivateIpv6(lower);
  return isPrivateIpv4Literal(lower);
}

function isPrivateIpv4Literal(host: string): boolean {
  const parts = host.split('.');
  if (parts.length !== 4) return false;

  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return false;
    const value = Number(part);
    if (value > 255) return false;
    octets.push(value);
  }

  const [a, b] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIpv6(host: string): boolean {
  let value = host.toLowerCase();
  if (value.startsWith('[') && value.endsWith(']')) {
    value = value.slice(1, -1);
  }
  if (value.includes('%')) value = value.slice(0, value.indexOf('%'));

  const mapped = value.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIpv4Literal(mapped[1]);

  const normalized = normalizeIpv6(value);
  if (normalized === '0000:0000:0000:0000:0000:0000:0000:0000') return true;
  if (normalized === '0000:0000:0000:0000:0000:0000:0000:0001') return true;

  const first = normalized.slice(0, 2);
  if (first === 'fc' || first === 'fd') return true;
  if (first === 'fe') {
    const third = normalized.slice(2, 3);
    if (third >= '8' && third <= 'b') return true;
  }
  return false;
}

function normalizeIpv6(host: string): string {
  let value = host.toLowerCase();
  const ipv4 = value.match(/(.*):(\d+\.\d+\.\d+\.\d+)$/);
  if (ipv4) {
    const bytes = ipv4[2].split('.').map(Number);
    const group1 = ((bytes[0] << 8) | bytes[1]).toString(16).padStart(4, '0');
    const group2 = ((bytes[2] << 8) | bytes[3]).toString(16).padStart(4, '0');
    value = `${ipv4[1]}:${group1}:${group2}`;
  }

  const halves = value.split('::');
  if (halves.length === 1) {
    return value.split(':').map(padGroup).join(':');
  }
  if (halves.length > 2) return value;

  const left = halves[0] ? halves[0].split(':').map(padGroup) : [];
  const right = halves[1] ? halves[1].split(':').map(padGroup) : [];
  const missing = 8 - left.length - right.length;
  return [...left, ...Array.from({ length: missing }, () => '0000'), ...right].join(':');
}

function padGroup(group: string): string {
  return group.padStart(4, '0');
}

function fail(
  errorCode: EndpointErrorCode,
  errorMessage: string,
): EndpointValidationResult {
  return { valid: false, errorCode, errorMessage };
}
