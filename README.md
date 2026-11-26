# Let It Read

A privacy-first, backendless browser extension that translates text you select
on a webpage through an OpenAI-compatible API endpoint that you configure.

No backend, no account, no translation history, and no telemetry. Requests go
directly from your browser to the API provider you choose.

## Features

- Select text and a floating **Translate** button appears beside the
  highlight; click it to translate immediately.
- The result opens in a draggable, window-style floating panel with copy and
  cancel controls.
- Also works via the right-click context menu and the `Alt+Shift+T` keyboard
  shortcut.
- Translate typed or pasted text from the extension popup.
- Configure any OpenAI-compatible API Base URL, API key, and model name.
- Source language, target language, and translation styles: General, Natural,
  Formal, Technical, and Custom instructions.
- Translation instructions preserve the original tone and emojis where the
  model follows them.
- Optional generation parameters (temperature and max tokens).
- Optional custom headers with strict validation.
- Optional host permissions, granted only for the API origin you configure.
- HTTPS by default; HTTP and private-network endpoints require explicit opt-in.
- No translation history, no persistent translation content, no analytics.

## Privacy

Your selected text is sent directly to the API endpoint you configure. The
extension developer does not operate a backend or receive your translation
requests. The configured API provider may process or retain request data
according to its own policies.

The extension never:

- Persists translation history or translation content.
- Caches translation results.
- Collects browsing history or page content.
- Sends telemetry or analytics.
- Uploads diagnostics automatically.

Translation data exists only in memory for the duration of an active request
and is cleared when the translation session ends. Only non-content settings are
persisted: API Base URL, API key, model name, language preferences, translation
style, and UI/API configuration.

### API key storage

The API key is stored in the browser's local extension storage and is only read
by the background service worker. Content scripts and web pages never receive
it, and it is never written to logs. Browser extension storage is not a
hardware-backed vault; treat it as local, obfuscation-free storage on your own
device.

### Selection button and content scripts

To show the floating Translate button next to selected text, a lightweight
content script runs on `http://` and `https://` pages. It only observes the
geometry of your current selection and shows a button; it does not read the
selected text, store it, or transmit anything until you actually click
Translate. This is a deliberate tradeoff: it requires the extension to run on
every webpage you visit, unlike the context-menu and keyboard flows, which use
temporary `activeTab` access only.

## Supported integration

Only the OpenAI-compatible **Chat Completions** request/response format is
supported. ChatGPT Web, Gemini Web, and Anthropic-specific integrations are
intentionally not supported. Providers that expose an OpenAI-compatible API
usually work, but exact behavior varies by provider; compatibility limitations
should be tested against your own endpoint.

## Installation

### From source

Requirements: Node.js 20+ and npm.

```bash
npm ci
npm run dev          # start WXT dev mode (Chrome)
npm run dev:firefox  # start WXT dev mode (Firefox)
```

Then load the extension:

- Chrome/Edge: open `chrome://extensions`, enable Developer mode, choose
  "Load unpacked", and select the `.output/chrome-mv3` directory.
- Firefox: open `about:debugging#/runtime/this-firefox`, choose "Load Temporary
  Add-on", and select `.output/firefox-mv3/manifest.json`.

### Production builds

```bash
npm run build            # Chrome MV3
npm run build:firefox    # Firefox MV3
npm run zip              # packaged zip for Chrome
npm run zip:firefox      # packaged zip for Firefox
```

Build output is written to `.output/`.

## Configuration

Open the extension popup and click **Settings**, or open the options page.

1. Enter your **API Base URL** (for example `https://api.openai.com/v1`).
2. Enter your **API key**. It is stored locally and masked by default.
3. Enter or select a **model name**.
4. Save. The extension asks for host permission for that exact API origin.
5. Use **Test connection** to verify the endpoint without exposing the key.

### HTTP and private-network endpoints

HTTPS is required by default. To use an `http://` endpoint you must explicitly
enable **Allow Insecure HTTP** and accept the warning: API keys and request
content may be exposed to network observers. The status bar always labels HTTP
endpoints as insecure.

Localhost, loopback, link-local, and private-network destinations are rejected
by default. Enable **Allow localhost / private-network endpoints** only if you
know the endpoint is safe.

### Custom headers

Optional custom headers are validated before use. Security-sensitive headers
such as `Authorization`, `Content-Type`, `Host`, `Cookie`, and `User-Agent`
cannot be overridden, header values cannot contain control characters, and
duplicate headers are rejected.

## Permissions

The manifest requests the smallest practical permission set:

| Permission | Why |
| --- | --- |
| `activeTab` | Temporarily access the active tab after a context-menu click or keyboard shortcut. |
| `storage` | Store API settings and credentials locally. |
| `contextMenus` | Add the "Translate selection" item. |
| `commands` | Register the `Alt+Shift+T` keyboard shortcut. |
| `scripting` | Inject the translation window as a fallback when no content script is present. |

Host access is **optional** and requested only for the API origin you
configure. In addition, the manifest declares a content script for `http://*/*`
and `https://*/*` so the selection button can appear on pages. That content
script performs no network requests and reads nothing until the user clicks
Translate.

## Architecture

The codebase keeps these boundaries separate:

- `entrypoints/background.ts` — background service worker: message validation,
  credential handling, endpoint validation, permission checks, API requests,
  and cancellation state.
- `entrypoints/popup/` and `entrypoints/options/` — extension-page React UI.
- `entrypoints/content.ts` — the content script that shows the floating
  selection button and receives "show translation" commands.
- `src/content/injected-panel.ts` — the draggable result window, shared by the
  content script and the on-demand injection fallback.
- `src/core/` — pure modules for endpoint validation, custom-header validation,
  prompt construction, response parsing, settings storage, permissions, and the
  message protocol.
- `src/messaging/` — typed message client used by the UI.

The injected window never reads credentials, never makes network requests, and
never executes model output. It renders translated text as inert text.

## Development

```bash
npm run typecheck    # TypeScript strict type checking
npm run lint         # ESLint
npm run test         # Vitest unit + integration tests
npm run test:coverage
npm run test:e2e     # Playwright (requires `npx playwright install`)
```

The test suite covers endpoint validation, custom-header validation, prompt
injection defenses, response parsing, the message protocol, API client
behavior (redirects, HTTP errors, cancellation, oversized responses), settings
storage, permissions, background message handling, UI rendering, and XSS.

Translation-quality benchmarks live in
`benchmarks/translation-benchmark.json`.

### Continuous integration

GitHub Actions workflows run type checking, linting, unit and integration
tests, dependency auditing, CodeQL analysis, production builds for Chrome and
Firefox, and browser end-to-end tests. See `.github/workflows/`.

## Browser compatibility

The initial targets are Google Chrome, Microsoft Edge, and Mozilla Firefox.
Chrome and Firefox MV3 production builds are verified in CI. Extension behavior
differs across engines, so browser-specific testing is still recommended.

## Known limitations

- DNS-resolution SSRF checks are not possible inside a browser extension, so
  private-network detection is limited to literal IPs and well-known private
  hostnames (`localhost`, `*.local`, `*.internal`).
- Redirects are rejected entirely (`redirect: manual`), because following them
  could send credentials to a different origin. Providers that redirect chat
  completions requests will fail safely.
- Extension storage is not a hardware-backed secret vault.
- Prompt-injection defenses are mitigation, not a guarantee; the extension
  relies on capability isolation (the model has no access to credentials,
  files, or browser APIs).
- Emoji and tone preservation is requested in the translation instructions,
  but final output still depends on the configured model.

## License

[MIT](./LICENSE) — see [LICENSE](./LICENSE) for the full text.

## Release notes

See [CHANGELOG.md](./CHANGELOG.md).
