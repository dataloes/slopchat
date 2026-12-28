import type { Tell } from '../core/types';
import { COPY } from './copy';
import { floating, follow } from './host';
import tokens from './tokens.css?raw';

const BASE = `
:host{all:initial;display:block;font:var(--sc-text)/var(--sc-leading) var(--sc-font);color:var(--sc-ink)}
*{box-sizing:border-box}
[hidden]{display:none!important}
button{all:unset;box-sizing:border-box;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;min-width:var(--sc-hit);min-height:var(--sc-hit);touch-action:manipulation;-webkit-tap-highlight-color:transparent}
button:focus-visible{outline:2px solid var(--sc-focus);outline-offset:2px;border-radius:var(--sc-r-pill)}
svg{width:20px;height:20px;flex:none;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.btn{padding:0 14px;border-radius:var(--sc-r-pill);background:var(--sc-blush);color:var(--sc-ink);font-weight:600;font-size:var(--sc-text-s);white-space:nowrap}
.btn:hover{background:var(--sc-hover)}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@media(forced-colors:active){button,.pill,.surface,.card,.strip{border:1px solid ButtonBorder!important}}
`;
export const sheet = (css: string) => tokens + BASE + css;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

const FACE = 'M6.5 3.5h6a4 4 0 0 1 4 4v5a4 4 0 0 1-4 4h-6a4 4 0 0 1-4-4v-5a4 4 0 0 1 4-4ZM7 8.2v1M12 8.2v1';
const ICON = {
  good: FACE + 'M6.8 11.9c1.4 1.6 3.9 1.6 5.3 0',
  oops: FACE + 'M7 13c1.2-1.3 3.8-1.3 5 0',
  check: 'M4.5 10.5l3.5 3.5 7.5-8',
};
export function icon(name: keyof typeof ICON): SVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 20 20');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', ICON[name]);
  s.append(p);
  return s;
}

const MESSAGE_CSS = `
:host{position:fixed;z-index:2147483647;top:64px;left:50%;transform:translateX(-50%);width:min(420px,calc(100vw - 16px));pointer-events:none}
.card{pointer-events:auto;display:flex;align-items:flex-start;gap:10px;padding:12px;border-radius:var(--sc-r-surface);background:var(--sc-paper);border:1px solid var(--sc-line);box-shadow:var(--sc-shadow);animation:drop var(--sc-slow) var(--sc-spring)}
@keyframes drop{from{opacity:0;transform:translateY(-14px) scale(.96)}}
.card>svg{width:26px;height:26px;color:var(--sc-berry);margin-top:4px}
.card p{flex:1;margin:0;min-width:0}
.card b,.card span{display:block}
.card span{color:var(--sc-soft)}
.btn{align-self:center}
`;

const textOf = (w: Tell): string => {
  switch (w.kind) {
    case 'refused': return COPY.refused[w.why];
    case 'cancelled': return `${COPY.cancelled[w.why]}\n${w.left ? COPY.left : COPY.taken}`;
    case 'no-messages': return COPY.noMessages;
    default: return COPY[w.kind];
  }
};

let back: HTMLElement | null = null; // where focus was before it moved into the card
let speak: ReturnType<typeof setTimeout> | undefined;

function close(card: Element): void {
  const held = card.contains((card.getRootNode() as ShadowRoot).activeElement);
  card.remove();
  if (held && back?.isConnected) back.focus({ preventScroll: true });
  back = null;
}

export function tell(what: Tell, at?: Element): void {
  const host = floating('message', sheet(MESSAGE_CSS));
  const root = host.shadowRoot!;
  let live = root.querySelector('.sr');
  if (!live) root.append(live = el('div', { className: 'sr', role: 'status' }));
  follow(host, at ?? document.body);
  const old = root.querySelector('.card');
  if (old) close(old);
  const text = textOf(what);
  // Filled a task later: a screen reader only speaks changes to a region it already has, even a repeated sentence.
  clearTimeout(speak);
  live.textContent = '';
  speak = setTimeout(() => { live.textContent = text; });
  if (what.kind === 'sent') return;
  const [first = '', second = ''] = text.split('\n');
  const ok = el('button', { className: 'btn', textContent: 'OK', ariaLabel: 'OK, close this message' });
  const card = el('div', { className: 'card' }, icon(what.kind === 'refused' && what.why === 'restored' ? 'good' : 'oops'), el('p', {}, el('b', { textContent: first }), el('span', { textContent: second })), ok);
  const bye = () => { close(card); clearTimeout(speak); live.textContent = ''; };
  ok.onfocus = (e) => { if (e.relatedTarget) back = e.relatedTarget as HTMLElement; };
  ok.onclick = bye;
  card.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); bye(); } };
  root.append(card);
}

export function stopMessages(): void {
  clearTimeout(speak);
  back = null;
  document.body.querySelector(':scope > [data-slopchat-message]')?.remove();
}
