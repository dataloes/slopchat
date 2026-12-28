import type { Page } from '@playwright/test';
import { BASE, expect, extId, PX, test } from './harness';

test('no request leaves the fixture origin or the extension origin while the extension acts', async ({ ctx }) => {
  // The extension id is read off chrome://extensions before recording starts (that page is the browser's, not ours).
  const id = await extId(ctx);

  const seen: string[] = [];
  const sockets: string[] = [];
  const watch = (p: Page) => p.on('websocket', (w) => sockets.push(w.url()));
  ctx.on('page', watch);
  ctx.on('request', (r) => seen.push(r.url()));

  // options page: import a custom image, then list it
  const o = await ctx.newPage();
  await o.goto(`chrome-extension://${id}/options.html`);
  await o.evaluate(() => (globalThis as any).chrome.storage.local.set({ 'slopchat-custom': {} }));
  const png = Buffer.from(PX.split(',')[1]!, 'base64');
  await o.setInputFiles('#file', { name: 'x.png', mimeType: 'image/png', buffer: png });
  await o.fill('#name', 'pixel');
  await o.click('button[type=submit]');
  await expect(o.locator('#msg')).toHaveText('Imported.');

  // chat page: shortcodes, assistant line, picker with its emoji data, pick (send through the fixture composer), badge
  const seed = [
    { role: 'user', id: 'u0', text: 'Hi' },
    { role: 'assistant', id: 'a1', html: '<p>ok :facepalm: and :pixel:</p><p>[slopchat-react: 👍 | to: last]</p>' },
  ];
  const page = await ctx.newPage();
  await page.goto(`${BASE}/?c=priv1&seed=${encodeURIComponent(JSON.stringify(seed))}`);
  await expect(page.locator('[data-slopchat-glyphs] .code')).toHaveCount(2);
  await page.waitForTimeout(1000); // a send is refused while the transcript just changed
  await page.getByRole('button', { name: /^React to “/ }).click();
  await page.getByRole('button', { name: 'More emoji' }).click();
  await page.getByRole('searchbox').fill('rocket');
  await page.locator('.grid').getByRole('button', { name: 'React with rocket', exact: true }).click();
  await expect(page.locator('[data-slopchat-badges] .badge').first()).toBeVisible();
  await expect(page.locator('.msg.user').last()).toBeHidden();
  await page.reload();
  await expect(page.locator('[data-slopchat-badges] .badge').first()).toBeVisible();

  expect(seen.length).toBeGreaterThan(3); // the recorder saw real traffic
  const stray = seen.filter((u) => {
    if (/^(data|blob|about):/.test(u)) return false;
    return !u.startsWith(`${BASE}/`) && !u.startsWith(`chrome-extension://${id}/`);
  });
  expect(stray).toEqual([]);
  expect(sockets).toEqual([]);
});
