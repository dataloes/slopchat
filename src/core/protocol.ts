export const MARKER_PREFIX = '⟦slopchat:';

export interface Sent { reactionId: string; token: string | null; targetId: string | null } // new form has token, old form has targetId

export function newToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => (n % 36).toString(36)).join('');
}

export function excerpt(text: string): string {
  const flat = text
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('[slopchat-react:'))
    .join(' ')
    .replace(/\s+/g, ' ')
    .replace(/"/g, "'")
    .replace(/[⟦⟧]/g, '')
    .trim();
  let out = '';
  for (const { segment } of new Intl.Segmenter().segment(flat)) {
    if (out.length + segment.length > 60) break;
    out += segment;
  }
  return out.trim();
}

export function compose(reactionId: string, glyph: string, token: string, about: { kind: 'last' } | { kind: 'earlier'; text: string }): string {
  let what = 'your last message';
  if (about.kind === 'earlier') {
    const start = excerpt(about.text);
    what = start ? `your message beginning "${start}"` : 'an earlier message of yours';
  }
  return `${MARKER_PREFIX}${reactionId}:#${token}⟧\nReacting with ${glyph} to ${what}.`;
}

const ID = '(custom:[a-z0-9_-]+|[^:⟧\\n]+)';
// Whole-message matches only; the site may join the two lines.
const NEW = new RegExp(`^${MARKER_PREFIX}${ID}:#([a-z0-9]{8})⟧\\s*Reacting with (.+?) to (?:your last message|your message beginning "[^"]*"|an earlier message of yours)\\.$`);
const OLD = new RegExp(`^${MARKER_PREFIX}${ID}:([^#⟧\\n][^⟧\\n]*)⟧\\s*Reacting with (.+?) to your message beginning "[^"]{0,60}"\\.$`);

export function parseSent(text: string, glyphOf: (reactionId: string) => string): Sent | null {
  const whole = text.trim();
  const now = NEW.exec(whole);
  const m = now ?? OLD.exec(whole);
  if (!m || glyphOf(m[1]!) !== m[3]) return null;
  return { reactionId: m[1]!, token: now ? m[2]! : null, targetId: now ? null : m[2]! };
}
