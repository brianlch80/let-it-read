import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Let It Read',
    short_name: 'Let It Read',
    description:
      'Privacy-first translation of selected text through your own OpenAI-compatible API.',
    permissions: ['activeTab', 'storage', 'contextMenus', 'commands', 'scripting'],
    optional_host_permissions: ['https://*/*', 'http://*/*'],
    commands: {
      'translate-selection': {
        suggested_key: { default: 'Alt+Shift+T' },
        description: 'Translate selected text',
      },
    },
    action: {
      default_title: 'Let It Read',
    },
    browser_specific_settings: {
      gecko: {
        id: 'let-it-read@example.org',
        strict_min_version: '128.0',
        data_collection_permissions: {
          required: ['none'],
        },
      },
    },
  },
});
