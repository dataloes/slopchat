// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createGlyphs } from './glyphs';
import { makeResolver } from './shortcode';

const resolve = () => makeResolver({ tada: '🎉' }, { cat: 'data:image/png;base64,AA==' });
const rect = { left: 10, top: 20, width: 40, height: 16 } as DOMRect;
let rects: DOMRect[];
let highlights: Map<string, Set<Range>>;

beforeEach(() => {
  rects = [rect];
  highlights = new Map();
  vi.stubGlobal('Highlight', class extends Set {});
  vi.stubGlobal('CSS', { highlights });
  Range.prototype.getClientRects = () => rects as unknown as DOMRectList;
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

const message = (html: string) => {
  document.body.innerHTML = `<div>${html}</div>`;
  return document.body.firstElementChild!;
};
const hosts = () => document.querySelectorAll('[data-slopchat-glyphs]');
const drawn = () => [...(hosts()[0]?.shadowRoot?.querySelectorAll<HTMLElement>('.code') ?? [])];
const hidden = () => [...(highlights.get('slopchat-code') ?? [])].map(String);

test("the message's HTML is identical before and after", () => {
  const m = message('<p>done :tada: and :cat:</p>');
  const html = m.innerHTML;
  const node = m.querySelector('p')!.firstChild;
  expect(createGlyphs(resolve).draw(m)).toBe(2);
  expect(m.innerHTML).toBe(html);
  expect(m.querySelector('p')!.firstChild).toBe(node);
  expect(m.nextElementSibling).toBe(hosts()[0]);
  expect(hosts()[0]!.getAttribute('aria-hidden')).toBe('true');
});

test('draws known and custom codes, skips code, links, editors, tables, unknown names', () => {
  const m = message(
    ':tada: :cat: :nope: <code>:tada:</code><pre>:tada:</pre><a>:tada:</a><div contenteditable="true">:tada:</div>' +
      '<table><tbody><tr><td>:tada:</td></tr></tbody></table><textarea>:tada:</textarea>',
  );
  const g = createGlyphs(resolve);
  expect(g.draw(m)).toBe(2);
  expect(hidden()).toEqual([':tada:', ':cat:']);
  expect(drawn()[0]!.textContent).toBe('🎉');
  expect(drawn()[1]!.querySelector('img')!.getAttribute('src')).toBe('data:image/png;base64,AA==');
  expect(g.draw(m)).toBe(2); // a second pass adds nothing
  expect([hosts().length, drawn().length, hidden().length]).toEqual([1, 2, 2]);
  g.stop();
  expect([hosts().length, highlights.size]).toEqual([0, 0]);
});

test('the chip covers exactly the typed code; a wide one also says the name', () => {
  const g = createGlyphs(() => makeResolver({ tada: '🎉', slightly_smiling_face: '🙂' }, {}));
  const m = message(':tada:');
  m.setAttribute('style', 'font-size: 10px');
  g.draw(m);
  const { style, className, textContent } = drawn()[0]!;
  expect([style.left, style.top, style.width, style.height]).toEqual(['10px', '20px', '40px', '16px']);
  expect([className, textContent]).toEqual(['code', '🎉']);
  rects = [{ left: 0, top: 0, width: 160, height: 16 } as DOMRect];
  m.textContent = ':slightly_smiling_face:';
  g.draw(m);
  expect(drawn()[0]!.className).toBe('code long');
  expect(drawn()[0]!.querySelector('small')!.textContent).toBe('slightly smiling face');
});

test('without highlight support nothing is drawn and nothing is hidden', () => {
  vi.stubGlobal('CSS', {});
  expect(createGlyphs(resolve).draw(message(':tada:'))).toBe(0);
  vi.stubGlobal('CSS', { highlights });
  vi.stubGlobal('Highlight', undefined);
  expect(createGlyphs(resolve).draw(message(':tada:'))).toBe(0);
  expect([hosts().length, highlights.size]).toEqual([0, 0]);
});

test('a code broken over two lines stays as typed', () => {
  rects = [rect, rect];
  expect(createGlyphs(resolve).draw(message(':tada:'))).toBe(0);
  expect([hosts().length, hidden().length]).toEqual([0, 0]);
});

test('a code stays as typed when drawing throws', () => {
  Range.prototype.getClientRects = () => {
    throw new Error('no layout');
  };
  expect(createGlyphs(resolve).draw(message(':tada:'))).toBe(0);
  expect([hosts().length, hidden().length]).toEqual([0, 0]);
});

test('after the site changes the text node, draw removes the old glyph', () => {
  const m = message(':tada:');
  const g = createGlyphs(resolve);
  g.draw(m);
  m.firstChild!.nodeValue = 'edited';
  expect(g.draw(m)).toBe(0);
  expect([hosts().length, hidden().length]).toEqual([0, 0]);
});

test('a resize redraws once observed, and clear stops watching', () => {
  const seen: Element[] = [];
  let resize = (_: { target: Element }[]) => {};
  vi.stubGlobal('ResizeObserver', class {
    constructor(cb: typeof resize) { resize = cb; }
    observe(e: Element) { seen.push(e); }
    unobserve(e: Element) { seen.splice(seen.indexOf(e), 1); }
    disconnect() {}
  });
  rects = [rect, rect];
  const m = message(':tada:');
  const g = createGlyphs(resolve);
  g.draw(m);
  rects = [rect];
  resize([{ target: m }]);
  expect([drawn().length, seen.length]).toEqual([1, 1]);
  g.clear(m);
  expect([hosts().length, hidden().length, seen.length]).toEqual([0, 0, 0]);
});

test('a message without a colon creates no element', () => {
  expect(createGlyphs(resolve).draw(message('plain'))).toBe(0);
  expect(document.body.children.length).toBe(1);
});
