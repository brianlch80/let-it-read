import { test, expect, chromium, type BrowserContext, type Page } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

interface ExtensionInstance {
  context: BrowserContext;
  page: Page;
  extensionId: string;
}

async function launchExtension(): Promise<ExtensionInstance> {
  const extensionPath = path.join(repoRoot, '.output', 'chrome-mv3');
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ],
  });

  let worker = context.serviceWorkers()[0];
  if (!worker) {
    worker = await context.waitForEvent('serviceworker');
  }
  const extensionId = new URL(worker.url()).host;
  const page = await context.newPage();
  return { context, page, extensionId };
}

test.describe('extension surface', () => {
  let instance: ExtensionInstance;

  test.beforeAll(async () => {
    instance = await launchExtension();
  });

  test.afterAll(async () => {
    await instance.context.close();
  });

  test('popup renders the translation form and privacy note', async () => {
    await instance.page.goto(
      `chrome-extension://${instance.extensionId}/popup.html`,
    );
    await expect(instance.page.getByText('Let It Read').first()).toBeVisible();
    await expect(instance.page.getByRole('button', { name: 'Translate' })).toBeVisible();
    await expect(
      instance.page.getByText(/Your selected text is sent directly/i),
    ).toBeVisible();
  });

  test('options page renders API settings and the clear-settings control', async () => {
    await instance.page.goto(
      `chrome-extension://${instance.extensionId}/options.html`,
    );
    await expect(instance.page.getByText('API settings')).toBeVisible();
    await expect(
      instance.page.getByRole('button', { name: 'Clear All Local Settings' }),
    ).toBeVisible();
  });

  test('makes no external requests on startup', async () => {
    const externalRequests: string[] = [];
    instance.context.on('request', (request) => {
      const url = request.url();
      if (url.startsWith('http://') || url.startsWith('https://')) {
        externalRequests.push(url);
      }
    });
    await instance.page.goto(
      `chrome-extension://${instance.extensionId}/popup.html`,
    );
    await expect(instance.page.getByText('Let It Read').first()).toBeVisible();
    expect(externalRequests).toEqual([]);
  });
});
