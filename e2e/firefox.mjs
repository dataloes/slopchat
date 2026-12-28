// Round trip with the shipped Firefox build over WebDriver BiDi: headless, throwaway profile, run under xvfb-run.
// chatgpt.com and claude.ai are answered from fixtures/lookalike.html; every other request fails.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';

const ext = path.resolve('.output/firefox-mv3');
const html = readFileSync('fixtures/lookalike.html', 'utf8');
const profile = mkdtempSync(path.join(os.tmpdir(), 'slopchat-ff-'));
const firefox = spawn('/usr/bin/firefox', ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port=0'], { stdio: ['ignore', 'ignore', 'pipe'] });
const exited = once(firefox, 'exit');

// Helpers inside the page. Our parts live in open shadow roots; waiting is by DOM changes, never by polling.
const HELPERS = `() => {
  const roots = (from = document, out = [from]) => {
    for (const e of from.querySelectorAll('*')) if (e.shadowRoot) { out.push(e.shadowRoot); roots(e.shadowRoot, out); }
    return out;
  };
  window.all = (selector) => roots().flatMap((r) => [...r.querySelectorAll(selector)]);
  const watch = (run) => new Promise((resolve, reject) => {
    const o = new MutationObserver(() => step());
    const giveUp = setTimeout(() => { o.disconnect(); reject(new Error('never happened: ' + run.what)); }, 15000);
    const step = () => {
      for (const r of roots()) o.observe(r === document ? document.documentElement : r, { subtree: true, childList: true, characterData: true, attributes: true });
      run(() => { o.disconnect(); clearTimeout(giveUp); resolve(true); });
    };
    step();
  });
  window.until = (src) => {
    const test = new Function('return (' + src + ')');
    return watch(Object.assign((done) => { if (test()) done(); }, { what: src }));
  };
  // A send is refused within 800 ms of a transcript change.
  window.quiet = () => new Promise((resolve) => {
    let t;
    const done = () => { o.disconnect(); resolve(true); };
    const o = new MutationObserver(() => { clearTimeout(t); t = setTimeout(done, 900); });
    o.observe(document.querySelector('main'), { subtree: true, childList: true, characterData: true });
    t = setTimeout(done, 900);
  });
}`;

let ws;
let failed = 0;
let seq = 0;
const waiting = new Map();
const cmd = (method, params = {}) => new Promise((resolve, reject) => {
  waiting.set(++seq, { resolve, reject, method });
  ws.send(JSON.stringify({ id: seq, method, params }));
});

function onMessage({ data }) {
  const m = JSON.parse(data);
  if (m.id) {
    const w = waiting.get(m.id);
    waiting.delete(m.id);
    return m.type === 'success' ? w.resolve(m.result) : w.reject(new Error(`${w.method}: ${m.error}: ${m.message}`));
  }
  if (m.method === 'log.entryAdded' && m.params.level === 'error') return console.log(`  page error: ${m.params.text}`);
  if (m.method !== 'network.beforeRequestSent' || !m.params.isBlocked) return;
  const { request, url } = m.params.request;
  const { hostname, pathname } = new URL(url);
  const answer = ['chatgpt.com', 'claude.ai'].includes(hostname) && pathname !== '/favicon.ico';
  (answer
    ? cmd('network.provideResponse', { request, statusCode: 200, headers: [{ name: 'content-type', value: { type: 'string', value: 'text/html; charset=utf-8' } }], body: { type: 'string', value: html } })
    : cmd('network.failRequest', { request })
  ).catch((e) => console.log(`  ${e.message}`));
}

async function js(context, expression) {
  const r = await cmd('script.evaluate', { expression, target: { context }, awaitPromise: true, resultOwnership: 'none' });
  if (r.type !== 'success') throw new Error(r.exceptionDetails.text);
  return r.result.value;
}
const json = async (context, expression) => JSON.parse(await js(context, `JSON.stringify(${expression})`));
// A wait that gives up also says what the page shows and how many messages left.
const until = async (context, expression) => {
  try {
    return await js(context, `until(${JSON.stringify(expression)})`);
  } catch {
    const seen = await js(context, `JSON.stringify({ card: all('.card b')[0]?.textContent, sent: T.sent.length, box: document.querySelector('.ProseMirror')?.textContent, draft: T.draft(), errors: T.errors })`);
    throw new Error(`never happened: ${expression} ${seen}`);
  }
};
const quiet = (context) => js(context, 'quiet()');

async function check(name, context, expression, expected) {
  const got = await json(context, expression);
  if (JSON.stringify(got) !== JSON.stringify(expected)) throw new Error(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(got)}`);
  console.log(`  pass  ${name}`);
}

// Trusted input only.
const act = (context, actions) => cmd('input.performActions', { context, actions });
async function click(context, expression) {
  await until(context, expression);
  const { x, y } = await json(context, `(() => { const r = (${expression}).getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
  const actions = [{ type: 'pointerMove', x, y }, { type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }];
  await act(context, [{ type: 'pointer', id: 'mouse', actions }]);
}
const keys = (context, list) => act(context, [{ type: 'key', id: 'keys', actions: list }]);
const type = (context, text) => keys(context, [...text].flatMap((value) => [{ type: 'keyDown', value }, { type: 'keyUp', value }]));

const ENTRY = `all('[data-slopchat-react]').at(-1)?.shadowRoot.querySelector('button')`;
const quick = (name) => `all('.quick button[aria-label="React with ${name}"]')[0]`;
const YOU = (name) => `all('.badge').find((b) => b.ariaLabel === 'You reacted with ${name}, sent')`;
const CARD = `(all('.card b')[0]?.textContent ?? null)`;
const HIDDEN_ROWS = `[...document.querySelectorAll('[data-slopchat-hidden]')].filter((r) => getComputedStyle(r).display === 'none' && r.textContent.includes('⟦slopchat:')).length`;
const style = (expression, ...props) => `(() => { const s = getComputedStyle(${expression}); return [${props.map((p) => `s.${p}`)}]; })()`;

async function open(context, url) {
  await cmd('browsingContext.navigate', { context, url, wait: 'complete' });
  await until(context, ENTRY);
  await quiet(context);
}

// Click the entry, then pick.
async function react(context, name) {
  await cmd('browsingContext.activate', { context });
  await click(context, ENTRY);
  await click(context, quick(name));
}

// Is the text under a glyph chip really painted away? Hide the chip and look at the pixels.
async function inkUnder(context, rect) {
  const { data } = await cmd('browsingContext.captureScreenshot', { context, clip: { type: 'box', ...rect } });
  return js(context, `(async () => {
    const bytes = Uint8Array.from(atob(${JSON.stringify(data)}), (c) => c.charCodeAt(0));
    const img = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const c = new OffscreenCanvas(img.width, img.height).getContext('2d');
    c.drawImage(img, 0, 0);
    const px = c.getImageData(0, 0, img.width, img.height).data;
    return px.some((v, i) => Math.abs(v - px[i % 4]) > 8);
  })()`);
}

async function shortcode(context) {
  const chips = `all('.code')`;
  const rectOf = (word) => json(context, `(() => {
    const n = document.createTreeWalker(document.querySelector('[data-testid="assistant-message"], [data-chatgpt-assistant-response]').querySelector('p'), NodeFilter.SHOW_TEXT).nextNode();
    const r = document.createRange();
    const at = n.data.indexOf(${JSON.stringify(word)});
    r.setStart(n, at); r.setEnd(n, at + ${word.length});
    const b = r.getBoundingClientRect();
    return { x: b.x + 1, y: b.y + 1, width: b.width - 2, height: b.height - 2 };
  })()`);
  await quiet(context);
  const drawn = await json(context, `${chips}.map((c) => c.textContent)`);
  if (!drawn.length) {
    await check(':tada: left as typed: no chip, no highlight range', context, `CSS.highlights.get('slopchat-code')?.size ?? 0`, 0);
    console.log('  NOTE  :tada: was LEFT AS TYPED');
    return;
  }
  console.log('  NOTE  :tada: was DRAWN');
  await check('one chip with 🎉 and one highlight range', context, `[${chips}.map((c) => c.textContent), CSS.highlights.get('slopchat-code')?.size]`, [['🎉'], 1]);
  await check('chip colours (light)', context, style(`${chips}[0]`, 'color', 'backgroundColor'), ['rgb(43, 21, 43)', 'rgb(255, 223, 236)']);
  await js(context, `document.querySelector('[data-slopchat-glyphs]').style.visibility = 'hidden'`);
  if (!(await inkUnder(context, await rectOf('Great')))) throw new Error('pixel probe sees no ink on plain text');
  if (await inkUnder(context, await rectOf(':tada:'))) throw new Error('chip drawn but :tada: is still painted under it');
  console.log('  pass  typed :tada: is transparent under the chip');
  await js(context, `document.querySelector('[data-slopchat-glyphs]').style.visibility = ''`);
}

async function site(name, url) {
  console.log(name);
  const { context } = await cmd('browsingContext.create', { type: 'tab' });
  await cmd('browsingContext.navigate', { context, url, wait: 'complete' });
  await js(context, `T.seed([{ role: 'user', id: 'u1', html: '<p>Hi there</p>' }, { role: 'assistant', id: 'a1', html: '<p>Great :tada: news</p><p>[slopchat-react: 👀 | to: last]</p>' }])`);
  await until(context, ENTRY);
  await until(context, `all('.badge').length === 1`);
  await check('assistant reaction is a badge', context, `all('.badge').map((b) => [b.ariaLabel, b.textContent])`, [['The assistant reacted with 👀', '👀assistant']]);
  await check('assistant badge colours (light)', context, style(`all('.badge .pill')[0]`, 'color', 'backgroundColor'), ['rgb(43, 21, 43)', 'rgb(255, 246, 239)']);
  await check('React entry colour (light)', context, style(ENTRY, 'color'), ['rgb(123, 71, 103)']);
  await shortcode(context);

  await quiet(context);
  await react(context, 'thumbs up');
  await until(context, YOU('👍'));
  await check('one message sent', context, `T.sent.map((s) => /^⟦slopchat:thumbsup:#[a-z0-9]{8}⟧\\nReacting with 👍 to your last message\\.$/.test(s.text))`, [true]);
  await check('sent turn is hidden (computed display)', context, HIDDEN_ROWS, 1);
  await check('badge says sent', context, `${YOU('👍')}.textContent`, '👍you');
  await check('your badge colours (light)', context, style(`${YOU('👍')}.firstElementChild`, 'color', 'backgroundColor'), ['rgb(43, 21, 43)', 'rgb(255, 223, 236)']);
  await js(context, `document.documentElement.style.cssText = 'background:#111;color:#eee'`);
  await until(context, `getComputedStyle(${YOU('👍')}.firstElementChild).backgroundColor === 'rgb(95, 42, 76)'`);
  await check('your badge colours (dark page)', context, style(`${YOU('👍')}.firstElementChild`, 'color', 'backgroundColor'), ['rgb(255, 240, 247)', 'rgb(95, 42, 76)']);

  await open(context, url);
  await until(context, YOU('👍'));
  await check('reload keeps badge and hidden turn', context, `[${HIDDEN_ROWS}, all('.badge').length]`, [1, 2]);

  // second tab, same conversation
  const { context: second } = await cmd('browsingContext.create', { type: 'tab' });
  await open(second, url);
  await until(second, YOU('👍'));
  await react(second, 'thumbs up');
  await until(second, CARD);
  await check('second tab, same emoji: refused, nothing sent', second, `[${CARD}, T.sent.length]`, ['You already reacted with this emoji.', 0]);

  // The lock itself: the first tab is still waiting for its Send button when the second tab picks.
  await cmd('browsingContext.activate', { context });
  await js(context, `T.set({ sendDelay: 3000 })`);
  await quiet(context);
  await react(context, 'red heart');
  await react(second, 'red heart');
  await until(second, `${CARD} !== 'You already reacted with this emoji.' && ${CARD}`);
  await check('second tab during a send: refused by the lock', second, `[${CARD}, T.sent.length]`, ['Another tab is sending a reaction in this chat.', 0]);
  await cmd('browsingContext.activate', { context });
  await until(context, YOU('❤️'));
  await check('first tab sent exactly once', context, `T.sent.length`, 1); // T.sent restarted at the reload
  await cmd('browsingContext.close', { context: second });

  await click(context, `document.querySelector('.ProseMirror')`);
  await keys(context, [{ type: 'keyDown', value: '\uE009' }, { type: 'keyDown', value: ';' }, { type: 'keyUp', value: ';' }, { type: 'keyUp', value: '\uE009' }]);
  await until(context, `all('.surface.insert input')[0]`);
  await click(context, `all('.surface.insert input')[0]`);
  await type(context, 'party popper');
  await click(context, `all('.cell[aria-label="Insert party popper"]')[0]`);
  await quiet(context);
  await check('Ctrl+; inserts once and sends nothing', context, `[T.draft(), T.sent.length]`, [':tada:', 1]);
  await check('no page errors', context, `T.errors`, []);
  await cmd('browsingContext.close', { context });
}

try {
  const address = await new Promise((resolve, reject) => {
    createInterface({ input: firefox.stderr }).on('line', (line) => {
      const m = /WebDriver BiDi listening on (ws:\S+)/.exec(line);
      if (m) resolve(m[1]);
    });
    firefox.once('error', reject);
    firefox.once('exit', (code) => reject(new Error(`firefox exited early (${code})`)));
  });
  ws = new WebSocket(`${address}/session`);
  ws.onmessage = onMessage;
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('websocket failed')); });
  await cmd('session.new', { capabilities: {} });
  await cmd('session.subscribe', { events: ['network.beforeRequestSent', 'log.entryAdded'] });
  await cmd('network.addIntercept', { phases: ['beforeRequestSent'] });
  await cmd('script.addPreloadScript', { functionDeclaration: HELPERS });
  await cmd('webExtension.install', { extensionData: { type: 'path', path: ext } });
  for (const [name, url] of [['chatgpt.com', 'https://chatgpt.com/c/ff1'], ['claude.ai', 'https://claude.ai/chat/ff1']]) {
    try {
      await site(name, url);
    } catch (e) {
      failed++;
      console.log(`  FAIL  ${e.message}`);
    }
  }
} catch (e) {
  failed++;
  console.log(`FAIL  ${e.message}`);
} finally {
  if (ws?.readyState === WebSocket.OPEN) await cmd('browser.close').catch(() => firefox.kill());
  else firefox.kill();
  await exited;
  rmSync(profile, { recursive: true, force: true });
}
console.log(failed ? `${failed} failed` : 'ok');
process.exit(failed ? 1 : 0);
