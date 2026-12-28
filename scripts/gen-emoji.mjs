// Regenerates src/core/emoji-data.json from emojibase-data (MIT): [emoji, label, tags, group] without skin variants.
import { readFileSync, writeFileSync } from 'node:fs';
const d = JSON.parse(readFileSync('node_modules/emojibase-data/en/data.json', 'utf8'));
const rows = d.filter((e) => e.group != null && e.group !== 2) // 2 = components (skin swatches, hair); null = lone regional letters
  .sort((a, b) => a.order - b.order)
  .map((e) => [e.emoji, e.label, (e.tags ?? []).join(' '), e.group]);
writeFileSync('src/core/emoji-data.json', JSON.stringify(rows));
console.log(rows.length);

// Shortcode names (emojibase github set) -> emoji, first name wins; same skip rules as above.
const gh = JSON.parse(readFileSync('node_modules/emojibase-data/en/shortcodes/github.json', 'utf8'));
const byHex = new Map(d.map((e) => [e.hexcode, e]));
const codes = {};
for (const [hex, v] of Object.entries(gh)) {
  const e = byHex.get(hex);
  if (!e || e.group == null || e.group === 2) continue;
  for (const s of [v].flat()) if (/^[a-z0-9_+-]{1,32}$/.test(s) && !(s in codes)) codes[s] = e.emoji;
}
writeFileSync('src/core/shortcodes.json', JSON.stringify(codes));
console.log(Object.keys(codes).length);
