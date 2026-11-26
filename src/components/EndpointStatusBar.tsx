import type { EndpointStatus } from '../core/message-protocol';

export function EndpointStatusBar({
  status,
}: {
  status: EndpointStatus | null;
}) {
  if (!status) return null;

  let summary: string;
  if (!status.configured) {
    summary = 'Not configured';
  } else if (!status.endpointValid) {
    summary = 'Invalid endpoint';
  } else if (!status.permissionGranted) {
    summary = 'Host permission missing';
  } else {
    summary = 'Ready';
  }

  const endpointLabel = status.baseUrl.trim() || 'No endpoint configured';
  const modelLabel = status.model.trim() || 'No model configured';

  return (
    <div className={`status-bar status-${summary.replace(/\s+/g, '-').toLowerCase()}`} role="status">
      <span className="status-dot" aria-hidden="true" />
      <span className="status-summary">{summary}</span>
      <span className="status-endpoint">
        {endpointLabel} · {modelLabel}
      </span>
      {status.insecureHttp && (
        <span className="status-warning">Insecure HTTP endpoint</span>
      )}
    </div>
  );
}
