import { useEffect, useRef, useState } from 'react';
import { SOURCE_LANGUAGES, TARGET_LANGUAGES } from '../core/languages';
import { PROFILE_LABELS } from '../core/types';
import type { TranslationProfileId } from '../core/types';
import {
  extensionMessenger,
  newRequestId,
  type Messenger,
} from '../messaging/client';

export function TranslationForm({
  messenger = extensionMessenger,
}: {
  messenger?: Messenger;
}) {
  const [text, setText] = useState('');
  const [sourceLanguage, setSourceLanguage] = useState('auto');
  const [targetLanguage, setTargetLanguage] = useState('en');
  const [profile, setProfile] = useState<TranslationProfileId>('general');
  const [customInstruction, setCustomInstruction] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const requestIdRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void messenger.send({ type: 'GET_SETTINGS' }).then((response) => {
      if (cancelled) return;
      if (response.ok && 'settings' in response) {
        const translation = response.settings.translation;
        setSourceLanguage(translation.sourceLanguage);
        setTargetLanguage(translation.targetLanguage);
        setProfile(translation.profile);
        setCustomInstruction(translation.customInstruction);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [messenger]);

  async function handleTranslate() {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    setError(null);
    setResult(null);
    const requestId = newRequestId();
    requestIdRef.current = requestId;
    setLoading(true);

    const response = await messenger.send({
      type: 'TRANSLATE_TEXT',
      requestId,
      text: trimmed,
    });
    setLoading(false);

    if (response.ok && 'text' in response) {
      setResult(response.text);
    } else if (!response.ok) {
      setError(response.message);
    }
  }

  function handleCancel() {
    const requestId = requestIdRef.current;
    if (requestId) {
      void messenger.send({ type: 'CANCEL_TRANSLATION', requestId });
    }
    setLoading(false);
  }

  async function handleCopy() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result);
    } catch {
      // Copy is best-effort in the popup.
    }
  }

  return (
    <form
      className="translation-form"
      onSubmit={(event) => {
        event.preventDefault();
        void handleTranslate();
      }}
    >
      <div className="field-row">
        <label className="field">
          <span>From</span>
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
          <span>To</span>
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
        <span>Style</span>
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
          <span>Custom instructions</span>
          <textarea
            rows={3}
            value={customInstruction}
            onChange={(event) => setCustomInstruction(event.target.value)}
            placeholder="Describe how the translation should sound."
          />
        </label>
      )}

      <label className="field">
        <span>Text to translate</span>
        <textarea
          rows={4}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Type or paste text here."
        />
      </label>

      <div className="button-row">
        {!loading ? (
          <button type="submit" disabled={!text.trim()}>
            Translate
          </button>
        ) : (
          <button type="button" onClick={handleCancel}>
            Cancel
          </button>
        )}
      </div>

      {error && (
        <p className="message error" role="alert">
          {error}
        </p>
      )}

      {result && (
        <div className="result">
          <div className="result-actions">
            <button type="button" onClick={() => void handleCopy()}>
              Copy
            </button>
          </div>
          <p className="result-text">{result}</p>
        </div>
      )}
    </form>
  );
}
