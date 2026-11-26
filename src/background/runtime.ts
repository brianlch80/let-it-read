import type { AppSettings } from '../core/types';
import { validateEndpoint } from '../core/endpoint-validation';
import { validateCustomHeaders } from '../core/custom-headers';
import {
  translateText,
  testConnection,
  TranslationError,
} from '../core/api-client';
import type { SettingsStore } from '../core/settings-storage';
import type { PermissionsApi } from '../core/permissions';
import {
  hasOriginPermission,
  originPatternForUrl,
  removeOriginPermission,
  clearAllPermissions,
} from '../core/permissions';
import {
  parseClientMessage,
  type BackgroundResult,
  type ClientToBackgroundMessage,
  type EndpointStatus,
} from '../core/message-protocol';
import {
  translationPanelMain,
  readSelectionText,
} from '../content/injected-panel';

export const CONTEXT_MENU_ID = 'let-it-read-translate-selection';

export interface SenderInfo {
  id?: string;
  tab?: { id?: number };
}

export interface ScriptingApi {
  executeScript<T>(injection: {
    target: { tabId: number };
    func: (...args: never[]) => T | Promise<T>;
    args?: unknown[];
  }): Promise<{ result: T }[]>;
}

export interface TabsApi {
  query(queryInfo: {
    active: boolean;
    currentWindow: boolean;
  }): Promise<{ id?: number }[]>;
  sendMessage<Response>(tabId: number, message: unknown): Promise<Response>;
}

export interface ContextMenusApi {
  create(props: { id: string; title: string; contexts: string[] }): void;
  removeAll?(): Promise<void> | void;
}

export interface BackgroundDeps {
  storage: SettingsStore;
  permissions: PermissionsApi;
  scripting: ScriptingApi;
  tabs: TabsApi;
  contextMenus?: ContextMenusApi;
  runtimeId?: string;
  fetchImpl?: typeof fetch;
}

export interface ContextMenuInfo {
  menuItemId: string | number;
  selectionText?: string;
}

export interface TabInfo {
  id?: number;
}

export interface BackgroundRuntime {
  initialize(): Promise<void>;
  handleMessage(raw: unknown, sender: SenderInfo): Promise<BackgroundResult>;
  onContextMenuClicked(info: ContextMenuInfo, tab?: TabInfo): Promise<void>;
  onCommand(command: string): Promise<void>;
  dispose(): void;
}

export function createBackgroundRuntime(deps: BackgroundDeps): BackgroundRuntime {
  const runtimeId = deps.runtimeId ?? 'test-extension-id';
  const activeRequests = new Map<string, AbortController>();

  async function initialize(): Promise<void> {
    await deps.contextMenus?.removeAll?.();
    deps.contextMenus?.create({
      id: CONTEXT_MENU_ID,
      title: 'Translate selection',
      contexts: ['selection'],
    });
  }

  function dispose(): void {
    for (const controller of activeRequests.values()) {
      controller.abort();
    }
    activeRequests.clear();
  }

  function isTrustedSender(sender: SenderInfo): boolean {
    return sender.id === runtimeId;
  }

  async function translate(requestId: string, text: string): Promise<BackgroundResult> {
    const settings = await deps.storage.get();

    if (!settings.api.apiKey) {
      return {
        ok: false,
        code: 'API_KEY_MISSING',
        message: 'An API key has not been configured.',
        requestId,
      };
    }

    const endpoint = validateEndpoint(settings.api.baseUrl, {
      allowHttp: settings.api.allowInsecureHttp,
      allowPrivateNetwork: settings.api.allowPrivateNetwork,
    });
    if (!endpoint.valid) {
      return {
        ok: false,
        code: endpoint.errorCode ?? 'INVALID_ENDPOINT',
        message: endpoint.errorMessage ?? 'Invalid API endpoint.',
        requestId,
      };
    }
    if (!(await hasOriginPermission(deps.permissions, settings.api.baseUrl))) {
      return {
        ok: false,
        code: 'HOST_PERMISSION_MISSING',
        message:
          'Host permission for the configured API endpoint has not been granted. Open the settings page to grant it.',
        requestId,
      };
    }

    const controller = new AbortController();
    activeRequests.set(requestId, controller);
    try {
      const result = await translateText({
        text,
        settings,
        signal: controller.signal,
        fetchImpl: deps.fetchImpl,
      });
      return {
        ok: true,
        requestId,
        text: result.text,
        finishReason: result.finishReason,
      };
    } catch (err) {
      if (err instanceof TranslationError) {
        return { ok: false, code: err.code, message: err.message, requestId };
      }
      return {
        ok: false,
        code: 'UNKNOWN',
        message: 'Translation failed unexpectedly.',
        requestId,
      };
    } finally {
      activeRequests.delete(requestId);
    }
  }

  function cancel(requestId: string): BackgroundResult {
    activeRequests.get(requestId)?.abort();
    return { ok: true, requestId };
  }

  async function saveSettings(settings: AppSettings): Promise<BackgroundResult> {
    const endpoint = validateEndpoint(settings.api.baseUrl, {
      allowHttp: settings.api.allowInsecureHttp,
      allowPrivateNetwork: settings.api.allowPrivateNetwork,
    });
    if (!endpoint.valid) {
      return {
        ok: false,
        code: endpoint.errorCode ?? 'INVALID_ENDPOINT',
        message: endpoint.errorMessage ?? 'Invalid API endpoint.',
      };
    }
    if (!settings.api.model.trim()) {
      return { ok: false, code: 'INVALID_SETTINGS', message: 'A model name is required.' };
    }
    if (
      !Number.isFinite(settings.api.temperature) ||
      settings.api.temperature < 0 ||
      settings.api.temperature > 2
    ) {
      return {
        ok: false,
        code: 'INVALID_SETTINGS',
        message: 'Temperature must be between 0 and 2.',
      };
    }
    const headerResult = validateCustomHeaders(settings.api.customHeaders);
    if (!headerResult.valid) {
      return {
        ok: false,
        code: 'INVALID_SETTINGS',
        message: headerResult.errorMessage ?? 'Invalid custom headers.',
      };
    }

    const previous = await deps.storage.get();
    const apiKey =
      settings.api.apiKey.trim() === ''
        ? previous.api.apiKey
        : settings.api.apiKey.trim();

    const normalized: AppSettings = {
      ...settings,
      api: {
        ...settings.api,
        baseUrl: endpoint.normalizedUrl ?? settings.api.baseUrl,
        apiKey,
        model: settings.api.model.trim(),
        customHeaders: settings.api.customHeaders.map((header) => ({
          name: header.name.trim(),
          value: header.value,
        })),
      },
    };

    if (
      previous.api.baseUrl &&
      originPatternForUrl(previous.api.baseUrl) !==
        originPatternForUrl(normalized.api.baseUrl)
    ) {
      await removeOriginPermission(deps.permissions, previous.api.baseUrl);
    }

    await deps.storage.save(normalized);
    return { ok: true, message: 'Settings saved.' };
  }

  async function runConnectionTest(): Promise<BackgroundResult> {
    const settings = await deps.storage.get();
    const endpoint = validateEndpoint(settings.api.baseUrl, {
      allowHttp: settings.api.allowInsecureHttp,
      allowPrivateNetwork: settings.api.allowPrivateNetwork,
    });
    if (!endpoint.valid) {
      return {
        ok: false,
        code: endpoint.errorCode ?? 'INVALID_ENDPOINT',
        message: endpoint.errorMessage ?? 'Invalid API endpoint.',
      };
    }
    if (!(await hasOriginPermission(deps.permissions, settings.api.baseUrl))) {
      return {
        ok: false,
        code: 'HOST_PERMISSION_MISSING',
        message: 'Grant host permission for the API endpoint before testing.',
      };
    }

    const controller = new AbortController();
    const result = await testConnection({
      settings,
      signal: controller.signal,
      fetchImpl: deps.fetchImpl,
    });
    if (result.ok) {
      return { ok: true, message: result.message };
    }
    return { ok: false, code: 'CONNECTION_TEST_FAILED', message: result.message };
  }

  async function getStatus(): Promise<EndpointStatus> {
    const settings = await deps.storage.get();
    const endpoint = validateEndpoint(settings.api.baseUrl, {
      allowHttp: settings.api.allowInsecureHttp,
      allowPrivateNetwork: settings.api.allowPrivateNetwork,
    });
    const permissionGranted = endpoint.valid
      ? await hasOriginPermission(deps.permissions, settings.api.baseUrl)
      : false;
    const insecureHttp = endpoint.valid
      ? endpoint.normalizedUrl!.toLowerCase().startsWith('http://')
      : settings.api.baseUrl.trim().toLowerCase().startsWith('http://');

    return {
      configured: settings.api.apiKey.length > 0 && settings.api.model.length > 0,
      baseUrl: settings.api.baseUrl,
      model: settings.api.model,
      endpointValid: endpoint.valid,
      permissionGranted,
      insecureHttp,
    };
  }

  async function clearSettings(): Promise<void> {
    await deps.storage.clear();
    await clearAllPermissions(deps.permissions);
  }

  async function deleteApiKey(): Promise<void> {
    const settings = await deps.storage.get();
    await deps.storage.save({
      ...settings,
      api: { ...settings.api, apiKey: '' },
    });
  }

  async function handleMessage(
    raw: unknown,
    sender: SenderInfo,
  ): Promise<BackgroundResult> {
    const parsed = parseClientMessage(raw);
    if (!parsed.ok) {
      return { ok: false, code: 'INVALID_MESSAGE', message: parsed.message };
    }
    if (!isTrustedSender(sender)) {
      return {
        ok: false,
        code: 'UNAUTHORIZED_SENDER',
        message: 'The message sender is not authorized.',
      };
    }

    const message: ClientToBackgroundMessage = parsed.message;
    switch (message.type) {
      case 'TRANSLATE_SELECTION':
      case 'TRANSLATE_TEXT':
        return translate(message.requestId, message.text);
      case 'CANCEL_TRANSLATION':
        return cancel(message.requestId);
      case 'GET_SETTINGS':
        return {
          ok: true,
          settings: redactApiKey(await deps.storage.get()),
        };
      case 'SAVE_SETTINGS':
        return saveSettings(message.settings);
      case 'TEST_CONNECTION':
        return runConnectionTest();
      case 'CLEAR_SETTINGS':
        await clearSettings();
        return { ok: true, message: 'All local settings and permissions were cleared.' };
      case 'DELETE_API_KEY':
        await deleteApiKey();
        return { ok: true, message: 'API key deleted.' };
      case 'GET_STATUS':
        return { ok: true, status: await getStatus() };
    }
  }

  async function injectPanel(tabId: number, text: string): Promise<void> {
    await deps.scripting.executeScript({
      target: { tabId },
      func: translationPanelMain,
      args: [text],
    });
  }

  async function showPanelInTab(tabId: number, text: string): Promise<void> {
    try {
      await deps.tabs.sendMessage(tabId, { type: 'SHOW_TRANSLATION', text });
    } catch {
      await injectPanel(tabId, text);
    }
  }

  async function onContextMenuClicked(
    info: ContextMenuInfo,
    tab?: TabInfo,
  ): Promise<void> {
    if (info.menuItemId !== CONTEXT_MENU_ID || tab?.id == null) return;
    const text = (info.selectionText ?? '').trim();
    if (!text) return;
    await showPanelInTab(tab.id, text);
  }

  async function onCommand(command: string): Promise<void> {
    if (command !== 'translate-selection') return;
    const [tab] = await deps.tabs.query({ active: true, currentWindow: true });
    if (tab?.id == null) return;

    const results = await deps.scripting.executeScript({
      target: { tabId: tab.id },
      func: readSelectionText,
      args: [],
    });
    const text = String(results[0]?.result ?? '').trim();
    if (!text) return;
    await showPanelInTab(tab.id, text);
  }

  return {
    initialize,
    handleMessage,
    onContextMenuClicked,
    onCommand,
    dispose,
  };
}

function redactApiKey(settings: AppSettings): AppSettings {
  return {
    ...settings,
    api: { ...settings.api, apiKey: '' },
  };
}
