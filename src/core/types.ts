export type TranslationProfileId =
  | 'general'
  | 'natural'
  | 'formal'
  | 'technical'
  | 'custom';

export interface CustomHeader {
  name: string;
  value: string;
}

export interface ApiSettings {
  baseUrl: string;
  apiKey: string;
  model: string;
  allowInsecureHttp: boolean;
  allowPrivateNetwork: boolean;
  temperature: number;
  maxTokens: number | null;
  customHeaders: CustomHeader[];
}

export interface TranslationSettings {
  sourceLanguage: string;
  targetLanguage: string;
  profile: TranslationProfileId;
  customInstruction: string;
}

export interface AppSettings {
  api: ApiSettings;
  translation: TranslationSettings;
}

export const DEFAULT_SETTINGS: AppSettings = {
  api: {
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-4o-mini',
    allowInsecureHttp: false,
    allowPrivateNetwork: false,
    temperature: 0.3,
    maxTokens: null,
    customHeaders: [],
  },
  translation: {
    sourceLanguage: 'auto',
    targetLanguage: 'en',
    profile: 'general',
    customInstruction: '',
  },
};

export const PROFILE_LABELS: Record<TranslationProfileId, string> = {
  general: 'General',
  natural: 'Natural',
  formal: 'Formal',
  technical: 'Technical',
  custom: 'Custom',
};
