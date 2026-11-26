export interface LanguageOption {
  code: string;
  label: string;
}

export const SOURCE_LANGUAGES: LanguageOption[] = [
  { code: 'auto', label: 'Detect automatically' },
  { code: 'zh-TW', label: 'Chinese (Traditional)' },
  { code: 'zh-CN', label: 'Chinese (Simplified)' },
  { code: 'en', label: 'English' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'es', label: 'Spanish' },
  { code: 'it', label: 'Italian' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'ru', label: 'Russian' },
];

export const TARGET_LANGUAGES: LanguageOption[] = SOURCE_LANGUAGES.filter(
  (language) => language.code !== 'auto',
);

export function languageLabel(code: string): string {
  const match = SOURCE_LANGUAGES.find((language) => language.code === code);
  return match?.label ?? code;
}
