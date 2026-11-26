import { useState } from 'react';
import type { AppSettings, TranslationProfileId } from '../core/types';
import { PROFILE_LABELS } from '../core/types';
import { SOURCE_LANGUAGES, TARGET_LANGUAGES } from '../core/languages';
import { extensionMessenger, type Messenger } from '../messaging/client';

interface Props {
  settings: AppSettings;
  messenger?: Messenger;
  onSaved?: () => void;
}

export function TranslationSettingsForm({
  settings,
  messenger = extensionMessenger,
  onSaved,
}: Props) {
  const [sourceLanguage, setSourceLanguage] = useState(
    settings.translation.sourceLanguage,
  );
  const [targetLanguage, setTargetLanguage] = useState(
    settings.translation.targetLanguage,
  );
  const [profile, setProfile] = useState<TranslationProfileId>(
    settings.translation.profile,
  );
  const [customInstruction, setCustomInstruction] = useState(
    settings.translation.customInstruction,
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setSaving(true);
    setMessage(null);
    setError(null);
    const next: AppSettings = {
      ...settings,
      translation: {
        sourceLanguage,
        targetLanguage,
        profile,
        customInstruction,
      },
    };
    const response = await messenger.send({ type: 'SAVE_SETTINGS', settings: next });
    setSaving(false);
    if (response.ok) {
      setMessage('Translation defaults saved.');
      onSaved?.();
    } else {
      setError(response.message);
    }
  }

  return (
    <section className="settings-section">
      <h2>Translation defaults</h2>
      <div className="field-row">
        <label className="field">
          <span>Default source language</span>
          <select
            value={sourceLanguage}
            onChange={(event) => setSourceLanguage(event.target.value)}
          >
            {SOURCE_LANGUAGES.map((language) => (
              <option key={language.code} value={language.code}>
                {language.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Default target language</span>
          <select
            value={targetLanguage}
            onChange={(event) => setTargetLanguage(event.target.value)}
          >
            {TARGET_LANGUAGES.map((language) => (
              <option key={language.code} value={language.code}>
                {language.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="field">
        <span>Default style</span>
        <select
          value={profile}
          onChange={(event) => setProfile(event.target.value as TranslationProfileId)}
        >
          {(Object.keys(PROFILE_LABELS) as TranslationProfileId[]).map((id) => (
            <option key={id} value={id}>
              {PROFILE_LABELS[id]}
            </option>
          ))}
        </select>
      </label>

      {profile === 'custom' && (
        <label className="field">
          <span>Default custom instructions</span>
          <textarea
            rows={3}
            value={customInstruction}
            onChange={(event) => setCustomInstruction(event.target.value)}
          />
        </label>
      )}

      <div className="button-row">
        <button type="button" onClick={() => void handleSave()} disabled={saving}>
          {saving ? 'Saving…' : 'Save defaults'}
        </button>
      </div>

      {message && (
        <p className="message success" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="message error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
