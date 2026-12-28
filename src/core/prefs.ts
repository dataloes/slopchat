import type { Area } from './ledger';

// Shared across sites and platforms; the key has no platform prefix so conversation loads never see it.
export const PREFS_KEY = 'slopchat-prefs';
export const MAX_RECENTS = 12;
export interface Prefs { recents: string[]; favs: string[] }

export const withRecent = (list: string[], emoji: string) => [emoji, ...list.filter((e) => e !== emoji)].slice(0, MAX_RECENTS);
export const toggled = (list: string[], emoji: string) => (list.includes(emoji) ? list.filter((e) => e !== emoji) : [...list, emoji]);

const clean = (v: unknown) => (Array.isArray(v) ? v.filter((e): e is string => typeof e === 'string') : []);

export async function loadPrefs(a: Area): Promise<Prefs> {
  const p = (await a.get(PREFS_KEY))[PREFS_KEY];
  return { recents: clean(p?.recents).slice(0, MAX_RECENTS), favs: clean(p?.favs) };
}

export const clearPrefs = (a: Area) => a.remove(PREFS_KEY);

export async function dropPref(a: Area, emoji: string) {
  const p = await loadPrefs(a);
  if (!p.recents.includes(emoji) && !p.favs.includes(emoji)) return;
  const without = (list: string[]) => list.filter((e) => e !== emoji);
  await a.set({ [PREFS_KEY]: { recents: without(p.recents), favs: without(p.favs) } });
}

export async function recordRecent(a: Area, emoji: string) {
  const p = await loadPrefs(a);
  await a.set({ [PREFS_KEY]: { ...p, recents: withRecent(p.recents, emoji) } });
}

export async function toggleFav(a: Area, emoji: string) {
  const p = await loadPrefs(a);
  await a.set({ [PREFS_KEY]: { ...p, favs: toggled(p.favs, emoji) } });
}
