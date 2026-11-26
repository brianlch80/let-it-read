import { useState } from 'react';
import type { AppSettings, CustomHeader } from '../core/types';
import { validateEndpoint } from '../core/endpoint-validation';
import { validateCustomHeaders } from '../core/custom-headers';
import { LIMITS } from '../core/limits';
import type { PermissionsApi } from '../core/permissions';
import type { EndpointStatus } from '../core/message-protocol';
import { extensionMessenger, type Messenger } from '../messaging/client';

interface Props {
  settings: AppSettings;
  status: EndpointStatus | null;
  messenger?: Messenger;
  permissions?: PermissionsApi | null;
  onSaved?: () => void;
}

export function ApiSettingsForm({
  settings,
  status,
  messenger = extensionMessenger,
  permissions,
  onSaved,
}: Props) {
  const [baseUrl, setBaseUrl] = useState(settings.api.baseUrl);
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [model, setModel] = useState(settings.api.model);
  const [allowInsecureHttp, setAllowInsecureHttp] = useState(
    settings.api.allowInsecureHttp,
  );
  const [allowPrivateNetwork, setAllowPrivateNetwork] = useState(
    settings.api.allowPrivateNetwork,
  );
  const [temperature, setTemperature] = useState(String(settings.api.temperature));
  const [maxTokens, setMaxTokens] = useState(
    settings.api.maxTokens === null ? '' : String(settings.api.maxTokens),
  );
  const [customHeaders, setCustomHeaders] = useState<CustomHeader[]>(
    settings.api.customHeaders,
  );
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const configured = status?.configured ?? false;
  const httpEndpoint = /^http:\/\//i.test(baseUrl.trim());

  async function handleSave() {
    setSaving(true);
    setMessage(null);
    setError(null);

    const endpoint = validateEndpoint(baseUrl, {
      allowHttp: allowInsecureHttp,
      allowPrivateNetwork,
    });
    if (!endpoint.valid) {
      setError(endpoint.errorMessage ?? 'Invalid API endpoint.');
      setSaving(false);
      return;
    }
    if (!model.trim()) {
      setError('A model name is required.');
      setSaving(false);
      return;
    }
    const parsedTemperature = Number(temperature);
    if (
      !Number.isFinite(parsedTemperature) ||
      parsedTemperature < 0 ||
      parsedTemperature > 2
    ) {
      setError('Temperature must be a number between 0 and 2.');
      setSaving(false);
      return;
    }
    const parsedMaxTokens = maxTokens.trim() === '' ? null : Number(maxTokens);
    if (
      parsedMaxTokens !== null &&
      (!Number.isInteger(parsedMaxTokens) || parsedMaxTokens < 1)
    ) {
      setError('Max tokens must be a positive whole number.');
      setSaving(false);
      return;
    }
    const headerResult = validateCustomHeaders(customHeaders);
    if (!headerResult.valid) {
      setError(headerResult.errorMessage ?? 'Invalid custom headers.');
      setSaving(false);
      return;
    }

    let permissionGranted = true;
    if (permissions && endpoint.originPattern) {
      // Call request() before any other await so it stays within Chrome's
      // user-gesture window. Requesting an already-granted origin resolves
      // true without prompting.
      permissionGranted = await permissions.request({
        origins: [endpoint.originPattern],
      });
    }
    if (!permissionGranted) {
      setError('Host permission for the API endpoint was not granted.');
      setSaving(false);
      return;
    }

    const next: AppSettings = {
      ...settings,
      api: {
        ...settings.api,
        baseUrl: endpoint.normalizedUrl ?? baseUrl.trim(),
        apiKey,
        model: model.trim(),
        allowInsecureHttp,
        allowPrivateNetwork,
        temperature: parsedTemperature,
        maxTokens: parsedMaxTokens,
        customHeaders,
      },
    };

    const response = await messenger.send({ type: 'SAVE_SETTINGS', settings: next });
    setSaving(false);
    if (response.ok) {
      setApiKey('');
      setMessage('Settings saved.');
      onSaved?.();
    } else {
      setError(response.message);
    }
  }

  async function handleTestConnection() {
    setTesting(true);
    setMessage(null);
    setError(null);
    const response = await messenger.send({ type: 'TEST_CONNECTION' });
    setTesting(false);
    if (response.ok && 'message' in response) {
      setMessage(response.message);
    } else if (!response.ok) {
      setError(response.message);
    }
  }

  async function handleDeleteApiKey() {
    const response = await messenger.send({ type: 'DELETE_API_KEY' });
    if (response.ok) {
      setApiKey('');
      setMessage('API key deleted.');
      onSaved?.();
    } else {
      setError(response.message);
    }
  }

  function updateHeader(index: number, field: 'name' | 'value', value: string) {
    setCustomHeaders((headers) =>
      headers.map((header, i) =>
        i === index ? { ...header, [field]: value } : header,
      ),
    );
  }

  return (
    <section className="settings-section">
      <h2>API settings</h2>

      <label className="field">
        <span>API Base URL</span>
        <input
          type="text"
          value={baseUrl}
          onChange={(event) => setBaseUrl(event.target.value)}
          placeholder="https://api.openai.com/v1"
          maxLength={LIMITS.MAX_BASE_URL_LENGTH}
        />
      </label>

      <label className="field">
        <span>API Key</span>
        <span className="input-with-action">
          <input
            type={showKey ? 'text' : 'password'}
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder={
              configured
                ? 'Configured — enter a new key to replace it'
                : 'Enter your API key'
            }
            autoComplete="off"
          />
          <button
            type="button"
            className="link-button"
            onClick={() => setShowKey((value) => !value)}
          >
            {showKey ? 'Hide' : 'Show'}
          </button>
        </span>
        <small>
          Stored locally in extension storage only. Never shown to web pages or
          content scripts.
        </small>
      </label>

      <label className="field">
        <span>Model name</span>
        <input
          type="text"
          value={model}
          onChange={(event) => setModel(event.target.value)}
          list="model-options"
          maxLength={LIMITS.MAX_MODEL_LENGTH}
        />
        <datalist id="model-options">
          <option value="gpt-4o-mini" />
          <option value="gpt-4o" />
          <option value="gpt-4.1-mini" />
          <option value="gpt-4.1" />
        </datalist>
      </label>

      <div className="field-row">
        <label className="field">
          <span>Temperature (0–2)</span>
          <input
            type="number"
            min="0"
            max="2"
            step="0.1"
            value={temperature}
            onChange={(event) => setTemperature(event.target.value)}
          />
        </label>
        <label className="field">
          <span>Max tokens (optional)</span>
          <input
            type="number"
            min="1"
            step="1"
            value={maxTokens}
            onChange={(event) => setMaxTokens(event.target.value)}
          />
        </label>
      </div>

      <label className="checkbox-field">
        <input
          type="checkbox"
          checked={allowInsecureHttp}
          onChange={(event) => setAllowInsecureHttp(event.target.checked)}
        />
        <span>
          Allow Insecure HTTP
          {httpEndpoint && !allowInsecureHttp && (
            <em className="inline-warning">
              {' '}
              — this endpoint requires the opt-in above.
            </em>
          )}
        </span>
      </label>

      <label className="checkbox-field">
        <input
          type="checkbox"
          checked={allowPrivateNetwork}
          onChange={(event) => setAllowPrivateNetwork(event.target.checked)}
        />
        <span>Allow localhost / private-network endpoints</span>
      </label>

      <fieldset className="custom-headers">
        <legend>Custom headers (optional)</legend>
        {customHeaders.map((header, index) => (
          <div className="header-row" key={index}>
            <input
              type="text"
              aria-label={`Header name ${index + 1}`}
              value={header.name}
              onChange={(event) => updateHeader(index, 'name', event.target.value)}
              placeholder="X-Custom-Header"
            />
            <input
              type="text"
              aria-label={`Header value ${index + 1}`}
              value={header.value}
              onChange={(event) => updateHeader(index, 'value', event.target.value)}
              placeholder="value"
            />
            <button
              type="button"
              className="link-button"
              onClick={() =>
                setCustomHeaders((headers) =>
                  headers.filter((_, i) => i !== index),
                )
              }
            >
              Remove
            </button>
          </div>
        ))}
        {customHeaders.length < LIMITS.MAX_CUSTOM_HEADERS && (
          <button
            type="button"
            className="link-button"
            onClick={() =>
              setCustomHeaders((headers) => [...headers, { name: '', value: '' }])
            }
          >
            Add header
          </button>
        )}
        <small>
          Authorization and other security-sensitive headers cannot be
          overridden.
        </small>
      </fieldset>

      <div className="button-row">
        <button type="button" onClick={() => void handleSave()} disabled={saving}>
          {saving ? 'Saving…' : 'Save settings'}
        </button>
        <button
          type="button"
          onClick={() => void handleTestConnection()}
          disabled={testing}
        >
          {testing ? 'Testing…' : 'Test connection'}
        </button>
        {configured && (
          <button
            type="button"
            className="danger-button"
            onClick={() => void handleDeleteApiKey()}
          >
            Delete API key
          </button>
        )}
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
