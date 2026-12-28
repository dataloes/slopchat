import type { Page } from '@playwright/test';
import { crc32, deflateSync } from 'node:zlib';
import { expect, optionsPage, PX, test } from './harness';

test('options page: re-encodes to a small PNG, rejects bad files, deletes, confirm-clears', async ({ ctx }) => {
  const o = await optionsPage(ctx);
  const big = await o.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 200; c.height = 100;
    const g = c.getContext('2d')!;
    g.fillStyle = 'red'; g.fillRect(0, 0, 200, 100);
    return c.toDataURL('image/png');
  });
  const png = Buffer.from(big.split(',')[1]!, 'base64');
  await o.setInputFiles('#file', { name: 'x.png', mimeType: 'image/png', buffer: png });
  await o.fill('#name', 'Bad Name');
  await o.click('button[type=submit]');
  await expect(o.locator('#msg')).toContainText('Rejected');
  await o.fill('#name', 'wide');
  await o.click('button[type=submit]');
  await expect(o.locator('#msg')).toHaveText('Imported.');
  const dims = await o.evaluate(async () => {
    const url = ((await (globalThis as any).chrome.storage.local.get('slopchat-custom'))['slopchat-custom'] as Record<string, string>).wide!;
    const im = new Image();
    im.src = url;
    await im.decode();
    return { url: url.slice(0, 22), w: im.naturalWidth, h: im.naturalHeight };
  });
  expect(dims).toEqual({ url: 'data:image/png;base64,', w: 64, h: 32 });
  // duplicate name, then a fake image (text with an image name) and an oversize file
  await o.setInputFiles('#file', { name: 'y.png', mimeType: 'image/png', buffer: png });
  await o.fill('#name', 'wide');
  await o.click('button[type=submit]');
  await expect(o.locator('#msg')).toContainText('already used');
  await o.setInputFiles('#file', { name: 'z.png', mimeType: 'image/png', buffer: Buffer.from('<svg onload=alert(1)>') });
  await o.fill('#name', 'fake');
  await o.click('button[type=submit]');
  await expect(o.locator('#msg')).toContainText('not a PNG, JPEG, GIF or WebP');
  await o.setInputFiles('#file', { name: 'big.png', mimeType: 'image/png', buffer: Buffer.concat([png, Buffer.alloc(300 * 1024)]) });
  await o.click('button[type=submit]');
  await expect(o.locator('#msg')).toContainText('larger than 256 KB');
  await expect(o.locator('#list img[alt="wide"]')).toBeVisible();
  // confirm inside the page, cancel keeps data, yes clears
  await o.click('#clear-packs');
  await expect(o.locator('#confirm')).toBeVisible();
  await o.click('#confirm-no');
  await expect(o.locator('#list img[alt="wide"]')).toBeVisible();
  await o.click('#clear-packs');
  await o.click('#confirm-yes');
  await expect(o.locator('#list img')).toHaveCount(0);
  await expect(o.locator('#msg')).toHaveText('Custom packs cleared.');
});

// One flat colour, 1-bit greyscale. A canvas cannot make this: its encoder gives over 256 KB at this size.
const flatPng = (side: number) => {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(side, 0);
  head.writeUInt32BE(side, 4);
  head[8] = 1;
  const rows = Buffer.alloc(side * (1 + side / 8));
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
};

const store =(o: Page, items: object) => o.evaluate((i) => (globalThis as any).chrome.storage.local.set(i), items);
const read = (o: Page, key: string) => o.evaluate(async (k) => (await (globalThis as any).chrome.storage.local.get(k))[k], key);

test('options page: honest copy, confirm hidden until asked, favourites cleared, focus on the message', async ({ ctx }) => {
  const o = await optionsPage(ctx);
  await expect(o.locator('#confirm-yes')).toBeHidden();
  await expect(o.locator('#confirm-no')).toBeHidden();
  await expect(o.locator('#clear-prefs')).toBeHidden();
  expect(await o.locator('body').textContent()).not.toMatch(/nothing (is|leaves)/i);
  // written by "another tab": the page follows
  await store(o, { 'slopchat-prefs': { recents: ['🎉'], favs: ['🦆'] } });
  await expect(o.locator('#favs')).toHaveText('🦆');
  await expect(o.locator('#recents')).toHaveText('🎉');
  await o.click('#clear-prefs');
  await expect(o.locator('#confirm-no')).toBeFocused();
  await o.keyboard.press('Escape');
  await expect(o.locator('#confirm')).toBeHidden();
  await expect(o.locator('#clear-prefs')).toBeFocused();
  await o.click('#clear-prefs');
  await o.click('#confirm-yes');
  await expect(o.locator('#msg')).toHaveText('Favourites and recents cleared.');
  await expect(o.locator('#msg')).toBeFocused();
  expect(await read(o, 'slopchat-prefs')).toBeUndefined();
  await expect(o.locator('#favs')).toHaveText('None yet.');
  await o.click('#clear-react');
  await o.click('#confirm-yes');
  await expect(o.locator('#msg')).toHaveText('There were no reactions to clear.');
  await store(o, { 'chatgpt:c:m': [{ reactionId: 'x', ts: 1, status: 'sent' }] });
  await o.click('#clear-react');
  await o.click('#confirm-yes');
  await expect(o.locator('#msg')).toHaveText('Cleared 1 reaction on this device. The messages are still in your chats.');
});

test('options page: rejects a 4096 pixel picture, deletes from favourites too, reports a refused save', async ({ ctx }) => {
  const o = await optionsPage(ctx);
  const png = flatPng(4096);
  expect(png.length).toBeLessThan(256 * 1024);
  await o.setInputFiles('#file', { name: 'h.png', mimeType: 'image/png', buffer: png });
  await o.fill('#name', 'huge');
  await o.click('#add button[type=submit]');
  await expect(o.locator('#msg')).toContainText('2048');

  await store(o, { 'slopchat-custom': { pixel: PX, dot: PX }, 'slopchat-prefs': { recents: [], favs: ['custom:pixel', '🎉'] } });
  await o.click('[aria-label="Delete pixel"]');
  await expect(o.locator('#confirm-text')).toHaveText('Delete :pixel:? Chats then show its name instead.');
  // a change from another tab redraws the list without losing the question
  await store(o, { 'slopchat-custom': { pixel: PX, dot: PX, more: PX } });
  await expect(o.locator('#list img')).toHaveCount(3);
  await expect(o.locator('#confirm-no')).toBeFocused();
  await o.click('#confirm-yes');
  await expect(o.locator('#msg')).toHaveText('Deleted :pixel:.');
  await expect(o.locator('#msg')).toBeFocused();
  expect((await read(o, 'slopchat-prefs')).favs).toEqual(['🎉']);

  await o.evaluate(() => {
    const g = globalThis as any;
    (g.browser ?? g.chrome).storage.local.set = () => Promise.reject(new Error('full'));
  });
  await o.click('[aria-label="Delete dot"]');
  await o.click('#confirm-yes');
  await expect(o.locator('#msg')).toHaveText('Your browser would not save this. Free some space, then try again.');
});
