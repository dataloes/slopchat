// Chat pages that fight back: the real ChatGPT and Claude adapters against fixtures/lookalike.html, answered locally.
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from './harness';

const HTML = readFileSync('fixtures/lookalike.html', 'utf8');
const SITES = [
  { name: 'chatgpt', base: 'https://chatgpt.com/c/', user: '[data-user-message-bubble]', reply: '[data-chatgpt-selection-message-id]' },
  { name: 'claude', base: 'https://claude.ai/chat/', user: '[data-testid="user-message"]', reply: '[data-testid="assistant-message"] .standard-markdown' },
];
type Site = (typeof SITES)[number];
type Turn = { role: 'user' | 'assistant'; id: string; html: string };
declare const T: any; // the fixture's control object, documented in lookalike.html

const u = (id: string, html: string): Turn => ({ role: 'user', id, html });
const a = (id: string, html: string): Turn => ({ role: 'assistant', id, html });
const CHAT = [u('k1', '<p>Name a small bird.</p>'), a('k1-reply', '<p>A wren.</p>'), u('k2', '<p>And a big one?</p>'), a('k2-reply', '<p>An albatross.</p>')];
const many = (n: number) => Array.from({ length: n }, (_, i) => [u(`m${i}`, `<p>Question ${i}?</p>`), a(`m${i}-reply`, `<p>Answer ${i}.</p>`)]).flat();

const route = async (ctx: BrowserContext) => {
  await ctx.route('**/*', (r) => r.abort());
  for (const host of ['chatgpt.com', 'claude.ai']) await ctx.route(`https://${host}/**`, (r) => r.fulfill({ contentType: 'text/html', body: HTML }));
};
test.beforeEach(({ ctx }) => route(ctx));

// Errors of the page and of the content script both count.
const pageErrors = new WeakMap<Page, string[]>();
async function open(page: Page, s: Site, turns: Turn[] | null = CHAT, chat = 'alpha') {
  if (!pageErrors.has(page)) {
    const seen: string[] = [];
    pageErrors.set(page, seen);
    page.on('pageerror', (e) => seen.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') seen.push(m.text()); });
  }
  await page.goto(s.base + chat);
  if (turns) await page.evaluate((t) => T.seed(t), turns);
  // The entry shows the extension is at work: on a busy machine it starts late.
  if (!turns || turns.some((t) => t.role === 'assistant')) await expect(page.getByRole('button', { name: /^React to “/ }).first()).toBeVisible();
  await page.waitForTimeout(1000); // a send is refused while the transcript just changed
}

const state = (page: Page) => page.evaluate(() => ({ sent: T.sent as { conv: string; text: string }[], draft: T.draft() as string, errors: T.errors as string[] }));
async function expectState(page: Page, sent: number, draft: string | RegExp = '') {
  await expect.poll(async () => (await state(page)).sent.length).toBe(sent);
  const now = await state(page);
  if (typeof draft === 'string') expect(now.draft).toBe(draft);
  else expect(now.draft).toMatch(draft);
  expect(now.errors).toEqual([]);
  expect(pageErrors.get(page)).toEqual([]);
}

const entry = (page: Page, opening: string) => page.getByRole('button', { name: `React to “${opening}”`, exact: true });
const quick = (page: Page, name = 'thumbs up') => page.locator('.quick').getByRole('button', { name: `React with ${name}` });
const react = async (page: Page, name = 'thumbs up', opening = 'An albatross.') => {
  await entry(page, opening).click();
  await quick(page, name).click();
};
const badges = (page: Page) => page.locator('[data-slopchat-badges] .badge');
const said = (page: Page) => page.locator('[data-slopchat-message] .card');
const dialog = (page: Page) => page.locator('[data-slopchat-picker] .surface');
const chips = (page: Page) => page.locator('[data-slopchat-glyphs] .code');
const editor = (page: Page) => page.locator(':is(form,fieldset) > .ProseMirror');
const YOURS = 'You reacted with 👍, sent';

// Which reply each badge sits under, and what of the chat site's is hidden.
const placed = (page: Page) => page.evaluate(() => ({
  badged: [...document.querySelectorAll('[data-slopchat-row]')].flatMap((row) => {
    const n = row.shadowRoot!.querySelector('[data-slopchat-badges]')?.shadowRoot!.querySelectorAll('.badge').length ?? 0;
    let by = row.previousElementSibling;
    while (by?.getAttributeNames().some((x) => x.startsWith('data-slopchat-'))) by = by.previousElementSibling;
    return n ? [by!.textContent] : [];
  }),
  hidden: [...document.querySelectorAll('[data-slopchat-hidden]')].map((e) => e.textContent!),
}));

for (const s of SITES) {
  test.describe(s.name, () => {
    test('react, reply comes, reload', async ({ page }) => {
      await open(page, s);
      await react(page);
      await expect(badges(page)).toHaveAccessibleName(YOURS);
      await page.evaluate(() => T.stream('thanks', ['Glad ', 'you liked it.']));
      await expect(page.locator(s.reply).last()).toHaveText('Glad you liked it.');
      await expect(page.locator(s.user).last()).toBeHidden();
      await expectState(page, 1);
      await page.reload();
      await expect(badges(page)).toHaveAccessibleName(YOURS);
      await expect(page.locator(s.user)).toHaveCount(3);
      await expect(page.locator(s.user).last()).toBeHidden();
      await expectState(page, 0);
    });

    for (const [what, arrange, left] of [
      ['a file attached', () => T.attach('notes.txt'), '[data-testid="file-attachment"]'],
      ['a file still uploading', () => T.attach('notes.txt', true), '[data-testid="file-attachment"]'],
      ['a quote waiting', () => T.quote('A wren.'), '[data-composer-quote]'],
    ] as const) {
      test(`${what}: refused`, async ({ page }) => {
        await open(page, s);
        await page.evaluate(arrange);
        await react(page);
        await expect(said(page)).toContainText('is waiting in the message box');
        await expect(page.locator(left)).toHaveCount(1);
        await expect(badges(page)).toHaveCount(0);
        await expectState(page, 0);
      });
    }

    test('Send appears late and the person types meanwhile', async ({ page }) => {
      await open(page, s);
      await page.evaluate(() => T.set({ sendDelay: 1000 }));
      await react(page);
      await expect.poll(async () => (await state(page)).draft).toContain('⟦slopchat:');
      await editor(page).click();
      await page.keyboard.press('Control+End');
      await page.keyboard.type(' my own words');
      await expect(said(page)).toContainText('the text in the message box changed');
      await page.waitForTimeout(1500);
      await expect(badges(page)).toHaveCount(0);
      await expectState(page, 0, /my own words/);
    });

    test('Send appears late and the person switches chat', async ({ page }) => {
      await open(page, s);
      await page.evaluate(() => T.set({ sendDelay: 1000 }));
      await react(page);
      await expect.poll(async () => (await state(page)).draft).toContain('⟦slopchat:'); // written, waiting for Send
      await page.evaluate(() => T.go('beta'));
      await expect(said(page)).toContainText('Not sent');
      await expectState(page, 0);
      await editor(page).click();
      await page.keyboard.type('a draft over here');
      await page.waitForTimeout(1500);
      await expectState(page, 0, 'a draft over here');
      await page.evaluate(() => T.go('alpha'));
      await expect(page.locator(s.user)).toHaveCount(2);
      await expect(badges(page)).toHaveCount(0);
    });

    test('Send replaced by a new button: not clicked', async ({ page }) => {
      await open(page, s);
      await page.evaluate(() => T.set({ replaceSend: true }));
      await react(page);
      await expect(said(page)).toContainText('the page changed its Send button');
      await expect(badges(page)).toHaveCount(0);
      await expectState(page, 0);
    });

    test('Send does nothing: given up, box empty, next reaction works', async ({ page }) => {
      await open(page, s);
      await page.evaluate(() => T.set({ deadSend: true }));
      await react(page);
      await expect(badges(page)).toHaveAccessibleName('You reacted with 👍, not confirmed', { timeout: 15_000 });
      await expectState(page, 0);
      await page.evaluate(() => T.set({ deadSend: false }));
      await react(page, 'red heart');
      await expect(page.getByRole('button', { name: 'You reacted with ❤️, sent' })).toBeVisible();
      await expectState(page, 1);
    });

    test('message shows up after 12 s', async ({ page }) => {
      await open(page, s);
      await page.evaluate(() => T.set({ echoDelay: 12_000 }));
      await react(page);
      await expect(badges(page)).toHaveAccessibleName('You reacted with 👍, not confirmed', { timeout: 11_500 });
      await react(page);
      await expect(said(page)).toContainText('is not confirmed');
      await expectState(page, 1);
      await expect(badges(page)).toHaveAccessibleName(YOURS, { timeout: 5_000 });
      await expect(page.locator(s.user).last()).toBeHidden();
      await expectState(page, 1);
    });

    test('a second editor in a panel is never typed into', async ({ page }) => {
      await open(page, s);
      await page.evaluate(() => T.secondEditor('panel'));
      await page.waitForTimeout(1000);
      await react(page);
      await expect(said(page)).toContainText('more than one message box');
      await expect(page.locator('aside .ProseMirror')).toHaveText('Side panel notes');
      await expectState(page, 0);
    });

    test('an edit box in a message is never typed into', async ({ page }) => {
      await open(page, s);
      await page.evaluate(() => T.secondEditor('edit'));
      const box = page.locator('#list .ProseMirror');
      const before = await box.textContent();
      await page.waitForTimeout(1000);
      await react(page);
      await expect(badges(page)).toHaveAccessibleName(YOURS);
      await expect(box).toHaveText(before!);
      await expectState(page, 1);
    });

    test('double click: one message', async ({ page }) => {
      await open(page, s);
      await entry(page, 'An albatross.').click();
      await quick(page).dblclick();
      await expect(badges(page)).toHaveAccessibleName(YOURS);
      await page.waitForTimeout(500);
      await expectState(page, 1);
    });

    test('two tabs picking the same: one message', async ({ ctx, page }) => {
      await open(page, s);
      const other = await ctx.newPage();
      await open(other, s, null);
      await entry(other, 'An albatross.').click();
      await page.bringToFront();
      await entry(page, 'An albatross.').click();
      await quick(page).click();
      await other.bringToFront();
      await quick(other).click();
      await expect(badges(page)).toHaveAccessibleName(YOURS);
      await other.waitForTimeout(1000);
      const [one, two] = [await state(page), await state(other)];
      expect(one.sent.length + two.sent.length).toBe(1);
      expect([one.draft, two.draft, ...one.errors, ...two.errors]).toEqual(['', '']);
      expect([...pageErrors.get(page)!, ...pageErrors.get(other)!]).toEqual([]);
    });

    test('picker open, then the chat, the scroll or the hovered reply changes', async ({ page }) => {
      await open(page, s, many(30));
      await entry(page, 'Answer 29.').click();
      await expect(dialog(page)).toHaveCount(1);
      await page.evaluate(() => T.go('beta'));
      await expect(dialog(page)).toHaveCount(0);
      await page.evaluate(() => T.go('alpha'));
      await page.waitForTimeout(1000);

      await entry(page, 'Answer 29.').click();
      await expect(dialog(page)).toHaveCount(1);
      await page.mouse.wheel(0, -600);
      await expect(dialog(page)).toHaveCount(0);

      await entry(page, 'Answer 20.').click();
      await expect(dialog(page)).toHaveAccessibleName('React to “Answer 20.”');
      await entry(page, 'Answer 18.').hover();
      await page.waitForTimeout(500); // the mouse passing over another reply picks nothing
      await expect(badges(page)).toHaveCount(0);
      await expectState(page, 0);
    });

    test('streamed reply: text whole, glyph and badge once it ends', async ({ page }) => {
      await open(page, s, [u('k1', '<p>Cheer me up.</p>'), a('k1-reply', '<p><strong>bold</strong> **bold** :tada: party</p><p>[</p>')]);
      await page.evaluate(() => T.stream('k1-reply', ['slopchat-', 'react: 👍', ' | to: ', 'last]']));
      await expect(page.locator(s.reply)).toHaveText('bold **bold** :tada: party[slopchat-react: 👍 | to: last]');
      await expect(chips(page)).toHaveText(['🎉']);
      await expect(badges(page)).toHaveAccessibleName('The assistant reacted with 👍');
      await expect(page.locator(`${s.reply} p`).last()).toBeHidden();
      await expectState(page, 0);
    });

    test('redraw, reused rows, unload, restore, dropped ids', async ({ page }) => {
      await open(page, s);
      await react(page, 'thumbs up', 'A wren.');
      await expect(badges(page)).toHaveAccessibleName(YOURS);
      const sound = async () => {
        await page.waitForTimeout(300);
        const now = await placed(page);
        for (const text of now.badged) expect(text).toMatch(/A wren\./);
        for (const text of now.hidden) expect(text).toContain('⟦slopchat:');
        await expectState(page, 1);
      };
      for (const reuseRows of [false, true]) {
        await page.evaluate((v) => T.set({ reuseRows: v }), reuseRows);
        for (const step of [() => T.redraw(), () => T.unload(2), () => T.redraw(), () => T.restore(), () => T.unload(4), () => T.restore()]) {
          await page.evaluate(step);
          await sound();
        }
      }
      await expect(badges(page)).toHaveAccessibleName(YOURS);
      await expect(page.locator(s.user).last()).toBeHidden();
      await page.evaluate(() => T.set({ reuseRows: false, dropIds: true }));
      await sound();
      await page.evaluate(() => T.redraw());
      await sound();
    });

    test('a pasted copy of a reaction message, or a question about one, stays visible', async ({ page }) => {
      await open(page, s);
      await react(page);
      await expect(badges(page)).toHaveAccessibleName(YOURS);
      const copy = (await state(page)).sent[0]!.text;
      const say = async (text: string) => {
        await editor(page).evaluate((e, t) => {
          const dt = new DataTransfer();
          dt.setData('text/plain', t);
          (e as HTMLElement).focus();
          e.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
        }, text);
        await page.locator('button[data-send]').click();
      };
      await say(copy);
      await say(`What does this mean?\n${copy}`);
      await expect(page.locator(s.user)).toHaveCount(5);
      const check = async () => {
        await page.waitForTimeout(500);
        await expect(page.locator(s.user).nth(2)).toBeHidden();
        await expect(page.locator(s.user).nth(3)).toBeVisible();
        await expect(page.locator(s.user).nth(4)).toBeVisible();
      };
      await check();
      await expectState(page, 3);
      await page.reload();
      await check();
      await expectState(page, 0);
    });

    for (const [how, newId] of [['a new id', 'k2-again'], ['the same id', 'k2-reply']] as const) {
      test(`regenerated reply with ${how}: no stale assistant badge`, async ({ page }) => {
        await open(page, s, [...CHAT.slice(0, 3), a('k2-reply', '<p>Big.</p><p>[slopchat-react: 👀 | to: last]</p>')]);
        await expect(badges(page)).toHaveAccessibleName('The assistant reacted with 👀');
        await page.evaluate((id) => T.regenerate('k2-reply', '<p>Huge.</p><p>No reaction.</p>', id), newId);
        await expect(badges(page)).toHaveCount(0);
        await expect(page.locator(`${s.reply} p`).last()).toBeVisible();
        await page.reload();
        await page.waitForTimeout(1500);
        await expect(badges(page)).toHaveCount(0);
        await expectState(page, 0);
      });
    }

    for (const [what, from, to, want] of [
      ['caret mid-word', 3, 3, 'hel :rocket: lo world again'],
      ['a selection', 6, 11, 'hello world :rocket: again'],
    ] as const) {
      test(`insert into the rich editor, async paste, ${what}`, async ({ page }) => {
        await open(page, s);
        await page.evaluate(() => T.set({ asyncPaste: true }));
        // The fixture's own paste appends a line; a real rich editor pastes at the caret, so stand in for one.
        await page.evaluate(() => addEventListener('paste', (e) => {
          e.preventDefault();
          e.stopImmediatePropagation();
          const text = e.clipboardData!.getData('text/plain');
          setTimeout(() => document.execCommand('insertText', false, text));
        }, true));
        await editor(page).click();
        await page.keyboard.type('hello world again');
        await editor(page).evaluate((e, [x, y]) => {
          const node = e.querySelector('p')!.firstChild!;
          getSelection()!.setBaseAndExtent(node, x!, node, y!);
        }, [from, to]);
        await page.keyboard.press('Control+;');
        await page.getByRole('searchbox', { name: 'Search emoji' }).fill('rocket');
        await page.locator('.grid').getByRole('button', { name: 'Insert rocket', exact: true }).click();
        await page.waitForTimeout(300);
        await expectState(page, 0, want);
      });
    }

    test('Ctrl+Shift+; opens the insert picker', async ({ ctx, page }) => {
      await open(page, s);
      await editor(page).click();
      const cdp = await ctx.newCDPSession(page);
      const key = { key: ';', code: 'Semicolon', windowsVirtualKeyCode: 186, modifiers: 2 | 8 };
      await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
      await expect(page.getByRole('searchbox', { name: 'Search emoji' })).toBeFocused();
      await expectState(page, 0);
    });

    test('touch, 390 px: react and remove by tap', async () => {
      const dir = mkdtempSync(path.join(os.tmpdir(), 'slopchat-e2e-'));
      const ext = path.resolve('.output-e2e/chrome-mv3');
      const ctx = await chromium.launchPersistentContext(dir, {
        headless: false, // under xvfb-run, never on the real desktop
        hasTouch: true,
        viewport: { width: 390, height: 800 },
        args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--remote-debugging-port=0'],
      });
      try {
        await route(ctx);
        const page = await ctx.newPage();
        await open(page, s);
        await entry(page, 'An albatross.').tap();
        await quick(page).tap();
        await expect(badges(page)).toHaveAccessibleName(YOURS);
        await badges(page).tap();
        await page.getByRole('button', { name: 'Remove badge' }).tap();
        await expect(badges(page)).toHaveCount(0);
        await expectState(page, 1);
      } finally {
        await ctx.close();
        rmSync(dir, { recursive: true });
      }
    });

    test('400 turns and 200 streamed pieces end like a short chat', async ({ page }) => {
      const pieces = [...Array.from({ length: 199 }, (_, i) => `word${i} `), ':tada:\n[slopchat-react: 👍 | to: last]'];
      const run = async (turns: Turn[], chat: string) => {
        await open(page, s, turns, chat);
        const start = Date.now();
        await page.evaluate((p) => T.stream('new-reply', p), pieces);
        await expect(badges(page)).toHaveAccessibleName('The assistant reacted with 👍', { timeout: 60_000 });
        await expect(chips(page)).toHaveText(['🎉']);
        const ms = Date.now() - start;
        await expect(page.locator(s.reply).last()).toHaveText(pieces.join(''));
        expect((await placed(page)).hidden).toEqual([]); // a line sharing a paragraph stays visible
        await expectState(page, 0);
        return ms;
      };
      const short = await run(CHAT.slice(0, 1), 'short');
      const long = await run(many(200), 'long');
      console.log(`${s.name}: stream to badge ${short} ms short, ${long} ms with 400 turns, added ${long - short} ms`);
    });
  });
}

test('claude: Send labelled in another language is given up cleanly', async ({ page }) => {
  const s = SITES[1]!;
  await open(page, s);
  await page.evaluate(() => T.set({ sendLabel: 'Envoyer le message' }));
  await react(page);
  await expect(said(page)).toContainText('the Send button never got ready', { timeout: 10_000 });
  await expect(badges(page)).toHaveCount(0);
  await expectState(page, 0);
});
