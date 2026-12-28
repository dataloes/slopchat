// Draws shortcodes over the site's text: the text is made transparent by a highlight and the glyph is painted
// in an own element after the message. No node the site owns is touched.
import { follow } from '../ui/host';
// ?raw, not ?inline: the bundler rewrites light-dark() into something an inline color-scheme does not switch.
import tokens from '../ui/tokens.css?raw';
import { tokenize, type Resolved, type Resolver } from './shortcode';

const NAME = 'slopchat-code';
const GLYPH_CSS = `
:host{all:initial;display:block;position:relative;height:0;pointer-events:none}
.code{position:absolute;display:flex;align-items:center;justify-content:center;gap:.3em;box-sizing:border-box;padding:0 .3em;border-radius:var(--sc-r-code);background:var(--sc-blush);color:var(--sc-ink);font-family:var(--sc-font);line-height:1;white-space:nowrap;overflow:hidden}
.long{justify-content:flex-start}
.code i{font-style:normal;font-size:.8em}
.code small{font-size:.78em;overflow:hidden;text-overflow:ellipsis;line-height:1.3}
.code img{height:.95em;width:.95em;object-fit:contain}
`;
const SKIP =
  'code,pre,a,table,textarea,input,script,style,[contenteditable]:not([contenteditable=false]),.sr-only,[data-slopchat-badges],[data-slopchat-note]';

export interface Glyphs { draw(message: Element): number; clear(message: Element): void; stop(): void }

type Drawing = { host?: HTMLElement; ranges: Range[] };

export function createGlyphs(resolve: () => Resolver): Glyphs {
  const drawings = new Map<Element, Drawing>();
  let highlight: Highlight | undefined;
  let observer: ResizeObserver | undefined;

  function unpaint(d: Drawing) {
    for (const r of d.ranges) highlight?.delete(r);
    d.ranges = [];
  }

  function clear(message: Element) {
    const d = drawings.get(message);
    if (!d) return;
    unpaint(d);
    d.host?.remove();
    observer?.unobserve(message);
    drawings.delete(message);
  }

  function codes(message: Element) {
    const found: { range: Range; code: string; r: Resolved }[] = [];
    const resolver = resolve();
    const walker = document.createTreeWalker(message, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.nodeValue!.includes(':') || n.parentElement?.closest(SKIP)) continue;
      let at = 0;
      for (const p of tokenize(n.nodeValue!, resolver)) {
        if (typeof p === 'string') { at += p.length; continue; }
        const range = document.createRange();
        range.setStart(n, at);
        range.setEnd(n, (at += p.code.length));
        found.push({ range, ...p });
      }
    }
    return found;
  }

  function glyph(range: Range, code: string, r: Resolved, host: HTMLElement) {
    const rects = range.getClientRects();
    if (rects.length !== 1 || range.toString() !== code) return null;
    const box = rects[0]!;
    const origin = host.getBoundingClientRect();
    const size = parseFloat(getComputedStyle(range.startContainer.parentElement!).fontSize) || 16;
    const long = box.width >= size * 5; // room for the name, so no unexplained gap is left in the sentence
    const face = document.createElement(r.kind === 'emoji' ? 'i' : 'img');
    if (r.kind === 'emoji') face.textContent = r.emoji;
    else Object.assign(face, { src: r.url, alt: '' });
    const chip = document.createElement('span');
    chip.className = long ? 'code long' : 'code';
    chip.append(face);
    if (long) {
      const name = document.createElement('small');
      name.textContent = code.slice(1, -1).replace(/[_-]/g, ' ');
      chip.append(name);
    }
    chip.style.cssText =
      `left:${box.left - origin.left}px;top:${box.top - origin.top}px;width:${box.width}px;height:${box.height}px;font-size:${size}px`;
    return chip;
  }

  function draw(message: Element): number {
    if (typeof Highlight === 'undefined' || !globalThis.CSS?.highlights) return 0;
    const found = message.isConnected && message.textContent?.includes(':') ? codes(message) : [];
    if (!found.length) { clear(message); return 0; }

    let d = drawings.get(message);
    if (!d) {
      drawings.set(message, (d = { ranges: [] }));
      if (typeof ResizeObserver !== 'undefined') {
        observer ??= new ResizeObserver((entries) => entries.forEach((e) => draw(e.target)));
        observer.observe(message); // once per message: observing again would fire again, forever
      }
    }
    unpaint(d);
    // The host is reused so a redraw changes only its shadow, not the page the site's observers see.
    let host = d.host;
    if (!host || !host.isConnected || host.parentNode !== message.parentNode) {
      host?.remove();
      host = d.host = document.createElement('div');
      host.setAttribute('data-slopchat-glyphs', '');
      host.setAttribute('aria-hidden', 'true');
      host.style.cssText = 'position:relative;height:0;margin:0;padding:0;pointer-events:none';
      const style = document.createElement('style');
      style.textContent = tokens + GLYPH_CSS;
      host.attachShadow({ mode: 'open' }).append(style);
    }
    host.shadowRoot!.querySelectorAll('.code').forEach((n) => n.remove());
    follow(host, message);
    try {
      if (!host.isConnected) message.after(host);
      if (!highlight) CSS.highlights.set(NAME, (highlight = new Highlight()));
      for (const { range, code, r } of found) {
        try {
          const e = glyph(range, code, r, host);
          if (!e) continue;
          host.shadowRoot!.append(e);
          highlight.add(range);
          d.ranges.push(range);
        } catch { /* leave this code as typed */ }
      }
    } catch { /* leave the message as typed */ }
    if (!d.ranges.length) host.remove(); // still observed: a resize may bring the code onto one line
    return d.ranges.length;
  }

  return {
    draw,
    clear,
    stop() {
      for (const message of [...drawings.keys()]) clear(message);
      observer?.disconnect();
      if (highlight) CSS.highlights.delete(NAME);
      highlight = observer = undefined;
    },
  };
}
