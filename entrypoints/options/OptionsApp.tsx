import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import type { AppSettings } from '../../src/core/types';
import { DEFAULT_SETTINGS } from '../../src/core/types';
import type { EndpointStatus } from '../../src/core/message-protocol';
import type { PermissionsApi } from '../../src/core/permissions';
import { extensionMessenger } from '../../src/messaging/client';
import { EndpointStatusBar } from '../../src/components/EndpointStatusBar';
import { ApiSettingsForm } from '../../src/components/ApiSettingsForm';
import { TranslationSettingsForm } from '../../src/components/TranslationSettingsForm';
import { PrivacyNote } from '../../src/components/PrivacyNote';

export default function OptionsApp() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [status, setStatus] = useState<EndpointStatus | null>(null);
  const [clearing, setClearing] = useState(false);
  const [clearMessage, setClearMessage] = useState<string | null>(null);

  async function reload() {
    const [settingsResult, statusResult] = await Promise.all([
      extensionMessenger.send({ type: 'GET_SETTINGS' }),
      extensionMessenger.send({ type: 'GET_STATUS' }),
    ]);
    if (settingsResult.ok && 'settings' in settingsResult) {
      setSettings(settingsResult.settings);
    }
    if (statusResult.ok && 'status' in statusResult) {
      setStatus(statusResult.status);
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  async function handleClearAll() {
    const confirmed = window.confirm(
      'Clear all local settings, API credentials, and granted host permissions? This cannot be undone.',
    );
    if (!confirmed) return;
    setClearing(true);
    const response = await extensionMessenger.send({ type: 'CLEAR_SETTINGS' });
    setClearing(false);
    if (response.ok) {
      setClearMessage('All local settings and permissions were cleared.');
      setSettings(DEFAULT_SETTINGS);
      void reload();
    }
  }

  return (
    <main className="options-page">
      <h1>Let It Read — Settings</h1>
      <EndpointStatusBar status={status} />
      <ApiSettingsForm
        settings={settings}
        status={status}
        permissions={browser.permissions as PermissionsApi}
        onSaved={() => void reload()}
      />
      <TranslationSettingsForm settings={settings} onSaved={() => void reload()} />
      <PrivacyNote />
      <section className="settings-section danger-zone">
        <h2>Danger zone</h2>
        <button
          type="button"
          className="danger-button"
          onClick={() => void handleClearAll()}
          disabled={clearing}
        >
          Clear All Local Settings
        </button>
        {clearMessage && (
          <p className="message success" role="status">
            {clearMessage}
          </p>
        )}
      </section>
    </main>
  );
}
