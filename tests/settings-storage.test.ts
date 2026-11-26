import { describe, expect, it } from 'vitest';
import {
  createMemorySettingsStore,
  mergeWithDefaults,
} from '../src/core/settings-storage';
import { DEFAULT_SETTINGS } from '../src/core/types';

describe('settings storage', () => {
  it('saves, loads, and clears settings', async () => {
    const store = createMemorySettingsStore();
    const custom = {
      ...DEFAULT_SETTINGS,
      api: { ...DEFAULT_SETTINGS.api, model: 'custom-model' },
    };
    await store.save(custom);
    await expect(store.get()).resolves.toEqual(custom);
    await store.clear();
    await expect(store.get()).resolves.toEqual(DEFAULT_SETTINGS);
  });

  it('merges partial persisted data with defaults', () => {
    const merged = mergeWithDefaults({
      api: { baseUrl: 'https://example.com/v1' },
      translation: { targetLanguage: 'ja' },
    });
    expect(merged.api.baseUrl).toBe('https://example.com/v1');
    expect(merged.api.apiKey).toBe('');
    expect(merged.translation.targetLanguage).toBe('ja');
    expect(merged.translation.profile).toBe('general');
  });

  it('drops invalid custom header entries', () => {
    const merged = mergeWithDefaults({
      api: { customHeaders: [{ name: 'X-Keep', value: 'v' }, { bad: true }] },
    });
    expect(merged.api.customHeaders).toEqual([{ name: 'X-Keep', value: 'v' }]);
  });
});
