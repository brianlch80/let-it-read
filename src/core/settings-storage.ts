import type { AppSettings, CustomHeader, TranslationProfileId } from './types';
import { DEFAULT_SETTINGS } from './types';
import { isRecord } from './util';

export interface StorageAreaLike {
  get(
    keys?: string | string[] | Record<string, unknown> | null,
  ): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

export interface SettingsStore {
  get(): Promise<AppSettings>;
  save(settings: AppSettings): Promise<void>;
  clear(): Promise<void>;
}

const STORAGE_KEY = 'letItReadSettings';

export function createSettingsStore(area: StorageAreaLike): SettingsStore {
  return {
    async get() {
      const raw = await area.get(STORAGE_KEY);
      return mergeWithDefaults(raw?.[STORAGE_KEY]);
    },
    async save(settings) {
      await area.set({ [STORAGE_KEY]: settings });
    },
    async clear() {
      await area.remove(STORAGE_KEY);
    },
  };
}

export function createMemorySettingsStore(
  initial: AppSettings = structuredClone(DEFAULT_SETTINGS),
): SettingsStore {
  let current = structuredClone(initial);
  return {
    async get() {
      return structuredClone(current);
    },
    async save(settings) {
      current = structuredClone(settings);
    },
    async clear() {
      current = structuredClone(DEFAULT_SETTINGS);
    },
  };
}

export function mergeWithDefaults(value: unknown): AppSettings {
  if (!isRecord(value)) return structuredClone(DEFAULT_SETTINGS);

  const api = isRecord(value.api) ? value.api : {};
  const translation = isRecord(value.translation) ? value.translation : {};

  return {
    api: {
      baseUrl:
        typeof api.baseUrl === 'string' ? api.baseUrl : DEFAULT_SETTINGS.api.baseUrl,
      apiKey: typeof api.apiKey === 'string' ? api.apiKey : '',
      model: typeof api.model === 'string' ? api.model : DEFAULT_SETTINGS.api.model,
      allowInsecureHttp:
        typeof api.allowInsecureHttp === 'boolean'
          ? api.allowInsecureHttp
          : DEFAULT_SETTINGS.api.allowInsecureHttp,
      allowPrivateNetwork:
        typeof api.allowPrivateNetwork === 'boolean'
          ? api.allowPrivateNetwork
          : DEFAULT_SETTINGS.api.allowPrivateNetwork,
      temperature:
        typeof api.temperature === 'number' && Number.isFinite(api.temperature)
          ? api.temperature
          : DEFAULT_SETTINGS.api.temperature,
      maxTokens:
        typeof api.maxTokens === 'number' &&
        Number.isFinite(api.maxTokens) &&
        api.maxTokens > 0
          ? api.maxTokens
          : DEFAULT_SETTINGS.api.maxTokens,
      customHeaders: normalizeCustomHeaders(api.customHeaders),
    },
    translation: {
      sourceLanguage:
        typeof translation.sourceLanguage === 'string'
          ? translation.sourceLanguage
          : DEFAULT_SETTINGS.translation.sourceLanguage,
      targetLanguage:
        typeof translation.targetLanguage === 'string'
          ? translation.targetLanguage
          : DEFAULT_SETTINGS.translation.targetLanguage,
      profile: isProfile(translation.profile)
        ? translation.profile
        : DEFAULT_SETTINGS.translation.profile,
      customInstruction:
        typeof translation.customInstruction === 'string'
          ? translation.customInstruction
          : DEFAULT_SETTINGS.translation.customInstruction,
    },
  };
}

function normalizeCustomHeaders(value: unknown): CustomHeader[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(isRecord)
    .map((header) => ({
      name: typeof header.name === 'string' ? header.name : '',
      value: typeof header.value === 'string' ? header.value : '',
    }))
    .filter((header) => header.name.length > 0);
}

function isProfile(value: unknown): value is TranslationProfileId {
  return (
    value === 'general' ||
    value === 'natural' ||
    value === 'formal' ||
    value === 'technical' ||
    value === 'custom'
  );
}
