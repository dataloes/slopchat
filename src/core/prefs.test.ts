import { describe, expect, it } from 'vitest';
import { GROUPS, search, type Row } from './emoji';
import { openLedger, type Area } from './ledger';
import { clearPrefs, loadPrefs, recordRecent, toggleFav, withRecent } from './prefs';

const mem = (): Area => {
  const d: Record<string, any> = {};
  return {
    get: async (k) => (k === null ? { ...d } : typeof k === 'string' ? (k in d ? { [k]: d[k] } : {}) : {}),
    set: async (i) => void Object.assign(d, i),
    remove: async (k) => void [k].flat().forEach((x) => delete d[x]),
  };
};
const rows: Row[] = [
  ['😀', 'grinning face', 'happy smile', 0], ['😂', 'face with tears of joy', 'laugh lol', 0],
  ['🎉', 'party popper', 'celebrate tada', 6], ['🐱', 'cat face', 'pet kitten', 3],
];

describe('search', () => {
  it('matches label and tags, all words required', () => {
    expect(search(rows, 'laugh').map((r) => r[0])).toEqual(['😂']);
    expect(search(rows, 'FACE').map((r) => r[0])).toEqual(['😀', '😂', '🐱']);
    expect(search(rows, 'face tears').map((r) => r[0])).toEqual(['😂']);
  });
  it('ranks label-word matches before tag-only matches', () => {
    expect(search(rows, 'cat')[0]![0]).toBe('🐱');
    expect(search([['🅰', 'x', 'party', 0], ...rows], 'party').map((r) => r[0])).toEqual(['🎉', '🅰']);
  });
  it('is empty for blank or unknown queries and honours the limit', () => {
    expect(search(rows, '  ')).toEqual([]);
    expect(search(rows, 'zzz')).toEqual([]);
    expect(search(rows, 'face', 2)).toHaveLength(2);
  });
  it('the bundled data loads and finds known emoji', async () => {
    const { loadEmoji } = await import('./emoji');
    const all = await loadEmoji();
    expect(all.length).toBeGreaterThan(1500);
    expect(search(all, 'party popper')[0]![0]).toBe('🎉');
    expect(all.every((r) => GROUPS.some((g) => g.g === r[3]))).toBe(true);
  });
});

describe('recents and favourites', () => {
  it('keeps the last 12, most recent first, no duplicates', () => {
    let l: string[] = [];
    for (let i = 0; i < 15; i++) l = withRecent(l, String(i));
    expect(l).toHaveLength(12);
    expect(l[0]).toBe('14');
    expect(withRecent(['a', 'b', 'c'], 'b')).toEqual(['b', 'a', 'c']);
  });
  it('persists in storage, toggles favourites, ignores garbage', async () => {
    const a = mem();
    await recordRecent(a, '🎉');
    await recordRecent(a, '👍');
    await toggleFav(a, '🎉');
    expect(await loadPrefs(a)).toEqual({ recents: ['👍', '🎉'], favs: ['🎉'] });
    await toggleFav(a, '🎉');
    expect((await loadPrefs(a)).favs).toEqual([]);
    await a.set({ 'slopchat-prefs': { recents: [1, 'x'], favs: 'no' } });
    expect(await loadPrefs(a)).toEqual({ recents: ['x'], favs: [] });
  });
  it('clearPrefs empties both lists', async () => {
    const a = mem();
    await recordRecent(a, '🎉');
    await toggleFav(a, '🎉');
    await clearPrefs(a);
    expect(await loadPrefs(a)).toEqual({ recents: [], favs: [] });
  });
  it('never shows up as conversation data', async () => {
    const a = mem();
    await recordRecent(a, '🎉');
    const ledger = openLedger('chatgpt', a, () => () => {});
    await ledger.ready;
    expect(ledger.conversation('c1')).toEqual({});
  });
});
