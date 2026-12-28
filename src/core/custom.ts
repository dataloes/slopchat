import { dropPref } from './prefs';
import type { Area } from './ledger';

// User-imported reaction images: name -> small PNG data URL, one shared key, no platform prefix.
export const CUSTOM_KEY = 'slopchat-custom';
export const MAX_INPUT_BYTES = 256 * 1024;
export const MAX_SIDE = 64;
export const PNG_PREFIX = 'data:image/png;base64,';
export type Custom = Record<string, string>;

export const MAX_SOURCE_SIDE = 2048;
export const MAX_STORED_CHARS = 64 * 1024;

export const validName = (n: string) => n !== '__proto__' && /^[a-z0-9_-]{1,32}$/.test(n);
export const customId = (name: string) => `custom:${name}`;
export const nameOfId = (id: string) => (id.startsWith('custom:') ? id.slice(7) : null);

// Magic bytes decide the type; the file's declared type and name are not trusted.
export function sniff(b: Uint8Array): 'png' | 'jpeg' | 'gif' | 'webp' | null {
  const at = (o: number, s: string) => [...s].every((c, i) => b[o + i] === c.charCodeAt(0));
  if (b[0] === 0x89 && at(1, 'PNG\r\n') && b[6] === 0x1a && b[7] === 0x0a) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (at(0, 'GIF87a') || at(0, 'GIF89a')) return 'gif';
  if (at(0, 'RIFF') && at(8, 'WEBP')) return 'webp';
  return null;
}

// Entries that are not a valid name with a PNG data URL are dropped (storage is outside our control).
// No prototype, so a name like "constructor" is only present once added.
export function cleanCustom(raw: unknown): Custom {
  const out: Custom = Object.create(null);
  if (raw && typeof raw === 'object') for (const [n, u] of Object.entries(raw)) if (validName(n) && typeof u === 'string' && u.startsWith(PNG_PREFIX) && u.length <= MAX_STORED_CHARS) out[n] = u;
  return out;
}

export const loadCustom = async (a: Area) => cleanCustom((await a.get(CUSTOM_KEY))[CUSTOM_KEY]);

export async function addCustom(a: Area, name: string, dataUrl: string): Promise<string | null> {
  if (!validName(name)) return 'Name must be 1 to 32 characters: a-z, 0-9, _ or -.';
  if (!dataUrl.startsWith(PNG_PREFIX)) return 'Image is not a PNG.';
  if (dataUrl.length > MAX_STORED_CHARS) return 'Image is too large to store.';
  const c = await loadCustom(a);
  if (name in c) return `The name "${name}" is already used.`;
  try { await a.set({ [CUSTOM_KEY]: { ...c, [name]: dataUrl } }); } catch { return 'Your browser would not store it. Free some space and try again.'; }
  return null;
}

export async function removeCustom(a: Area, name: string) {
  const { [name]: _gone, ...rest } = await loadCustom(a);
  await a.set({ [CUSTOM_KEY]: rest });
  await dropPref(a, customId(name));
}

export const clearCustom = (a: Area) => a.remove(CUSTOM_KEY);

// Only our reaction records (platform-prefixed keys): everything else stays. Returns how many reactions went.
export async function clearReactions(a: Area) {
  const ours = Object.entries(await a.get(null)).filter(([k]) => /^(chatgpt|claude|fixture):/.test(k));
  if (ours.length) await a.remove(ours.map(([k]) => k));
  return ours.reduce((n, [, v]) => n + (Array.isArray(v) ? v.length : 0), 0);
}
