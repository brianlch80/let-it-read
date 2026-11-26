import { describe, expect, it } from 'vitest';
import {
  originPatternForUrl,
  hasOriginPermission,
  clearAllPermissions,
  type PermissionsApi,
} from '../src/core/permissions';

function fakePermissions(origins: string[]): PermissionsApi {
  const granted = new Set(origins);
  return {
    async contains({ origins: requested = [] }) {
      return requested.every((origin) => granted.has(origin));
    },
    async request({ origins: requested = [] }) {
      requested.forEach((origin) => granted.add(origin));
      return true;
    },
    async remove({ origins: requested = [] }) {
      requested.forEach((origin) => granted.delete(origin));
      return true;
    },
    async getAll() {
      return { origins: [...granted] };
    },
  };
}

describe('permission helpers', () => {
  it('derives an origin pattern from a base URL', () => {
    expect(originPatternForUrl('https://api.example.com/v1/chat/completions')).toBe(
      'https://api.example.com/*',
    );
    expect(originPatternForUrl('http://localhost:8080/v1')).toBe('http://localhost:8080/*');
    expect(originPatternForUrl('not a url')).toBeNull();
  });

  it('checks whether an origin permission is granted', async () => {
    const api = fakePermissions(['https://api.example.com/*']);
    await expect(hasOriginPermission(api, 'https://api.example.com/v1')).resolves.toBe(true);
    await expect(hasOriginPermission(api, 'https://other.example.com/v1')).resolves.toBe(false);
  });

  it('ignores required origins that cannot be removed', async () => {
    const removed: string[] = [];
    const api: PermissionsApi = {
      async contains() {
        return true;
      },
      async request() {
        return true;
      },
      async remove({ origins = [] }) {
        for (const origin of origins) {
          if (origin === 'https://*/*') {
            throw new Error('You cannot remove required permissions.');
          }
          removed.push(origin);
        }
        return true;
      },
      async getAll() {
        return { origins: ['https://*/*', 'https://api.example.com/*'] };
      },
    };

    await expect(clearAllPermissions(api)).resolves.toBeUndefined();
    expect(removed).toEqual(['https://api.example.com/*']);
  });
});
