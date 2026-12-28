// Build-output and source scan for network and code-execution primitives (docs/PRIVACY.md).
// Runs the production build (no WXT_E2E), so it replaces .output; `npm run e2e` rebuilds before its own run.
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const out = path.join(root, '.output/chrome-mv3');

const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = path.join(d, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

// Each pattern must have zero hits. Allowlist an exact "file: text" only with a justification comment on the entry.
const BAD: Record<string, RegExp> = {
  fetch: /(?<![\w.$"'-])fetch\s*\(/,
  globalFetch: /\b(?:window|globalThis|self)\s*\.\s*fetch\s*\(/,
  XMLHttpRequest: /XMLHttpRequest/,
  WebSocket: /WebSocket/,
  sendBeacon: /sendBeacon/,
  EventSource: /EventSource/,
  importScripts: /importScripts/,
  eval: /(?<![\w$])eval\s*\(/,
  newFunction: /new\s+Function\b|(?<![\w$.])Function\s*\(/,
  runtimeMessaging: /runtime\??\.(sendMessage|sendNativeMessage|connect|connectNative)/,
  externalMessaging: /externally_connectable|onMessageExternal/,
  scriptOrImgUrl: /<(script|img|link|iframe)\b[^>]*\b(src|href)\s*=\s*["']?(https?:)?\/\//i,
  webRequestApi: /webRequest|declarativeNetRequest|\.cookies\b/,
};
const ALLOW: Record<string, string[]> = {}; // none needed

// URLs allowed in shipped files: exactly the two supported sites (as manifest-style match patterns).
const URL_OK = /^https:\/\/(chatgpt\.com|claude\.ai)\/\*$/;

// The SVG XML namespace is a name createElementNS needs, never an address anything is loaded from.
const SVG_NS = 'http://www.w3.org/2000/svg';

const TEXT = /\.(js|html|json|css|txt)$/;

function scan(files: string[]) {
  const hits: string[] = [];
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    for (const [name, re] of Object.entries(BAD)) {
      if (re.test(text) && !(ALLOW[name] ?? []).includes(path.relative(root, f))) hits.push(`${name}: ${path.relative(root, f)}`);
    }
    for (const u of text.match(/https?:\/\/[^\s"'`)<>]+/g) ?? []) {
      if (u !== SVG_NS && !URL_OK.test(u)) hits.push(`url ${u}: ${path.relative(root, f)}`);
    }
  }
  return hits;
}

describe('production build', () => {
  beforeAll(() => {
    execSync('npx wxt build', { cwd: root, stdio: 'pipe', env: { ...process.env, WXT_E2E: '' } });
  }, 120_000);

  it('manifest: storage only, no host permissions, two sites, no localhost', () => {
    const raw = readFileSync(path.join(out, 'manifest.json'), 'utf8');
    const m = JSON.parse(raw);
    expect(m.name).toBe('Slopchat');
    expect(m.description).toBe('Emoji reactions for ChatGPT and Claude. Each one is sent as a short message in your chat.');
    expect(Object.keys(m.icons)).toEqual(['16', '32', '48', '128']);
    expect(m.permissions).toEqual(['storage']);
    expect(m.host_permissions).toBeUndefined();
    expect(m.optional_permissions).toBeUndefined();
    expect(m.background).toBeUndefined();
    expect(m.externally_connectable).toBeUndefined();
    expect(m.content_scripts).toHaveLength(1);
    expect(m.content_scripts[0].matches).toEqual(['https://chatgpt.com/*', 'https://claude.ai/*']);
    expect(raw).not.toMatch(/localhost|127\.0\.0\.1/);
  });

  it('built files contain no localhost and no network or code-execution primitives', () => {
    const files = walk(out);
    expect(files.some((f) => f.endsWith('content.js'))).toBe(true);
    expect(files.filter((f) => !/\.(js|html|json|css|png)$|THIRD-PARTY-NOTICES\.txt$/.test(f))).toEqual([]); // no unexpected asset types
    const texts = files.filter((f) => TEXT.test(f));
    for (const f of texts) expect(readFileSync(f, 'utf8')).not.toMatch(/localhost/);
    expect(scan(texts.filter((f) => !f.endsWith('manifest.json')))).toEqual([]);
  });

  it('firefox manifest: MV3, storage only, two sites, real id, declares websiteContent', () => {
    execSync('npx wxt build -b firefox --mv3', { cwd: root, stdio: 'pipe', env: { ...process.env, WXT_E2E: '' } });
    const raw = readFileSync(path.join(root, '.output/firefox-mv3/manifest.json'), 'utf8');
    const m = JSON.parse(raw);
    expect(m.manifest_version).toBe(3);
    expect(m.permissions).toEqual(['storage']);
    expect(m.content_scripts[0].matches).toEqual(['https://chatgpt.com/*', 'https://claude.ai/*']);
    expect(m.browser_specific_settings.gecko).toEqual({ id: 'slopchat@datalos.dk', data_collection_permissions: { required: ['websiteContent'] } });
    expect(raw).not.toMatch(/localhost/);
  }, 120_000);
});

describe('source', () => {
  it('src has no network or code-execution primitives, no external URLs', () => {
    const files = walk(path.join(root, 'src')).filter((f) => /\.(ts|html)$/.test(f) && !f.endsWith('.test.ts'));
    expect(files.length).toBeGreaterThan(10);
    // content.ts legitimately names http://localhost/* for the e2e-only build switch.
    const hits = scan(files).filter((h) => !/url http:\/\/localhost\/\*: src\/entrypoints\/content\.ts/.test(h));
    expect(hits).toEqual([]);
  });

  it('the scanner catches what it should', () => {
    expect(BAD.fetch!.test('x=fetch("http://a")')).toBe(true);
    expect(BAD.fetch!.test('fetch flick')).toBe(false);
    expect(BAD.globalFetch!.test('window.fetch("a")')).toBe(true);
    expect(BAD.eval!.test('eval("1")')).toBe(true);
    expect(BAD.newFunction!.test('new Function("a")')).toBe(true);
    expect(BAD.scriptOrImgUrl!.test('<img src="https://x.test/a.png">')).toBe(true);
  });
});
