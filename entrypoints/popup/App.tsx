import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import type { EndpointStatus } from '../../src/core/message-protocol';
import { extensionMessenger } from '../../src/messaging/client';
import { EndpointStatusBar } from '../../src/components/EndpointStatusBar';
import { TranslationForm } from '../../src/components/TranslationForm';
import { PrivacyNote } from '../../src/components/PrivacyNote';

export default function App() {
  const [status, setStatus] = useState<EndpointStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    void extensionMessenger.send({ type: 'GET_STATUS' }).then((response) => {
      if (!cancelled && response.ok && 'status' in response) {
        setStatus(response.status);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="popup">
      <header className="popup-header">
        <h1>Let It Read</h1>
        <button
          type="button"
          className="link-button"
          onClick={() => void browser.runtime.openOptionsPage()}
        >
          Settings
        </button>
      </header>
      <EndpointStatusBar status={status} />
      <TranslationForm />
      <PrivacyNote />
    </div>
  );
}
