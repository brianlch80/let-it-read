import { defineBackground } from 'wxt/utils/define-background';
import { browser } from 'wxt/browser';
import { createSettingsStore } from '../src/core/settings-storage';
import type {
  ScriptingApi,
  TabsApi,
  ContextMenusApi,
  SenderInfo,
  ContextMenuInfo,
  TabInfo,
} from '../src/background/runtime';
import { createBackgroundRuntime } from '../src/background/runtime';
import type { PermissionsApi } from '../src/core/permissions';
import type { StorageAreaLike } from '../src/core/settings-storage';

export default defineBackground(() => {
  const runtime = createBackgroundRuntime({
    storage: createSettingsStore(browser.storage.local as StorageAreaLike),
    permissions: browser.permissions as PermissionsApi,
    scripting: browser.scripting as ScriptingApi,
    tabs: browser.tabs as TabsApi,
    contextMenus: browser.contextMenus as ContextMenusApi,
    runtimeId: browser.runtime.id,
  });

  void runtime.initialize();
  browser.runtime.onInstalled.addListener(() => {
    void runtime.initialize();
  });
  browser.runtime.onStartup.addListener(() => {
    void runtime.initialize();
  });

  browser.runtime.onMessage.addListener(
    (message: unknown, sender: SenderInfo, sendResponse: (result: unknown) => void) => {
      runtime
        .handleMessage(message, sender)
        .then(sendResponse)
        .catch(() => {
          sendResponse({
            ok: false,
            code: 'INTERNAL',
            message: 'An internal error occurred.',
          });
        });
      return true;
    },
  );

  browser.contextMenus.onClicked.addListener(
    (info: ContextMenuInfo, tab?: TabInfo) => {
      void runtime.onContextMenuClicked(info, tab);
    },
  );

  browser.commands.onCommand.addListener((command: string) => {
    void runtime.onCommand(command);
  });
});
