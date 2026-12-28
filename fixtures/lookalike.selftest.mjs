// Self-test of lookalike.html. Both sites are answered from disk; nothing leaves the machine.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

// The selector constants are read out of the adapter sources, so they cannot drift from this test.
function selectors(site) {
  const src = read(`../src/adapters/${site}.ts`);
  const S = Object.fromEntries([...src.matchAll(/^\s+(\w+): '(.*)',/gm)].map((m) => [m[1], m[2]]));
  S.convPath = new RegExp(/convPath: \/(.*)\/,/.exec(src)[1]);
  for (const k of ['assistant', 'user', 'turn', 'messageId', 'editor', 'send', 'stop']) assert.ok(S[k], `${site}.${k}`);
  return S;
}

const TURNS = [
  { role: 'user', id: 'k1', html: '<p>Name a small bird.</p>' },
  { role: 'assistant', id: 'k1-reply', html: '<p>A wren.</p><pre><code>wren()</code></pre>' },
  { role: 'user', id: 'k2', html: '<p>And a big one?</p>' },
  { role: 'assistant', id: 'k2-reply', html: '<p>An albatross.</p>' },
];

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext();
  const html = read('./lookalike.html');
  await context.route('**/*', (r) =>
    /^https:\/\/(chatgpt\.com|claude\.ai)\//.test(r.request().url()) ? r.fulfill({ contentType: 'text/html', body: html }) : r.abort());

  for (const [site, base, path] of [['chatgpt', 'https://chatgpt.com', '/c/'], ['claude', 'https://claude.ai', '/chat/']]) {
    const S = selectors(site);
    const page = await context.newPage();
    await page.goto(`${base}${path}alpha`);
    const count = (sel) => page.locator(sel).count();
    const sent = () => page.evaluate(() => T.sent);
    const draft = () => page.evaluate(() => T.draft());
    const errors = () => page.evaluate(() => T.errors);
    const set = (o) => page.evaluate((v) => T.set(v), o);
    const ids = (sel) => page.$$eval(sel, (els, attr) => els.map((e) => e.closest(`[${attr}]`)?.getAttribute(attr).split(' ')[0] ?? null), S.messageId);
    const paste = (text) => page.evaluate(([sel, t]) => {
      const ed = document.querySelector(sel);
      ed.focus();
      getSelection().selectAllChildren(ed);
      const dt = new DataTransfer();
      dt.setData('text/plain', t);
      return ed.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, [S.editor, text]);
    const type = async (text) => { await page.click(S.editor); await page.keyboard.type(text); };

    // Selectors
    await page.evaluate((t) => T.seed(t), TURNS);
    assert.equal(await count(`main ${S.assistant}`), 2);
    assert.equal(await count(`main ${S.user}`), 2);
    assert.deepEqual(await ids(S.assistant), ['k1-reply', 'k2-reply']);
    assert.deepEqual(await ids(S.user), ['k1', 'k2']);
    assert.equal(await count(S.turn), site === 'chatgpt' ? 2 : 4);
    assert.equal(await page.locator(S.assistant).first().textContent(), 'A wren.wren()');
    assert.equal(await count(S.editor), 1);
    assert.equal(await count(`main ${site === 'chatgpt' ? 'form' : 'fieldset'} :is(${S.editor})`), 1);
    assert.equal(await count(S.send), 0);
    assert.equal(await count(S.stop), 0);
    assert.equal(S.convPath.exec(new URL(page.url()).pathname)[1], 'alpha');

    // A text edit the editor did not handle is ignored
    await page.$eval(S.editor, (e) => { e.textContent = 'sneaked in'; });
    assert.equal(await draft(), '');
    assert.equal(await count(S.send), 0);
    await page.$eval(S.editor, (e) => e.replaceChildren());

    // Typing plus Send
    await type('hello there');
    assert.equal(await draft(), 'hello there');
    await page.click(S.send);
    assert.deepEqual(await sent(), [{ conv: 'alpha', text: 'hello there', files: [] }]);
    assert.equal(await draft(), '');
    await page.waitForFunction((sel) => document.querySelectorAll(sel).length === 3, S.user);

    // Paste: handled by the editor, one paragraph per line, at once or later
    assert.equal(await paste('one\ntwo'), false);
    assert.equal(await count(`:is(${S.editor}) > p`), 2);
    assert.equal(await draft(), 'one\ntwo');
    await set({ asyncPaste: true });
    const atOnce = await page.evaluate((sel) => {
      const dt = new DataTransfer();
      dt.setData('text/plain', 'later');
      getSelection().selectAllChildren(document.querySelector(sel));
      document.querySelector(sel).dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      return T.draft();
    }, S.editor);
    assert.equal(atOnce, 'one\ntwo');
    await page.waitForFunction(() => T.draft() === 'later');
    await set({ asyncPaste: false });

    // Attachments, quote, late echo
    await page.evaluate(() => T.attach('notes.txt', true));
    assert.equal(await page.locator(S.send).isDisabled(), true);
    await page.evaluate(() => T.attach('notes.txt'));
    await page.evaluate(() => T.quote('A wren.'));
    await set({ echoDelay: 100 });
    await page.click(S.send);
    assert.deepEqual((await sent())[1], { conv: 'alpha', text: '> A wren.\nlater', files: ['notes.txt'] });
    assert.equal(await count(S.user), 3);
    await page.waitForFunction((sel) => document.querySelectorAll(sel).length === 4, S.user);
    await set({ echoDelay: 0 });

    // Send button behaviour
    await set({ sendDelay: 100 });
    await paste('slow');
    assert.equal(await count(S.send), 0);
    await page.waitForSelector(S.send);
    await set({ sendDelay: 0, sendAppears: 'always' });
    await page.$eval(S.editor, (e) => getSelection().selectAllChildren(e));
    await page.keyboard.press('Backspace');
    assert.equal(await page.locator(S.send).isDisabled(), true);
    await set({ sendAppears: 'with-text', sendLabel: 'Ship it' });
    await set({ deadSend: true });
    await type('stuck');
    if (site === 'chatgpt') {
      assert.equal(await page.locator(S.send).getAttribute('aria-label'), 'Ship it');
      await page.click(S.send);
    } else {
      assert.equal(await count(S.send), 0); // the adapter finds it by label
      await page.click('button[aria-label="Ship it"]');
    }
    assert.equal((await sent()).length, 2);
    assert.equal(await draft(), 'stuck');
    await set({ deadSend: false, sendLabel: '', replaceSend: true });
    const before = await page.$(S.send);
    await paste('swap');
    await page.waitForFunction((b) => !b.isConnected, before);
    assert.equal(await count(S.send), 1);
    await set({ replaceSend: false });

    // Stream: same text node, Stop meanwhile
    const streamed = await page.evaluate(async ([stop, assistant]) => {
      const p = document.querySelectorAll(assistant)[1].querySelector('p');
      const node = p.firstChild;
      const done = T.stream('k2-reply', [' Also', ' a condor.']);
      const stopping = !!document.querySelector(stop);
      await done;
      return { stopping, after: !!document.querySelector(stop), same: p.firstChild === node, text: node.data };
    }, [S.stop, S.assistant]);
    assert.deepEqual(streamed, { stopping: true, after: false, same: true, text: 'An albatross. Also a condor.' });
    await page.evaluate(() => T.stream('k3-reply', ['New ', 'reply.']));
    assert.equal(await page.locator(S.assistant).last().textContent(), 'New reply.');

    // Reload keeps history
    const users = await count(S.user);
    await page.reload();
    assert.equal(await count(S.user), users);
    assert.equal(await page.locator(S.assistant).last().textContent(), 'New reply.');

    // go: pushState, no popstate
    await page.evaluate(() => { window.pops = 0; addEventListener('popstate', () => pops++); T.go('beta'); });
    assert.equal(S.convPath.exec(new URL(page.url()).pathname)[1], 'beta');
    assert.equal(await count(S.user), 0);
    await page.evaluate((t) => T.seed(t), TURNS);
    await page.evaluate(() => T.go('alpha'));
    assert.equal(await count(S.user), users);
    assert.equal(await page.evaluate(() => pops), 0);
    await page.evaluate(() => T.go('beta'));

    // unload, restore, redraw, regenerate
    await page.evaluate(() => T.unload(2));
    assert.deepEqual(await ids(S.user), ['k2']);
    await page.evaluate(() => T.restore());
    assert.deepEqual(await ids(S.user), ['k1', 'k2']);
    const kept = await page.$(S.user);
    await page.evaluate(() => T.redraw());
    assert.equal(await kept.evaluate((e) => e.isConnected), true);
    await page.evaluate(() => T.regenerate('k2-reply', '<p>A pelican.</p>', 'k2-again'));
    assert.deepEqual(await ids(S.assistant), ['k1-reply', 'k2-again']);
    assert.equal(await page.locator(S.assistant).last().textContent(), 'A pelican.');

    // reuseRows: the same element now holds another turn
    await set({ reuseRows: true });
    const first = await page.$(S.user);
    await page.evaluate(() => T.unload(2));
    assert.equal(await first.evaluate((e) => e.isConnected && e.textContent), 'And a big one?');
    await page.evaluate(() => T.restore());
    await set({ reuseRows: false, dropIds: true });
    assert.deepEqual(await ids(S.assistant), [null, null]);
    await set({ dropIds: false });
    assert.deepEqual(await errors(), []);

    // Extra editors match the editor selector
    await page.evaluate(() => T.secondEditor('edit'));
    await page.evaluate(() => T.secondEditor('panel'));
    assert.equal(await count(`main :is(${S.editor})`), 3);

    // A replaced text node is noticed, by stream and by redraw
    const swap = () => page.$eval(S.assistant, (e) => e.querySelector('p').firstChild.replaceWith('swapped'));
    await swap();
    await page.evaluate(() => T.stream('k1-reply', ['x']));
    assert.equal((await errors()).length, 1);
    await page.evaluate(() => T.redraw());
    await swap();
    const had = (await errors()).length;
    await page.evaluate(() => T.redraw());
    assert.equal((await errors()).length, had + 1);

    // Window errors are collected
    await page.evaluate(() => setTimeout(() => { throw new Error('boom'); }));
    await page.waitForFunction(() => T.errors.some((e) => e.includes('boom')));
    await page.close();
  }

  const other = await context.newPage();
  await other.goto('https://claude.ai/c/x?as=chatgpt');
  await other.evaluate((t) => T.seed(t), TURNS);
  assert.equal(await other.locator(selectors('chatgpt').user).count(), 2);
  console.log('ok');
} finally {
  await browser.close();
}
