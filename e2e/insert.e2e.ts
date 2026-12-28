import type { Page } from '@playwright/test';
import { BASE, expect, test } from './harness';

// The draft-insert chord and button, on the fixture.

const box = (page: Page) => page.locator('#composer');
const search = (page: Page) => page.getByRole('searchbox', { name: 'Search emoji' });
const button = (page: Page) => page.getByRole('button', { name: 'Insert an emoji into your draft' });
const caretAt = (page: Page, n: number) => box(page).evaluate((e: HTMLTextAreaElement, n) => { e.focus(); e.setSelectionRange(n, n); }, n);
const draft = async (page: Page, text: string, caret: number) => {
  await page.goto(`${BASE}/?c=${test.info().title.replace(/\W/g, '').slice(0, 20)}`);
  await expect(button(page)).toBeVisible(); // the box is bound
  await box(page).fill(text);
  await caretAt(page, caret);
};
const choose = async (page: Page, name: string) => {
  await expect(search(page)).toBeFocused();
  await search(page).fill(name);
  await page.locator('.grid').getByRole('button', { name: `Insert ${name}`, exact: true }).click();
};

test('chord opens the picker; pick inserts :name: at the caret, keeps the draft, sends nothing', async ({ page }) => {
  await draft(page, 'hello world', 5);
  await page.keyboard.press('Control+;');
  await choose(page, 'rocket');
  await expect(box(page)).toHaveValue('hello :rocket: world');
  await expect(box(page)).toBeFocused();
  expect(await box(page).evaluate((e: HTMLTextAreaElement) => e.selectionStart)).toBe(5 + ' :rocket:'.length);
  await expect(page.locator('.msg.user')).toHaveCount(0);
  await expect(search(page)).toBeHidden();
});

test('the button does the same as the chord', async ({ page }) => {
  await draft(page, 'hello world', 5);
  await button(page).click();
  await choose(page, 'rocket');
  await expect(box(page)).toHaveValue('hello :rocket: world');
  await expect(page.locator('.msg.user')).toHaveCount(0);
});

test('other keys do nothing; Escape cancels with the draft and caret intact', async ({ page }) => {
  await draft(page, 'keep this', 4);
  await page.keyboard.press('Control+Shift+:'); // US Shift+; types ":"; a layout that needs Shift for ";" still matches
  await expect(search(page)).toBeHidden();
  await page.keyboard.press('Control+;');
  await expect(search(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(search(page)).toBeHidden();
  await expect(box(page)).toBeFocused();
  await expect(box(page)).toHaveValue('keep this');
  await page.keyboard.type('X');
  await expect(box(page)).toHaveValue('keepX this');
});

test('empty draft works, and a draft still makes a reaction send refuse', async ({ page }) => {
  await draft(page, '', 0);
  await page.keyboard.press('Control+;');
  await choose(page, 'party popper');
  await expect(box(page)).toHaveValue(':tada:');
  await page.waitForTimeout(1000); // a send is refused while the transcript just changed
  await page.getByRole('button', { name: /^React to “/ }).click();
  await page.locator('.quick').getByRole('button', { name: 'React with red heart' }).click();
  await expect(page.locator('[data-slopchat-message] .card')).toContainText('There is a draft in the message box.');
  await expect(box(page)).toHaveValue(':tada:');
  await expect(page.locator('.msg.user')).toHaveCount(0);
});
