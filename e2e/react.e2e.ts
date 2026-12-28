import type { Page } from '@playwright/test';
import { BASE, expect, optionsPage, seedCustom, test } from './harness';

const url = (c: string) => `${BASE}/?c=${c}`;
const seeded = (c: string, msgs: object[]) => `${url(c)}&seed=${encodeURIComponent(JSON.stringify(msgs))}`;
const entry = (page: Page) => page.getByRole('button', { name: /^React to “/ }).first();
const quick = (page: Page, name: string) => page.locator('.quick').getByRole('button', { name: `React with ${name}` });
const cell = (page: Page, name: string) => page.locator('.grid').getByRole('button', { name, exact: true });
const badges = (page: Page) => page.locator('[data-slopchat-badges] .badge');
const said = (page: Page) => page.locator('[data-slopchat-message] .card');
const sent = (page: Page) => page.locator('.msg.user');
// A send is refused while the transcript changed within the last 800 ms: wait that out, as a person would.
const open = async (page: Page, to: string) => {
  await page.goto(to);
  await page.waitForTimeout(1000);
};
const react = async (page: Page, name: string) => {
  await entry(page).click();
  await quick(page, name).click();
};
const more = async (page: Page) => {
  await entry(page).click();
  await page.getByRole('button', { name: 'More emoji' }).click();
  await expect(page.getByRole('searchbox', { name: 'Search emoji' })).toBeFocused();
};

test('pick, send, hide the turn, badge, reveal, persists on reload', async ({ page }) => {
  await open(page, url('t1'));
  await react(page, 'thumbs up');
  await expect(badges(page)).toHaveAccessibleName('You reacted with 👍, sent');
  await expect(badges(page)).toHaveText('👍you');
  await expect(sent(page)).toHaveCount(1);
  await expect(sent(page)).toBeHidden();
  await expect(sent(page)).toHaveText(/^⟦slopchat:thumbsup:#[a-z0-9]{8}⟧\nReacting with 👍 to your last message\.$/);
  await expect(page.locator('.msg.assistant')).toHaveCount(2); // the reply stays visible
  await page.getByRole('button', { name: 'Show reaction text' }).click();
  await expect(sent(page)).toBeVisible();
  await page.getByRole('button', { name: 'Tuck away' }).click();
  await expect(sent(page)).toBeHidden();
  await page.reload();
  await expect(badges(page)).toHaveAccessibleName('You reacted with 👍, sent');
  await expect(sent(page)).toBeHidden();
});

test('ordinary user text is never hidden', async ({ page }) => {
  await open(page, url('t2'));
  await page.fill('#composer', 'just chatting');
  await page.click('#send');
  await expect(sent(page)).toBeVisible();
});

test('a scripted click on the picker sends nothing', async ({ page }) => {
  await open(page, url('t7'));
  await entry(page).click();
  await expect(quick(page, 'thumbs up')).toBeVisible();
  await page.evaluate(() => document.querySelector('[data-slopchat-picker]')!.shadowRoot!.querySelector<HTMLElement>('.quick button')!.click());
  await page.waitForTimeout(500);
  await expect(sent(page)).toHaveCount(0);
  await expect(badges(page)).toHaveCount(0);
  await expect(quick(page, 'thumbs up')).toBeVisible();
});

test('dark page on a light system: the badge follows the page, also when it changes', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await open(page, url('t8'));
  await page.evaluate(() => (document.documentElement.style.cssText = 'background:#111;color:#eee'));
  await react(page, 'thumbs up');
  const brightness = () => badges(page).evaluate((b) => getComputedStyle(b).color.match(/\d+/g)!.slice(0, 3).reduce((n, v) => n + Number(v), 0) / 3);
  await expect.poll(brightness).toBeGreaterThan(200);
  await page.evaluate(() => (document.documentElement.style.cssText = ''));
  await expect.poll(brightness).toBeLessThan(80);
});

test('draft present refuses visibly and keeps the draft', async ({ page }) => {
  await open(page, url('t3'));
  await page.fill('#composer', 'my draft');
  await react(page, 'party popper');
  await expect(said(page)).toContainText('There is a draft in the message box.');
  await expect(page.locator('#composer')).toHaveValue('my draft');
  await expect(sent(page)).toHaveCount(0);
  await expect(badges(page)).toHaveCount(0);
});

test('streaming refuses visibly', async ({ page }) => {
  await open(page, url('t4'));
  await page.evaluate(() => document.querySelector('.msg.assistant')!.setAttribute('data-streaming', 'true'));
  await react(page, 'red heart');
  await expect(said(page)).toContainText('The reply is still being written.');
  await expect(sent(page)).toHaveCount(0);
});

test('composer missing refuses visibly', async ({ page }) => {
  await open(page, url('t5'));
  await page.evaluate(() => document.getElementById('composer')!.remove());
  await react(page, 'face with tears of joy');
  await expect(said(page)).toContainText('The message box was not found.');
});

test('double click sends once', async ({ page }) => {
  await open(page, url('t6'));
  await entry(page).click();
  await quick(page, 'thinking face').dblclick();
  await expect(badges(page)).toHaveCount(1);
  await expect(sent(page)).toHaveCount(1);
});

const hello = (html: string) => [{ role: 'user', id: 'u0', text: 'Hello there friend' }, { role: 'assistant', id: 'a1', html }];
const theirs = (page: Page) => page.locator('.msg.user + [data-slopchat-row] [data-slopchat-badges] .badge');
const note = (page: Page) => page.locator('[data-slopchat-note] p');
const line = (page: Page) => page.locator('.msg.assistant p').last();

test('assistant reaction line badges the human message once, survives reload', async ({ page }) => {
  await open(page, seeded('m1', hello('<p>Nice to meet you.</p><p>[slopchat-react: 👍 🎉 | to: last]</p>')));
  await expect(theirs(page)).toHaveText(['👍assistant', '🎉assistant']);
  await expect(theirs(page).first()).toHaveAccessibleName('The assistant reacted with 👍');
  await expect(line(page)).toBeHidden();
  await expect(note(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Show reaction text' }).click();
  await expect(line(page)).toHaveText('[slopchat-react: 👍 🎉 | to: last]');
  await expect(line(page)).toBeVisible();
  await page.reload();
  await expect(theirs(page)).toHaveText(['👍assistant', '🎉assistant']);
  await page.reload();
  await expect(theirs(page)).toHaveCount(2);
  await expect(page.locator('.msg')).toHaveCount(2); // nothing sent
});

test('quoted target resolves a specific human message', async ({ page }) => {
  await open(page, seeded('m2', hello('<p>[slopchat-react: 👀 | to: "hello THERE"]</p>')));
  await expect(theirs(page)).toHaveText(['👀assistant']);
});

test('bad reaction line shows the note and no badge', async ({ page }) => {
  await open(page, seeded('m3', hello('<p>Hi.</p><p>[slopchat-react: &lt;b&gt;x&lt;/b&gt; | to: last]</p>')));
  await expect(note(page)).toContainText('could not read it (payload is not emoji only)');
  await expect(badges(page)).toHaveCount(0);
  await expect(line(page)).toContainText('<b>x</b>');
  await expect(line(page)).toBeVisible();
});

test('an unmatched quote leaves the line as written', async ({ page }) => {
  await open(page, seeded('m4', hello('<p>[slopchat-react: 👍 | to: "nothing like this"]</p>')));
  await page.waitForTimeout(500);
  await expect(line(page)).toBeVisible();
  await expect(badges(page)).toHaveCount(0);
});

test('search, pick a non-default emoji, recents appear after reload and in other chats', async ({ page }) => {
  await open(page, url('p1'));
  await more(page);
  await page.getByRole('searchbox').fill('rocket');
  await cell(page, 'React with rocket').click();
  await expect(badges(page)).toHaveText(['🚀you']);
  await expect(sent(page)).toHaveText(/^⟦slopchat:🚀:#[a-z0-9]{8}⟧\nReacting with 🚀 to your last message\.$/);
  await open(page, url('p2')); // another conversation, same shared prefs
  await more(page);
  await expect(page.locator('.grid h3', { hasText: 'Recent' })).toBeVisible();
  await expect(cell(page, 'React with rocket')).toBeVisible();
  await page.getByRole('searchbox').fill('zzzznothing');
  await expect(page.locator('.grid .empty')).toHaveText('No emoji found. Try another word.');
});

test('favourite toggles, persists across reload, and keyboard works', async ({ page }) => {
  await open(page, url('p3'));
  await more(page);
  await page.getByRole('searchbox').fill('party popper');
  await expect(cell(page, 'React with party popper')).toBeVisible(); // wait for the async render of the search results
  await page.keyboard.press('ArrowDown');
  await expect(cell(page, 'React with party popper')).toBeFocused();
  const edit = page.getByRole('button', { name: 'Favourites', exact: true });
  await edit.click();
  await expect(edit).toHaveAttribute('aria-pressed', 'true');
  await cell(page, 'party popper, favourite').click();
  await expect(cell(page, 'party popper, favourite')).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await more(page);
  await expect(page.locator('.grid h3', { hasText: 'Favourites' })).toBeVisible();
  await expect(cell(page, 'React with party popper')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.surface')).toHaveCount(0);
  await expect(entry(page)).toBeFocused();
  await expect(sent(page)).toHaveCount(0); // browsing sends nothing
});

test('keyboard only: the React button opens the picker, Enter sends, Escape returns focus', async ({ page }) => {
  await open(page, url('k1'));
  // On a loaded machine the extension can start late: count the quiet second from when its button is there.
  await expect(entry(page)).toBeVisible();
  await page.waitForTimeout(1000);
  await entry(page).focus();
  await page.keyboard.press('Enter');
  await expect(quick(page, 'thumbs up')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(quick(page, 'thumbs down')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(entry(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(quick(page, 'thumbs up')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(badges(page)).toHaveText(['👍you']);
  await badges(page).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Remove badge' })).toBeFocused();
});

test('custom reaction: picker section, search, sends :name:, image badge, a removed badge comes back without a send', async ({ ctx, page }) => {
  await seedCustom(ctx, 'partyblob');
  await open(page, url('c1'));
  await more(page);
  await expect(page.locator('.grid h3', { hasText: 'Custom' })).toBeVisible();
  await page.getByRole('searchbox').fill('partyb');
  await expect(page.locator('.grid .cell img')).toHaveCount(1);
  await cell(page, 'React with partyblob').click();
  await expect(sent(page)).toHaveText(/^⟦slopchat:custom:partyblob:#[a-z0-9]{8}⟧\nReacting with :partyblob: to your last message\.$/);
  await expect(sent(page)).toBeHidden();
  const img = page.locator('[data-slopchat-badges] .badge img');
  await expect(img).toBeVisible();
  await page.reload();
  await expect(img).toBeVisible();
  // local removal: nothing is sent, and picking it again only puts the badge back
  await badges(page).click();
  await page.getByRole('button', { name: 'Remove badge' }).click();
  await expect(badges(page)).toHaveCount(0);
  await open(page, url('c1'));
  await expect(sent(page)).toBeHidden();
  await expect(badges(page)).toHaveCount(0);
  await more(page);
  await cell(page, 'React with partyblob').first().click();
  await expect(said(page)).toContainText('Your badge is back.');
  await expect(img).toBeVisible();
  await expect(sent(page)).toHaveCount(1);
});

test('badge degrades to :name: text when the image is gone', async ({ ctx, page }) => {
  await seedCustom(ctx, 'gone');
  await open(page, url('c2'));
  await more(page);
  await cell(page, 'React with gone').click();
  await expect(badges(page)).toHaveCount(1);
  const o = await optionsPage(ctx);
  await o.evaluate(() => (globalThis as any).chrome.storage.local.remove('slopchat-custom'));
  await page.reload();
  await expect(badges(page)).toHaveText([':gone:you']);
});

// --- inline shortcodes ---
const chips = (page: Page) => page.locator('[data-slopchat-glyphs] .code');

test('shortcodes are drawn over plain prose, once each, and the message is left as it was', async ({ ctx, page }) => {
  await seedCustom(ctx, 'partyblob');
  const html = 'ok :tada: and :partyblob: and :nosuchthing: <code>:tada:</code> <a href="#x">:heart:</a> at 12:30:45';
  await open(page, seeded('s1', [{ role: 'user', id: 'u0', text: 'Hi' }, { role: 'assistant', id: 'a1', html }]));
  const m = page.locator('.msg.assistant');
  await expect(chips(page)).toHaveCount(2);
  await expect(chips(page).first()).toHaveText('🎉');
  await expect(chips(page).locator('img')).toHaveCount(1);
  expect(await m.innerHTML()).toBe(html);
  await page.evaluate(() => document.body.append(document.createElement('i')));
  await page.reload();
  await expect(chips(page)).toHaveCount(2);
  expect(await m.innerHTML()).toBe(html);
});

test('shortcodes do not disturb model reactions or the send path', async ({ page }) => {
  await open(page, seeded('s2', [
    { role: 'user', id: 'u0', text: 'Hello :tada: friend' },
    { role: 'assistant', id: 'a1', html: '<p>Ha :facepalm:</p><p>[slopchat-react: 👍 | to: "hello :tada: fri"]</p>' },
  ]));
  await expect(chips(page)).toHaveCount(2);
  await expect(theirs(page)).toHaveText(['👍assistant']);
  await react(page, 'thumbs up');
  await expect(sent(page).last()).toBeHidden();
  await expect(sent(page).last()).toContainText('to your last message.');
});
