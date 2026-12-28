import { describe, expect, it } from 'vitest';
import { addCustom, cleanCustom, clearCustom, clearReactions, CUSTOM_KEY, loadCustom, MAX_STORED_CHARS, removeCustom, sniff, validName } from './custom';
import type { Area } from './ledger';
import { loadPrefs, PREFS_KEY } from './prefs';
import { compose, parseSent } from './protocol';
import { glyphOf } from '../ui/picker';

const mem = (init: Record<string, any> = {}): Area => {
  const d: Record<string, any> = { ...init };
  return {
    get: async (k) => (k === null ? { ...d } : typeof k === 'string' ? (k in d ? { [k]: d[k] } : {}) : {}),
    set: async (i) => void Object.assign(d, i),
    remove: async (k) => void [k].flat().forEach((x) => delete d[x]),
  };
};
const png = 'data:image/png;base64,AAAA';
const bytes = (...b: number[]) => Uint8Array.from([...b, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const ascii = (s: string) => bytes(...[...s].map((c) => c.charCodeAt(0)));

describe('validName', () => {
  it('accepts a-z 0-9 _ - up to 32', () => {
    for (const n of ['a', 'party_1', 'x-y', 'a'.repeat(32)]) expect(validName(n)).toBe(true);
  });
  it('rejects the rest', () => {
    for (const n of ['', 'A', 'a b', 'a:b', 'a'.repeat(33), 'é', '<b>', 'a\n']) expect(validName(n)).toBe(false);
  });
});

describe('sniff', () => {
  it('recognises the four types by magic bytes', () => {
    expect(sniff(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('png');
    expect(sniff(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('jpeg');
    expect(sniff(ascii('GIF89a'))).toBe('gif');
    expect(sniff(ascii('GIF87a'))).toBe('gif');
    expect(sniff(Uint8Array.from([...ascii('RIFF').slice(0, 4), 1, 2, 3, 4, ...ascii('WEBP').slice(0, 4)]))).toBe('webp');
  });
  it('rejects anything else, including svg, html and short input', () => {
    expect(sniff(ascii('<svg xmlns='))).toBeNull();
    expect(sniff(ascii('<html>'))).toBeNull();
    expect(sniff(new Uint8Array(0))).toBeNull();
    expect(sniff(ascii('RIFF'))).toBeNull();
  });
});

describe('custom storage', () => {
  it('adds, refuses duplicates and bad input, removes', async () => {
    const a = mem();
    expect(await addCustom(a, 'party', png)).toBeNull();
    expect(await addCustom(a, 'party', png)).toMatch(/already used/);
    expect(await addCustom(a, 'Bad Name', png)).toMatch(/Name must/);
    expect(await addCustom(a, 'jpg', 'data:image/jpeg;base64,AAAA')).toMatch(/not a PNG/);
    expect(Object.keys(await loadCustom(a))).toEqual(['party']);
    await removeCustom(a, 'party');
    expect(await loadCustom(a)).toEqual({});
  });
  it('drops tampered entries on load', async () => {
    const a = mem({ [CUSTOM_KEY]: { ok: png, 'Bad': png, evil: 'javascript:alert(1)', n: 5 } });
    expect(Object.keys(await loadCustom(a))).toEqual(['ok']);
  });
  it('has no inherited names and refuses __proto__', async () => {
    const a = mem();
    expect('constructor' in (await loadCustom(a))).toBe(false);
    expect(await addCustom(a, 'constructor', png)).toBeNull();
    expect((await loadCustom(a)).constructor).toBe(png);
    expect(await addCustom(a, '__proto__', png)).toMatch(/Name must/);
    expect(Object.keys(cleanCustom(JSON.parse(`{"__proto__":"${png}"}`)))).toEqual([]);
  });
  it('refuses and drops oversized entries', async () => {
    const big = png + 'A'.repeat(MAX_STORED_CHARS);
    expect(Object.keys(cleanCustom({ ok: png, big }))).toEqual(['ok']);
    expect(await addCustom(mem(), 'big', big)).toMatch(/too large/);
  });
  it('says so when the browser will not store it', async () => {
    const a = { ...mem(), set: async () => { throw new Error('QUOTA_BYTES'); } };
    expect(await addCustom(a, 'party', png)).toBe('Your browser would not store it. Free some space and try again.');
  });
  it('removing an image also removes it from favourites and recents', async () => {
    const a = mem({ [CUSTOM_KEY]: { party: png }, [PREFS_KEY]: { recents: ['custom:party', '🎉'], favs: ['custom:party'] } });
    await removeCustom(a, 'party');
    expect(await loadPrefs(a)).toEqual({ recents: ['🎉'], favs: [] });
  });
  it('clear all removes our reaction records only; clear packs removes images only', async () => {
    const keep = [CUSTOM_KEY, PREFS_KEY, 'someone-else'];
    const a = mem({ 'fixture:c1:a1': [{}, {}], 'chatgpt:c:a': [{}], 'claude:c:a': [{}], 'someone-else': 1, [PREFS_KEY]: {}, [CUSTOM_KEY]: { ok: png } });
    expect(await clearReactions(a)).toBe(4);
    expect(Object.keys(await a.get(null)).sort()).toEqual([...keep].sort());
    await clearCustom(a);
    expect(Object.keys(await a.get(null)).sort()).toEqual([PREFS_KEY, 'someone-else'].sort());
  });
});

describe('custom reaction on the wire', () => {
  it('sends :name: text in a message that still parses', () => {
    expect(glyphOf('custom:party')).toBe(':party:');
    const msg = compose('custom:party', glyphOf('custom:party'), 'abcd1234', { kind: 'last' });
    expect(msg).toContain('Reacting with :party: to');
    expect(parseSent(msg, glyphOf)).toEqual({ reactionId: 'custom:party', token: 'abcd1234', targetId: null });
  });
});
