// Model-emitted reactions: parse assistant text as data. Never executes, fetches or renders anything itself.
export type Target = { kind: 'last' } | { kind: 'quote'; quote: string };
export interface ReactEvent { emoji: string[]; to: Target }
export type Parsed = { ok: true; events: ReactEvent[] } | { ok: false; reason: string };

export const MAX_EMOJI = 5;
const LINE = /^\[slopchat-react: (.+?) \| to: (?:(last)|"([^"]{1,60})")\]$/;
// One grapheme: flag, tag flag, keycap, or pictographic with optional modifier/VS16, ZWJ-joined.
const TAG_FLAG = String.raw`\u{1F3F4}[\u{E0020}-\u{E007E}]+\u{E007F}`;
// ©, ® and ™ are ordinary text unless VS16 asks for the emoji.
const PIC = String.raw`(?![\u00A9\u00AE\u2122](?!\uFE0F))` + String.raw`\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})?`;
const EMOJI = new RegExp(String.raw`^(?:\p{Regional_Indicator}{2}|${TAG_FLAG}|[0-9#*]️?⃣|${PIC}(?:‍${PIC})*)$`, 'u');
const seg = new Intl.Segmenter('en', { granularity: 'grapheme' });

const emojiOnly = (payload: string) => {
  const out: string[] = [];
  for (const tok of payload.split(/\s+/)) {
    for (const { segment } of seg.segment(tok)) {
      if (!EMOJI.test(segment)) return null;
      out.push(segment);
    }
  }
  return out.length ? out : null;
};

// All-or-nothing: one bad reaction line rejects the whole message, so nothing half-renders.
export function parseReactions(text: string): Parsed {
  const events: ReactEvent[] = [];
  let fence = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const mark = /^(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark) {
      if (!fence) fence = mark;
      else if (mark.startsWith(fence)) fence = '';
      continue;
    }
    if (fence ||line.startsWith('>') || !line.startsWith('[slopchat-react')) continue;
    const m = LINE.exec(line);
    if (!m) return { ok: false, reason: 'malformed line' };
    const emoji = emojiOnly(m[1]!);
    if (!emoji) return { ok: false, reason: 'payload is not emoji only' };
    events.push({ emoji, to: m[2] ? { kind: 'last' } : { kind: 'quote', quote: m[3]! } });
  }
  if (events.reduce((n, e) => n + e.emoji.length, 0) > MAX_EMOJI) return { ok: false, reason: `more than ${MAX_EMOJI} emoji` };
  return { ok: true, events };
}

const UNSAFE = 'pre,code,blockquote,img,video,svg,canvas,table,a,button,input';

// textContent with <br> as a line break.
const lineText = (n: Node): string =>
  n.nodeName === 'BR' ? '\n' : n.nodeType === Node.TEXT_NODE ? n.nodeValue! : Array.from(n.childNodes, lineText).join('');

const hasOwnText = (el: Element) => Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && n.nodeValue!.trim());

// Every non-blank line is a reaction line, and the parser accepts them all.
const onlyReactions = (text: string) => {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.length > 0 && lines.every((l) => LINE.test(l)) && parseReactions(text).ok;
};

// The outermost elements inside `root` that hold reaction lines and nothing else, so hiding one loses nothing.
// shortcut: a line sharing a paragraph with other words stays visible; hiding it would mean editing the site's text nodes.
export function reactionBlocks(root: Element): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const el of root.querySelectorAll<HTMLElement>('*')) {
    if (out.some((o) => o.contains(el)) || el.closest(UNSAFE) || el.querySelector(UNSAFE)) continue;
    // An element beside loose text is part of that sentence, not a line of its own.
    if (!hasOwnText(el.parentElement!) && onlyReactions(lineText(el))) out.push(el);
  }
  return out;
}

const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

// Exactly one human message, or a reason. `humans` are in page order.
export function resolveTarget(to: Target, humans: { id: string; text: string }[]): { id: string } | { reason: string } {
  if (to.kind === 'last') return humans.length ? { id: humans[humans.length - 1]!.id } : { reason: 'no human message' };
  const q = norm(to.quote);
  const hits = q ? humans.filter((h) => norm(h.text).startsWith(q)) : [];
  if (hits.length === 1) return { id: hits[0]!.id };
  return { reason: hits.length ? 'quote matches several messages' : 'quote matches no message' };
}
