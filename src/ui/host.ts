// How our own elements are added, recognised and coloured on a chat page.

export const HIDDEN = 'data-slopchat-hidden';

const marked = (e: Element) => e.getAttributeNames().some((a) => a !== HIDDEN && a.startsWith('data-slopchat-'));

export function isOurs(n: Node): boolean {
  for (let x: Node | null = n; x; x = x instanceof ShadowRoot ? x.host : x.parentNode) {
    if (x instanceof Element && marked(x)) return true;
  }
  return false;
}

export function hide(e: Element): void { e.setAttribute(HIDDEN, ''); }
export function show(e: Element): void { e.removeAttribute(HIDDEN); }

const prefersDark = () => globalThis.matchMedia?.('(prefers-color-scheme: dark)');

// Any CSS colour notation to RGB, by painting one pixel. null when the canvas cannot read it.
function paint(color: string): number[] | null {
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  // an invalid colour leaves fillStyle as it was, so two different sentinels stay different
  const read = (sentinel: string) => { ctx.fillStyle = sentinel; ctx.fillStyle = color; return ctx.fillStyle; };
  if (read('#000') !== read('#fff')) return null;
  ctx.fillRect(0, 0, 1, 1);
  return [...ctx.getImageData(0, 0, 1, 1).data];
}

// Light text means a dark surface, so no walk up the page is needed.
export function schemeOf(e: Element): 'light' | 'dark' {
  const color = getComputedStyle(e).color;
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(color)?.slice(1).map(Number) ?? paint(color);
  if (!rgb) return prefersDark()?.matches ? 'dark' : 'light';
  const [r, g, b] = rgb as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 128 ? 'dark' : 'light';
}

function create(kind: string, css: string): HTMLElement {
  const host = document.createElement('div');
  host.setAttribute(`data-slopchat-${kind}`, '');
  const style = document.createElement('style');
  style.textContent = css;
  host.attachShadow({ mode: 'open' }).append(style);
  return host;
}

// Our hosts stack after the target in any order.
export function hostAfter(target: Element, kind: string, css: string): HTMLElement {
  for (let n = target.nextElementSibling; n && marked(n); n = n.nextElementSibling) {
    if (n.hasAttribute(`data-slopchat-${kind}`)) return n as HTMLElement;
  }
  const host = create(kind, css);
  target.after(host);
  return host;
}

export function floating(kind: string, css: string): HTMLElement {
  const found = document.body.querySelector<HTMLElement>(`:scope > [data-slopchat-${kind}]`);
  return found ?? document.body.appendChild(create(kind, css));
}

export function follow(host: HTMLElement, of: Element): void {
  host.style.colorScheme = schemeOf(of);
}

// One own row under a message holds all our parts for it, in PARTS order. The parts live in the row's shadow root.
const ROW = ':host{all:initial;display:flex;flex-wrap:wrap;align-items:flex-start;gap:4px;align-self:stretch;margin-top:4px}';
const PARTS = ['react', 'badges', 'reveal', 'note'];
function rowOf(target: Element): HTMLElement | null {
  for (let n = target.nextElementSibling; n && isOurs(n); n = n.nextElementSibling) if (n.hasAttribute('data-slopchat-row')) return n as HTMLElement;
  return null;
}
export const partOf = (target: Element, kind: string) => rowOf(target)?.shadowRoot!.querySelector<HTMLElement>(`[data-slopchat-${kind}]`) ?? null;
export function part(target: Element, kind: string, css: string): HTMLElement {
  const root = hostAfter(target, 'row', ROW).shadowRoot!;
  const before = PARTS.slice(0, PARTS.indexOf(kind)).reverse().map((k) => partOf(target, k)).find(Boolean) ?? root.querySelector('style')!;
  const h = hostAfter(before, kind, css);
  follow(h, target);
  return h;
}
export function drop(target: Element, kind: string): void { // the empty row goes too
  const row = rowOf(target);
  partOf(target, kind)?.remove();
  if (row?.shadowRoot!.childElementCount === 1) row.remove();
}

// Colours every host of ours again, each from what it sits by.
export function followAll(composer: Element | null): void {
  for (const host of document.querySelectorAll<HTMLElement>('[data-slopchat-row],[data-slopchat-glyphs]')) {
    let by = host.previousElementSibling;
    while (by && isOurs(by)) by = by.previousElementSibling;
    const of = by ?? host.parentElement!;
    if (host.hasAttribute('data-slopchat-glyphs')) follow(host, of);
    else for (const p of host.shadowRoot!.children) if (p instanceof HTMLDivElement) follow(p, of); // not the style
  }
  for (const kind of ['insert', 'picker', 'mark', 'message']) {
    const host = document.body.querySelector<HTMLElement>(`:scope > [data-slopchat-${kind}]`);
    if (host) follow(host, (kind === 'insert' && composer) || document.body);
  }
}

export function onThemeChange(cb: () => void): () => void {
  const observer = new MutationObserver((records) => {
    if (records.some(({ attributeName: a }) => a === 'class' || a === 'style' || a?.startsWith('data-'))) cb();
  });
  for (const e of [document.documentElement, document.body]) observer.observe(e, { attributes: true });
  const system = prefersDark();
  system?.addEventListener('change', cb);
  return () => { observer.disconnect(); system?.removeEventListener('change', cb); };
}
