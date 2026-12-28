import type { Site, Turn } from '../core/types';
import { isOurs } from '../ui/host';
import { findComposer, watchComposition } from './compose';

// Every site-specific string lives in one block per site file. Unverified guesses are marked there.
export interface SiteSelectors {
  assistant: string; // assistant message content elements
  user: string; // human message content elements
  turn: string; // optional wider wrapper of one turn; hidden instead of the bare message when it matches
  messageId: string; // attribute holding a stable message id
  editor: string; // the composer
  send: string; // send button
  stop: string; // stop-streaming button, present only while a reply streams
  convPath: RegExp; // group 1 = conversation id, matched on location path and query
  transcript: string;
  composerRoot: string;
  pending: string;
}

const BLOCKS = 'address,article,aside,blockquote,br,dd,div,dl,dt,figcaption,figure,footer,h1,h2,h3,h4,h5,h6,header,hr,li,ol,p,pre,section,table,td,th,tr,ul';

type Found = Turn & { blocks: Element[] };

function read(t: Turn, drop: string): string {
  const c = t.el.cloneNode(true) as Element;
  c.querySelectorAll('*').forEach((n) => { if (n.matches('.sr-only') || isOurs(n)) n.remove(); });
  c.querySelectorAll(BLOCKS).forEach((n) => { n.before('\n'); n.after('\n'); });
  if (drop) c.querySelectorAll(drop).forEach((n) => n.remove());
  return (c.textContent ?? '').replace(/\n{2,}/g, '\n').trim();
}

export function makeSite(platform: string, s: SiteSelectors): Site {
  const any = `${s.assistant}, ${s.user}`;
  if (typeof document !== 'undefined') watchComposition();

  // Exactly one distinct word is the id. Several: only the one the element itself also carries in an attribute.
  const idOf = (el: Element) => {
    const words = new Set(el.closest(`[${s.messageId}]`)?.getAttribute(s.messageId)?.split(/\s+/).filter(Boolean));
    if (words.size <= 1) return [...words][0] ?? null;
    const own = new Set([...el.attributes].map((a) => a.value).filter((v) => words.has(v)));
    return own.size === 1 ? [...own][0]! : null;
  };

  // shortcut: every call scans the whole page; cache per tracker flush if long chats make it slow.
  function scan(): Found[] {
    // Blocks of one role inside one id container are one message; its last block stands for it.
    const messages = new Map<Element, Partial<Record<Turn['role'], Element[]>>>();
    const order: { role: Turn['role']; blocks: Element[] }[] = [];
    for (const el of document.querySelectorAll(any)) {
      if (isOurs(el) || el.parentElement?.closest(any)) continue;
      const role = el.matches(s.assistant) ? 'assistant' : 'user';
      const box = el.closest(`[${s.messageId}]`) ?? el;
      const roles = messages.get(box) ?? {};
      messages.set(box, roles);
      const blocks = roles[role];
      if (blocks) blocks.push(el);
      else order.push({ role, blocks: (roles[role] = [el]) });
    }
    const turns: Found[] = order.map(({ role, blocks }) => {
      const el = blocks.at(-1)!;
      return { id: idOf(el), role, el, row: el, blocks };
    });

    const rows = new Map<Element, Set<Found>>();
    const ids = new Map<string, number>();
    for (const t of turns) {
      if (t.id) ids.set(t.id, (ids.get(t.id) ?? 0) + 1);
      if (!s.turn) continue;
      for (const b of t.blocks) {
        for (let r = b.closest(s.turn); r; r = r.parentElement?.closest(s.turn) ?? null) rows.set(r, (rows.get(r) ?? new Set()).add(t));
      }
    }
    for (const t of turns) {
      if (t.id && ids.get(t.id)! > 1) t.id = null;
      const r = s.turn ? t.el.closest(s.turn) : null;
      if (r && t.role === 'user' && rows.get(r)!.size === 1) t.row = r;
    }
    return turns;
  }

  const strip = ({ blocks: _, ...t }: Found): Turn => t;

  return {
    platform,
    conversationId() {
      const url = location.pathname + location.search;
      const m = s.convPath.exec(url);
      if (!m) return null;
      // `&` ends an id only when the id itself came from the query.
      const next = url.charAt(m.index + m[0].length);
      const ok = next === '' || '/?#'.includes(next) || (next === '&' && /^[?&]/.test(m[0]));
      return ok ? m[1]! : null;
    },
    transcript: () => document.querySelector(s.transcript),
    turns: () => scan().map(strip),
    turnOf(n) {
      const t = scan().find((t) => t.row.contains(n) || t.blocks.some((b) => b.contains(n)));
      return t ? strip(t) : null;
    },
    text: (t) => read(t, ''),
    prose: (t) => read(t, 'pre,code,blockquote'),
    composer: () => findComposer({ ...s, notIn: s.turn ? `${any}, ${s.turn}` : any }),
  };
}
