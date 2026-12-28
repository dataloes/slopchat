// The React entry under each assistant reply, the insert button by the message box, and what the picker shares with them.
import { isMac } from '../core/chord';
import type { Turn } from '../core/types';
import { floating, follow, part } from './host';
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

export const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]
): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
};

const FACE = 'M6.5 3.5h6a4 4 0 0 1 4 4v5a4 4 0 0 1-4 4h-6a4 4 0 0 1-4-4v-5a4 4 0 0 1 4-4ZM7 8.2v1M12 8.2v1';
const ICON = {
  react: 'M11 3.5H6.5a4 4 0 0 0-4 4v5a4 4 0 0 0 4 4h6a4 4 0 0 0 4-4V10M6.9 8.2v1M12 8.2v1M6.8 11.9c1.4 1.6 3.9 1.6 5.3 0M16.2 2.2v5M13.7 4.7h5',
  off: FACE + 'M7 12.4h5',
  more: 'M5 8l5 5 5-5',
  star: 'M10 2.8l2.2 4.5 5 .7-3.6 3.5.8 5L10 14.1l-4.4 2.4.8-5L2.8 8l5-.7Z',
  insert: 'M3.5 3.5h4M3.5 16.5h4M5.5 3.5v13M13.6 5.8a4.2 4.2 0 1 0 .01 0M12.2 9v.7M15 9v.7M11.9 11.4c.9 1.1 2.5 1.1 3.4 0',
};
export function icon(name: keyof typeof ICON): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 20 20');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', ICON[name]);
  s.append(p);
  return s;
}

/** The first words a person can see; tucked-away lines do not count. */
export function opening(e: Element): string {
  const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
  const words: string[] = [];
  while (walk.nextNode()) {
    const n = walk.currentNode as Text;
    if (!n.parentElement!.closest('[data-slopchat-hidden]')) words.push(n.data);
  }
  const t = words.join(' ').replace(/\s+/g, ' ').trim();
  return t.length > 40 ? `${t.slice(0, 40).trimEnd()}…` : t;
}

/** Arrow keys over buttons that share one tab stop. No wrap. */
export function rove(e: KeyboardEvent, all: HTMLElement[]): void {
  const i = all.indexOf(e.composedPath()[0] as HTMLElement);
  const to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: all.length - 1 }[e.key];
  if (to === undefined || i < 0) return;
  e.preventDefault();
  e.stopPropagation();
  const b = all[Math.max(0, Math.min(to, all.length - 1))]!;
  for (const x of all) x.tabIndex = x === b ? 0 : -1;
  b.focus();
}

const ENTRY_CSS = `
:host{flex:none}
button{gap:6px;color:var(--sc-soft)}
.pill{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-width:var(--sc-pill);height:var(--sc-pill);padding:0 4px;border-radius:var(--sc-r-pill);font-size:var(--sc-text-s);font-weight:600;transition:background var(--sc-fast),color var(--sc-fast)}
.word{display:none;padding-right:6px}
:host .newest .word,.why .word{display:inline}
button:hover .pill,button[aria-expanded=true] .pill{background:var(--sc-blush);color:var(--sc-berry)}
button:hover svg{transform:rotate(-7deg)}
svg{transition:transform var(--sc-slow) var(--sc-spring)}
button[aria-disabled=true]{cursor:default}
button[aria-disabled=true] .pill{background:none;color:var(--sc-soft);font-weight:400}
button[aria-disabled=true] svg{transform:none}
`;
const OFF = 'Can’t react here: the chat does not say which message this is.';

const entries = () => [...document.querySelectorAll('[data-slopchat-row]')].flatMap((r) => {
  const b = r.shadowRoot!.querySelector('[data-slopchat-react]')?.shadowRoot!.querySelector('button');
  return b ? [b] : [];
});

let queued = false;
// The newest reply shows the word and owns the tab stop, unless the person is already among the entries.
function settle() {
  queued = false;
  const all = entries();
  const held = all.some((x) => (x.getRootNode() as ShadowRoot).activeElement === x);
  all.forEach((x, i) => {
    const last = i === all.length - 1;
    x.classList.toggle('newest', last && x.getAttribute('aria-disabled') !== 'true');
    if (!held) x.tabIndex = last ? 0 : -1;
  });
}

export function entry(t: Turn, enabled: boolean, open: (t: Turn, from: HTMLElement) => void): void {
  const host = part(t.el, 'react', sheet(ENTRY_CSS));
  let b = host.shadowRoot!.querySelector('button');
  if (!b) {
    const made = el('button', { type: 'button' }, el('span', { class: 'pill' }, icon('react'), el('span', { class: 'word' })));
    made.tabIndex = -1;
    made.onkeydown = (e) => rove(e, entries());
    host.shadowRoot!.append(made);
    b = made;
  }
  b.querySelector('svg')!.replaceWith(icon(enabled ? 'react' : 'off'));
  b.querySelector('.word')!.textContent = enabled ? 'React' : OFF;
  b.setAttribute('aria-disabled', String(!enabled));
  b.setAttribute('aria-label', enabled ? `React to “${opening(t.el)}”` : `${OFF} “${opening(t.el)}”`);
  b.title = enabled ? 'React' : OFF;
  if (enabled) {
    b.classList.remove('why');
    b.setAttribute('aria-haspopup', 'dialog');
    if (!b.hasAttribute('aria-expanded')) b.setAttribute('aria-expanded', 'false');
  } else {
    b.removeAttribute('aria-haspopup');
    b.removeAttribute('aria-expanded');
  }
  const button = b;
  b.onclick = (e) => {
    if (!enabled) return void button.classList.toggle('why');
    button.dataset.by = e.detail === 0 ? 'key' : 'press';
    open(t, button);
  };
  if (!queued) {
    queued = true;
    queueMicrotask(settle);
  }
}

const INSERT_CSS = `
:host{position:fixed;z-index:2147483645}
button{width:max(32px,var(--sc-hit));height:max(32px,var(--sc-hit));border-radius:var(--sc-r-cell);color:var(--sc-soft);border:1.5px dashed transparent;transition:color var(--sc-fast),background var(--sc-fast)}
button:hover,button:focus-visible{color:var(--sc-ink);background:var(--sc-insert);border-color:var(--sc-field-line);border-radius:var(--sc-r-cell)}
.near button{background:var(--sc-insert);border-color:var(--sc-field-line)}
`;
let insertWatch: ResizeObserver | undefined;

export function insertButton(composer: HTMLElement | null, press: () => void): void {
  insertWatch?.disconnect();
  if (!composer) return void document.body.querySelector(':scope > [data-slopchat-insert]')?.remove();
  const host = floating('insert', sheet(INSERT_CSS));
  let b = host.shadowRoot!.querySelector('button');
  if (!b) {
    b = el('button', {
      type: 'button', title: `Insert an emoji (${isMac() ? '⌘+;' : 'Ctrl+;'})`, 'aria-label': 'Insert an emoji into your draft',
      'aria-haspopup': 'dialog', 'aria-keyshortcuts': 'Control+; Meta+;',
    }, icon('insert'));
    host.shadowRoot!.append(el('span', {}, b));
  }
  const button = b;
  b.onpointerdown = (e) => e.preventDefault(); // the message box keeps its caret
  b.onclick = press;
  const box = composer.closest('form,fieldset') ?? composer;
  const put = () => {
    follow(host, composer);
    const r = box.getBoundingClientRect();
    const size = button.offsetWidth;
    const beside = innerWidth - r.right >= size + 16;
    button.parentElement!.className = beside ? '' : 'near'; // over the transcript it needs its own ground
    host.style.left = `${beside ? r.right + 8 : r.right - size}px`;
    host.style.top = `${beside ? r.bottom - size - 6 : r.top - size - 6}px`;
  };
  put();
  if (!globalThis.ResizeObserver) return;
  insertWatch = new ResizeObserver(put);
  insertWatch.observe(box);
  insertWatch.observe(document.documentElement);
}
