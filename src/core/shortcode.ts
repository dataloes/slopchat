// Inline :name: shortcodes: pure find/resolve, no DOM. Render-only; the composer is never touched.
export const NAME = /[a-z0-9_+-]{1,32}/;
const TOKEN = new RegExp(`:(${NAME.source}):`, 'g');
const WORD = /[\p{L}\p{N}]/u; // a letter or digit next to a colon means "not a shortcode" (12:30:45, a:b:c)

export type Resolved = { kind: 'emoji'; emoji: string } | { kind: 'custom'; url: string };
export type Resolver = (name: string) => Resolved | null;
export type Piece = string | { code: string; r: Resolved };

// Custom reactions win over bundled names; unknown names resolve to null and stay literal.
export const makeResolver = (emoji: Record<string, string>, custom: Record<string, string>): Resolver => (n) =>
  Object.hasOwn(custom, n) ? { kind: 'custom', url: custom[n]! } : Object.hasOwn(emoji, n) ? { kind: 'emoji', emoji: emoji[n]! } : null;

// Splits text into literal strings and resolved shortcodes; returns [text] when nothing resolves.
export function tokenize(text: string, resolve: Resolver): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  TOKEN.lastIndex = 0;
  for (let m: RegExpExecArray | null; (m = TOKEN.exec(text)); ) {
    const before = text[m.index - 1] ?? '';
    const after = text[m.index + m[0].length] ?? '';
    const r = before !== '\\' && !WORD.test(before) && !WORD.test(after) ? resolve(m[1]!) : null;
    if (!r) { TOKEN.lastIndex = m.index + 1; continue; } // retry from the next colon, e.g. in :x:smile:
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push({ code: m[0], r });
    at = m.index + m[0].length;
  }
  if (at < text.length || !out.length) out.push(text.slice(at));
  return out;
}
