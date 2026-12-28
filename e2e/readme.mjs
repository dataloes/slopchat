// Takes the two README pictures: the shipped build on fixtures/lookalike.html, answered locally, all text made up.
// Run: npm run build && env -u WAYLAND_DISPLAY xvfb-run -a node e2e/readme.mjs
import { chromium, expect } from '@playwright/test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ext = path.resolve('.output/chrome-mv3');
const html = readFileSync('fixtures/lookalike.html', 'utf8');
const CHAT = [
  { role: 'user', id: 'u1', html: '<p>I named my sourdough starter Gerald.</p>' },
  { role: 'assistant', id: 'a1', html: '<p>A strong name. Feed Gerald daily and he will outlive us all.</p><p>[slopchat-react: 😂 | to: last]</p>' },
  { role: 'user', id: 'u2', html: '<p>He doubled overnight.</p>' },
  { role: 'assistant', id: 'a2', html: '<p>That is not growth, that is ambition. Time to bake.</p>' },
];
// The fixture is bare; this is its clothes for the picture.
const dress = (dark) => `
  html { background: ${dark ? '#201d21' : '#ffffff'}; color: ${dark ? '#ece8ec' : '#201d21'}; color-scheme: ${dark ? 'dark' : 'light'}; }
  body { font: 16px/1.5 system-ui, sans-serif; margin: 0; }
  main { max-width: 600px; margin: 0 auto; padding: 24px; }
  [data-testid="transcript-row"] { display: flex; flex-direction: column; margin-bottom: 8px; }
  [data-testid="user-message"] { align-self: flex-end; padding: 2px 16px; border-radius: 18px; background: ${dark ? '#363138' : '#f1eef2'}; }
  p { margin: 8px 0; }
  .cds-message-actions-outset { display: none; }
  fieldset { border: 0; margin: 110px 0 0; padding: 0; display: flex; gap: 8px; align-items: center; }
  [contenteditable] { flex: 1; border-radius: 16px; padding: 0 14px; }
`;

for (const theme of ['light', 'dark']) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'slopchat-readme-'));
  const ctx = await chromium.launchPersistentContext(dir, {
    headless: false, // under xvfb-run, never on the real desktop
    viewport: { width: 700, height: 520 },
    deviceScaleFactor: 2,
    colorScheme: theme,
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--remote-debugging-port=0'],
  });
  try {
    await ctx.route('**/*', (r) => r.abort());
    await ctx.route('https://claude.ai/**', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    const page = await ctx.newPage();
    await page.goto('https://claude.ai/chat/readme');
    await page.addStyleTag({ content: dress(theme === 'dark') });
    await page.evaluate((t) => T.seed(t), CHAT);
    const react = (n) => page.getByRole('button', { name: /^React to “/ }).nth(n);
    const badge = (name) => page.getByRole('button', { name });
    await expect(badge('The assistant reacted with 😂')).toBeVisible();
    await page.waitForTimeout(1000); // a send is refused while the transcript just changed
    await react(0).click();
    await page.locator('.quick').getByRole('button', { name: 'React with party popper' }).click();
    await expect(badge('You reacted with 🎉, sent')).toBeVisible();
    await react(1).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(500); // animations end
    await page.screenshot({ path: `docs/assets/flow-${theme}.png` });
  } finally {
    await ctx.close();
    rmSync(dir, { recursive: true });
  }
}
