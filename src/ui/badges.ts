import type { BadgeItem, Turn } from '../core/types';
import { drop, part, partOf } from './host';
import { el, icon, sheet } from './messages';

const BADGE_CSS = `
:host{flex:1 1 0}
.list{display:flex;flex-wrap:wrap;gap:0 4px}
.end .list{justify-content:flex-end}
.badge{color:var(--sc-ink)}
.pill{display:inline-flex;align-items:center;gap:5px;height:var(--sc-pill);padding:0 10px 0 8px;border-radius:var(--sc-r-pill);border:1px solid var(--sc-line);font-size:var(--sc-text-s);white-space:nowrap;transition:background var(--sc-fast)}
.pill i{font-style:normal;font-size:1.25em;line-height:1}
.pill img{width:1.35em;height:1.35em;object-fit:contain}
.pill svg{width:13px;height:13px;stroke-width:2.4;color:var(--sc-berry);margin-left:-1px}
.you .pill{background:var(--sc-blush)}
.assistant .pill{background:var(--sc-paper)}
.unknown .pill{border:1.5px dashed var(--sc-berry);font-weight:600}
.badge:hover .pill,.badge[aria-expanded=true] .pill{background:var(--sc-hover)}
.new .pill i,.new .pill img{animation:pop var(--sc-slow) var(--sc-spring)}
@keyframes pop{from{transform:scale(.3) rotate(-24deg)}}
.dot{width:6px;height:6px;border-radius:50%;background:var(--sc-berry)}
@media(prefers-reduced-motion:no-preference){.dot{animation:beat 1.1s ease-in-out infinite alternate}@keyframes beat{to{opacity:.25}}}
.strip{width:min(100%,360px);min-width:min(240px,100vw - 40px);margin:4px 0 6px;padding:10px 12px;border-radius:var(--sc-r-card);background:var(--sc-paper);border:1px solid var(--sc-line);color:var(--sc-ink)}
.end .strip{margin-left:auto}
.strip p{margin:0 0 8px}.strip p:last-child{margin:0}
.strip .do{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px}
.strip small{font-size:var(--sc-text-s);color:var(--sc-soft)}
`;
const REVEAL_CSS = `
:host{flex:none;margin-inline-start:auto}
@media(max-width:840px),(pointer:coarse){:host{margin-inline-end:calc(max(32px,var(--sc-hit)) + 8px)}}
button{color:var(--sc-soft);font-size:var(--sc-text-s);padding:0 6px;text-decoration:underline dotted;text-underline-offset:3px}
button:hover{color:var(--sc-berry);text-decoration-style:solid}
`;
const NOTE_CSS = `
:host{flex:1 0 100%}
p{margin:2px 0;color:var(--sc-soft);font-size:var(--sc-text-s)}
`;

/* Badges and reveal links are one group with one tab stop. */
const group = () => [...document.querySelectorAll('[data-slopchat-row]')]
  .flatMap((r) => [...r.shadowRoot!.querySelectorAll('[data-slopchat-badges],[data-slopchat-reveal]')])
  .flatMap((h) => [...h.shadowRoot!.querySelectorAll<HTMLButtonElement>('.badge,.reveal')]);
const focused = (b: Element) => (b.getRootNode() as ShadowRoot).activeElement === b;
const hold = (all: HTMLButtonElement[], held: Element | undefined) => all.forEach((b) => { b.tabIndex = b === held ? 0 : -1; });

let due = false;
function oneStop(): void { // once per batch
  if (due) return;
  due = true;
  queueMicrotask(() => {
    due = false;
    const all = group();
    hold(all, all.find(focused) ?? all.at(-1));
  });
}

function member(cls: string): HTMLButtonElement {
  const b = el('button', { className: cls, tabIndex: -1 });
  b.onfocus = () => hold(group(), b);
  b.onkeydown = (e) => {
    const all = group();
    const i = all.indexOf(b);
    const to = ({ ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: all.length - 1 } as Record<string, number>)[e.key];
    if (to === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    all[Math.max(0, Math.min(to, all.length - 1))]!.focus();
  };
  return b;
}

type Face = { text: string; img?: string };
interface Badge { item: BadgeItem; face: Face; target: Element; trusted: (e: Event) => boolean; sig: string }
// Kept here, never in attributes the page can read.
const data = new WeakMap<Element, Badge>();
const stripSig = new WeakMap<Element, string>();
const byKey = new WeakMap<Element, Map<string, HTMLButtonElement>>();
let opened: HTMLButtonElement | null = null; // the one badge on the page whose strip is open

const STATE = { sending: 'sending', sent: 'sent', unknown: 'not confirmed' };

function draw(b: HTMLButtonElement, { item, face }: Badge, fresh: boolean): void {
  const who = item.from;
  const name = face.text.replace(/^:(.+):$/, '$1');
  const pill = el('span', { className: 'pill' }, face.img ? el('img', { src: face.img, alt: '' }) : el('i', { textContent: face.text }), who === 'you' ? 'you' : 'assistant');
  if (who === 'you' && item.state === 'sent') pill.append(icon('check'));
  if (who === 'you' && item.state === 'sending') pill.append(' · sending', el('span', { className: 'dot' }));
  if (who === 'you' && item.state === 'unknown') pill.append(' · not confirmed');
  b.className = `badge ${who} ${who === 'you' ? item.state : ''}${fresh ? ' new' : ''}`;
  b.replaceChildren(pill);
  b.ariaLabel = who === 'you' ? `You reacted with ${name}, ${STATE[item.state]}` : `The assistant reacted with ${name}`;
  b.title = b.ariaLabel;
}

// Takes the badge away and puts focus on its neighbour.
function take(b: HTMLButtonElement, run: (item: BadgeItem) => void): void {
  const { item, target } = data.get(b)!;
  const all = group();
  const i = all.indexOf(b);
  const next = all[i + 1] ?? all[i - 1] ?? partOf(target, 'react')?.shadowRoot!.querySelector('button');
  opened = null;
  strip(b.closest('.wrap')!);
  run(item);
  next?.focus();
}

function strip(wrap: Element): void {
  const b = opened && wrap.contains(opened) ? opened : null;
  for (const x of wrap.querySelectorAll('.badge')) x.ariaExpanded = String(x === b);
  const had = wrap.querySelector('.strip');
  if (!b) return had?.remove();
  const { item, face } = data.get(b)!;
  const sig = JSON.stringify([item.key, item.from, item.state, face.text]);
  if (had && stripSig.get(had) === sig) return;
  const refocus = had?.contains((wrap.getRootNode() as ShadowRoot).activeElement);
  had?.remove();

  const g = face.text;
  const s = el('div', { className: 'strip' });
  const say = (text: string) => s.append(el('p', { textContent: text }));
  const offer = (label: string, run: (item: BadgeItem) => void, aside?: string) => {
    const act = el('button', { className: 'btn', textContent: label });
    act.onclick = (e) => { if (data.get(b)!.trusted(e)) take(b, run); };
    s.append(el('div', { className: 'do' }, act, ...(aside ? [el('small', { textContent: aside })] : [])));
  };
  if (item.from === 'assistant') {
    say(`The assistant reacted with ${g}. It wrote this in its reply.`);
    offer('Remove badge', (i) => i.remove(), 'The reply stays as it is.');
  } else if (item.state === 'sending') {
    say(`Sending ${g}. The badge changes when the message shows up in this chat.`);
  } else if (item.state === 'sent') {
    say(`You reacted with ${g}. It is in this chat as a short message.`);
    offer('Remove badge', (i) => i.remove(), 'The message stays in the chat.');
  } else {
    say(`Slopchat has not seen your ${g} in this chat. Look for it below. If it is not there, say so and you can try again.`);
    offer('It was not sent', (i) => i.resolve?.());
  }
  stripSig.set(s, sig);
  wrap.append(s);
  if (refocus) b.focus();
}

function toggle(b: HTMLButtonElement): void {
  const was = opened;
  opened = was === b ? null : b;
  if (was && was !== b) { const w = was.closest('.wrap'); if (w) strip(w); }
  strip(b.closest('.wrap')!);
}

export function badges(t: Turn, items: BadgeItem[], face: (reactionId: string) => Face, trusted = (e: Event) => e.isTrusted): void {
  if (!items.length) { drop(t.el, 'badges'); return oneStop(); }
  const root = part(t.el, 'badges', sheet(BADGE_CSS)).shadowRoot!;
  let wrap = root.querySelector('.wrap');
  const arriving = !!wrap; // a badge joining a row that is already there pops once
  if (!wrap) {
    wrap = el('div', { className: `wrap${t.role === 'user' ? ' end' : ''}` }, el('div', { className: 'list', role: 'group', ariaLabel: 'Reactions' }));
    wrap.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key !== 'Escape' || !opened || !wrap!.contains(opened)) return;
      e.stopPropagation();
      const b = opened;
      toggle(b);
      b.focus();
    });
    root.append(wrap);
  }
  const list = wrap.querySelector('.list')!;
  const old = byKey.get(list) ?? new Map<string, HTMLButtonElement>();
  const next = new Map<string, HTMLButtonElement>();
  for (const item of items) {
    let b = old.get(item.key);
    const fresh = !b && arriving;
    if (!b) {
      const made = member('badge');
      made.onclick = () => toggle(made);
      b = made;
    }
    const f = face(item.reactionId);
    const badge: Badge = { item, face: f, target: t.el, trusted, sig: JSON.stringify([item.from, item.state, f.text, f.img]) };
    if (data.get(b)?.sig !== badge.sig) draw(b, badge, fresh);
    data.set(b, badge);
    next.set(item.key, b);
  }
  byKey.set(list, next);
  // Only move what is out of place: moving a node drops its focus.
  const held = root.activeElement as HTMLElement | null;
  const nodes = [...next.values()];
  for (const x of [...list.children]) if (!nodes.includes(x as HTMLButtonElement)) x.remove();
  nodes.forEach((b, i) => { if (list.children[i] !== b) list.insertBefore(b, list.children[i] ?? null); });
  strip(wrap);
  if (held?.isConnected && root.activeElement !== held) held.focus({ preventScroll: true });
  oneStop();
}

export function reveal(at: Element, state: { shown: boolean; toggle(): void } | null): void {
  if (!state) { drop(at, 'reveal'); return oneStop(); }
  const root = part(at, 'reveal', sheet(REVEAL_CSS)).shadowRoot!;
  let b = root.querySelector('button');
  if (!b) root.append(b = member('reveal'));
  b.textContent = state.shown ? 'Tuck away' : 'Show reaction text';
  b.ariaExpanded = String(state.shown);
  b.onclick = () => state.toggle();
  oneStop();
}

export function note(t: Turn, reason: string | null): void {
  if (!reason) return drop(t.el, 'note');
  const root = part(t.el, 'note', sheet(NOTE_CSS)).shadowRoot!;
  let p = root.querySelector('p');
  if (!p) root.append(p = el('p'));
  p.textContent = `The assistant tried to react, but Slopchat could not read it (${reason}).`;
}
