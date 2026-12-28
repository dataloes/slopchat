// Shared browser-test launch: throwaway profile, own context per test, private debug port, runs under xvfb-run.
import { chromium, test as base, type BrowserContext, type Page } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export { expect } from '@playwright/test';

export const BASE = `http://localhost:${process.env.E2E_PORT ?? '4173'}`;
export const PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==';

const ext = path.resolve('.output-e2e/chrome-mv3');

export const test = base.extend<{ ctx: BrowserContext; page: Page }>({
  ctx: async ({}, use) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'slopchat-e2e-'));
    const ctx = await chromium.launchPersistentContext(dir, {
      headless: false, // under xvfb-run, never on the real desktop
      args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--remote-debugging-port=0'],
    });
    await use(ctx);
    await ctx.close();
    rmSync(dir, { recursive: true });
  },
  page: async ({ ctx }, use) => use(await ctx.newPage()),
});

// No background script, so no service worker: read the id off the extensions page.
export const extId = async (ctx: BrowserContext) => {
  const p = await ctx.newPage();
  await p.goto('chrome://extensions');
  const id = await p.evaluate(() => (document.querySelector('extensions-manager') as any).shadowRoot.querySelector('extensions-item-list').shadowRoot.querySelector('extensions-item').id as string);
  await p.close();
  return id;
};
export const optionsPage = async (ctx: BrowserContext) => {
  const p = await ctx.newPage();
  await p.goto(`chrome-extension://${await extId(ctx)}/options.html`);
  return p;
};
export const seedCustom = async (ctx: BrowserContext, name: string) => {
  const p = await optionsPage(ctx);
  await p.evaluate(([n, u]) => (globalThis as any).chrome.storage.local.set({ 'slopchat-custom': { [n!]: u } }), [name, PX]);
  await p.close();
};
