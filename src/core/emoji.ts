// Emoji catalogue from emojibase-data (MIT), trimmed by scripts/gen-emoji.mjs. Loaded on first picker open.
export type Row = [emoji: string, label: string, tags: string, group: number];

export const GROUPS = [
  { g: 0, icon: '😀', name: 'Smileys' }, { g: 1, icon: '👍', name: 'People' }, { g: 3, icon: '🐻', name: 'Animals' },
  { g: 4, icon: '🍔', name: 'Food' }, { g: 5, icon: '🚗', name: 'Travel' }, { g: 6, icon: '⚽', name: 'Activities' },
  { g: 7, icon: '💡', name: 'Objects' }, { g: 8, icon: '❤️', name: 'Symbols' }, { g: 9, icon: '🏁', name: 'Flags' },
];

export const loadEmoji = async () => (await import('./emoji-data.json')).default as Row[];

// Every query word must occur in the label or tags; label-word-start hits rank first.
export function search(rows: Row[], q: string, limit = 200): Row[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits: { r: Row; s: number }[] = [];
  for (const r of rows) {
    const label = r[1].toLowerCase();
    const hay = `${label} ${r[2].toLowerCase()}`;
    if (!words.every((w) => hay.includes(w))) continue;
    hits.push({ r, s: words.every((w) => label.startsWith(w) || label.includes(` ${w}`)) ? 0 : 1 });
  }
  return hits.sort((a, b) => a.s - b.s).slice(0, limit).map((h) => h.r);
}
