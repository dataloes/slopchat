// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import shortcodes from '../core/shortcodes.json';
import { CUSTOM_KEY, PNG_PREFIX } from '../core/custom';
import { PREFS_KEY } from '../core/prefs';
import type { Area } from '../core/ledger';
import type { Turn } from '../core/types';
import { entry, insertButton } from './entry';
import { createPicker, glyphOf, QUICK, type Picker } from './picker';

const mem = (d: Record<string, any> = {}): Area & { d: Record<string, any> } => ({
  d,
  get: async (k) => (k === null ? { ...d } : typeof k === 'string' && k in d ? { [k]: d[k] } : {}),
  set: async (i) => void Object.assign(d, i),
  remove: async (k) => void [k].flat().forEach((x) => delete d[x]),
});
const yes = () => true;
const tick = () => new Promise((r) => setTimeout(r, 0));

const msg = (id: string) => document.getElementById(id)!;
const host = (kind: string) => document.body.querySelector<HTMLElement>(`:scope > [data-slopchat-${kind}]`);
const $ = <T extends Element = HTMLElement>(s: string) => host('picker')?.shadowRoot!.querySelector<T>(s) ?? null;
const $$ = (s: string) => [...(host('picker')?.shadowRoot!.querySelectorAll<HTMLElement>(s) ?? [])];
const by = (label: string) => $<HTMLButtonElement>(`[aria-label="${label}"]`)!;
const focused = () => host('picker')!.shadowRoot!.activeElement;
const press = (el: Element, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
const cellsReady = () => vi.waitFor(() => expect($$('.cell').length).toBeGreaterThan(0));
const turn = (id: string): Turn => ({ id, role: 'assistant', el: msg(id), row: msg(id) });
const entryButton = (id: string) =>
  msg(id).nextElementSibling!.shadowRoot!.querySelector('[data-slopchat-react]')!.shadowRoot!.querySelector('button')!;
const search = async (q: string) => {
  const input = $<HTMLInputElement>('input')!;
  input.value = q;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await cellsReady();
};

let made: Picker[] = [];
const picker = (area: Area = mem(), trusted: ((e: Event) => boolean) | undefined = yes) => {
  const p = createPicker(area, trusted);
  made.push(p);
  return p;
};

beforeEach(() => {
  document.body.innerHTML = '<div id="a">First reply about gardens</div><div id="b">Second reply</div><textarea id="box"></textarea>';
  entry(turn('a'), true, () => {});
  entry(turn('b'), true, () => {});
});
afterEach(() => {
  for (const p of made) p.stop();
  made = [];
  insertButton(null, () => {});
});

describe('react', () => {
  it('keeps the pick it was opened with; another message closes it first', () => {
    const p = picker();
    const one = vi.fn();
    const two = vi.fn();
    p.react(msg('a'), entryButton('a'), one);
    p.react(msg('a'), null, two); // same message again: never redirected
    expect(p.open).toBe(false); // a second press closes
    p.react(msg('a'), entryButton('a'), one);
    p.react(msg('b'), entryButton('b'), two);
    expect($$('.surface')).toHaveLength(1);
    expect(by('Common emoji')).toBeTruthy();
    expect($('[role=dialog]')!.getAttribute('aria-label')).toBe('React to “Second reply”');
    expect(entryButton('a').getAttribute('aria-expanded')).toBe('false');
    by('React with thumbs up').click();
    expect(two).toHaveBeenCalledWith('thumbsup');
    expect(one).not.toHaveBeenCalled();
    expect(p.open).toBe(false);
  });

  it.each(['pointerover', 'focusin'])('%s on another entry closes it', (type) => {
    const p = picker();
    p.react(msg('a'), entryButton('a'), () => {});
    entryButton('a').dispatchEvent(new Event(type, { bubbles: true, composed: true }));
    expect(p.open).toBe(true);
    entryButton('b').dispatchEvent(new Event(type, { bubbles: true, composed: true }));
    expect(p.open).toBe(false);
  });

  it('stays open when the pointer leaves it', async () => {
    vi.useFakeTimers();
    const p = picker();
    p.react(msg('a'), entryButton('a'), () => {});
    msg('b').dispatchEvent(new Event('pointerover', { bubbles: true, composed: true }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(p.open).toBe(true);
    vi.useRealTimers();
  });

  it('ignores untrusted clicks and the second half of a double click', () => {
    const pick = vi.fn();
    const p = createPicker(mem());
    made.push(p);
    p.react(msg('a'), null, pick);
    by('React with red heart').click();
    expect(pick).not.toHaveBeenCalled();
    expect(p.open).toBe(true);
    p.stop();
    const q = picker();
    q.react(msg('a'), null, pick);
    by('React with red heart').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
    expect(pick).not.toHaveBeenCalled();
  });

  const closers: [string, () => void | Promise<void>][] = [
    ['Escape', () => void press(document.body, 'Escape')],
    ['a press outside', () => void document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))],
    ['a page scroll that moves the message', () => {
      vi.spyOn(msg('a'), 'getBoundingClientRect').mockReturnValue(new DOMRect(0, -40, 10, 10));
      document.dispatchEvent(new Event('scroll'));
    }],
    ['removal of the message', async () => { msg('a').remove(); await tick(); }],
  ];
  it.each(closers)('closes on %s and gives focus back', async (_, go) => {
    const p = picker();
    const from = entryButton('a');
    from.dataset.by = 'key';
    const back = vi.spyOn(from, 'focus');
    p.react(msg('a'), from, () => {});
    expect(focused()).toBe(by('React with thumbs up'));
    await go();
    expect(p.open).toBe(false);
    expect($('.surface')).toBeNull();
    expect(host('mark')).toBeNull();
    if (from.isConnected) expect(back).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('records a quick pick in recents like any other', async () => {
    const area = mem();
    const p = picker(area);
    p.react(msg('a'), null, () => {});
    by('React with party popper').click();
    await vi.waitFor(() => expect(area.d[PREFS_KEY]?.recents).toEqual(['🎉']));
  });

  it('favourites are chosen without sending anything', async () => {
    const area = mem();
    const pick = vi.fn();
    const p = picker(area);
    p.react(msg('a'), null, pick);
    by('More emoji').click();
    await cellsReady();
    $<HTMLButtonElement>('.edit')!.click();
    by('grinning face, favourite').click();
    await vi.waitFor(() => expect(area.d[PREFS_KEY]?.favs).toEqual(['😀']));
    expect(pick).not.toHaveBeenCalled();
    expect(p.open).toBe(true);
  });

  it('keys typed in search never reach the page', async () => {
    const p = picker();
    p.react(msg('a'), null, () => {});
    by('More emoji').click();
    await cellsReady();
    const seen = vi.fn();
    for (const t of ['keydown', 'keyup', 'keypress']) document.addEventListener(t, seen);
    for (const t of ['keydown', 'keyup', 'keypress']) $('input')!.dispatchEvent(new KeyboardEvent(t, { key: '/', bubbles: true, composed: true }));
    expect(seen).not.toHaveBeenCalled();
    await search('zzzzqq').catch(() => {});
    expect($('.empty')!.textContent).toBe('No emoji found. Try another word.');
  });

  it('arrow keys follow the columns on screen and cross groups', async () => {
    const area = mem({ [PREFS_KEY]: { recents: ['😀', '😂', '🎉', '☕', '👀'], favs: ['🦆', '✨', '🔥'] } });
    const p = picker(area);
    p.react(msg('a'), null, () => {});
    by('More emoji').click();
    await cellsReady();
    // 3 columns: Recent wraps into a row of 3 and a row of 2, Favourites is a third row
    const cells = $$('.cell');
    [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [0, 2], [1, 2], [2, 2]].forEach(([c, r], i) =>
      vi.spyOn(cells[i]!, 'getBoundingClientRect').mockReturnValue(new DOMRect(c! * 36, r! * 36, 36, 36)));
    const go = (key: string) => press(focused()!, key);
    cells[2]!.focus();
    go('ArrowDown');
    expect(focused()).toBe(cells[4]);
    go('ArrowDown');
    expect(focused()).toBe(cells[6]);
    go('ArrowUp');
    expect(focused()).toBe(cells[4]);
    go('ArrowUp');
    expect(focused()).toBe(cells[1]);
    go('ArrowUp');
    expect(focused()).toBe($('input'));
    go('ArrowDown');
    expect(focused()).toBe(cells[0]);
  });
});

describe('insert', () => {
  const blob = PNG_PREFIX + 'AAAA';

  it('Escape cancels; other ways of closing do not', () => {
    const p = picker();
    const cancel = vi.fn();
    p.insert(msg('box'), () => true, cancel);
    expect($('[role=dialog]')!.getAttribute('aria-label')).toBe('Insert an emoji into your draft');
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(cancel).not.toHaveBeenCalled();
    p.insert(msg('box'), () => true, cancel);
    p.close();
    expect(cancel).not.toHaveBeenCalled();
    p.insert(msg('box'), () => true, cancel);
    press(document.body, 'Escape');
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(p.open).toBe(false);
  });

  it('puts :name: for a shortcode or custom emoji, else the emoji', async () => {
    const coded = new Set(Object.values(shortcodes));
    const rows = (await import('../core/emoji-data.json')).default as [string, string, string, number][];
    const bare = rows.find((r) => !coded.has(r[0]));
    const put = vi.fn((_: string) => true);
    const p = picker(mem({ [CUSTOM_KEY]: { blob }, [PREFS_KEY]: { recents: ['🎉', 'custom:blob', ...(bare ? [bare[0]] : [])], favs: [] } }));
    for (const [label, text] of [['party popper', ':tada:'], ['blob', ':blob:'], ...(bare ? [[bare[1], bare[0]]] : [])]) {
      p.insert(msg('box'), put, () => {});
      await cellsReady();
      by(`Insert ${label}`).click();
      expect(put).toHaveBeenLastCalledWith(text);
      expect(p.open).toBe(false);
    }
  });

  it('stays open and says so when the draft could not be changed', async () => {
    const p = picker(mem({ [PREFS_KEY]: { recents: ['🎉'], favs: [] } }));
    p.insert(msg('box'), () => false, () => {});
    await cellsReady();
    expect($('.warn')!.hidden).toBe(true);
    by('Insert party popper').click();
    expect(p.open).toBe(true);
    expect($('.warn')!.hidden).toBe(false);
    expect($('.warn')!.textContent).toBe('Could not insert here. Your draft is unchanged.');
  });
});

describe('glyphOf', () => {
  it('matches the quick six, custom names and plain emoji', () => {
    expect(QUICK.map((q) => q.id)).toEqual(['thumbsup', 'thumbsdown', 'heart', 'laugh', 'tada', 'thinking']);
    expect([glyphOf('heart'), glyphOf('custom:blob'), glyphOf('🦆')]).toEqual(['❤️', ':blob:', '🦆']);
  });
});

describe('entry', () => {
  it('50 messages give one tab stop, on the newest, with arrows between', async () => {
    document.body.innerHTML = Array.from({ length: 50 }, (_, i) => `<div id="m${i}">Reply number ${i} <span data-slopchat-hidden>secret</span></div>`).join('');
    for (let i = 0; i < 50; i++) entry(turn(`m${i}`), true, () => {});
    await tick();
    const all = Array.from({ length: 50 }, (_, i) => entryButton(`m${i}`));
    expect(all.filter((b) => b.tabIndex === 0)).toEqual([all[49]]);
    expect(all[49]!.classList.contains('newest')).toBe(true);
    expect(all[7]!.getAttribute('aria-label')).toBe('React to “Reply number 7”');
    all[49]!.focus();
    press(all[49]!, 'ArrowUp');
    expect(all.filter((b) => b.tabIndex === 0)).toEqual([all[48]]);
  });

  it('cuts a long opening', () => {
    msg('a').textContent = 'word '.repeat(30);
    entry(turn('a'), true, () => {});
    expect(entryButton('a').getAttribute('aria-label')).toBe('React to “word word word word word word word word…”');
  });

  it('a reply without identity is reachable and says why', async () => {
    const open = vi.fn();
    entry(turn('b'), false, open);
    await tick();
    const b = entryButton('b');
    const why = 'Can’t react here: the chat does not say which message this is.';
    expect(b.getAttribute('aria-disabled')).toBe('true');
    expect(b.disabled).toBe(false);
    expect(b.getAttribute('aria-label')).toBe(`${why} “Second reply”`);
    expect(b.hasAttribute('aria-haspopup')).toBe(false);
    expect(b.tabIndex).toBe(0);
    b.click();
    expect(open).not.toHaveBeenCalled();
    expect(b.classList.contains('why')).toBe(true);
    expect(b.textContent).toBe(why);
  });

  it('a press opens at once and notes how', () => {
    const open = vi.fn();
    const t = turn('a');
    entry(t, true, open);
    entryButton('a').click();
    expect(open).toHaveBeenCalledWith(t, entryButton('a'));
    expect(entryButton('a').dataset.by).toBe('key');
  });
});

describe('insertButton', () => {
  it('is added once, keeps the caret, and null removes it', () => {
    const go = vi.fn();
    insertButton(msg('box'), go);
    insertButton(msg('box'), go);
    const b = host('insert')!.shadowRoot!.querySelectorAll('button');
    expect(b).toHaveLength(1);
    expect(b[0]!.getAttribute('aria-label')).toBe('Insert an emoji into your draft');
    expect(b[0]!.dispatchEvent(new Event('pointerdown', { cancelable: true }))).toBe(false);
    b[0]!.click();
    expect(go).toHaveBeenCalledTimes(1);
    insertButton(null, go);
    expect(host('insert')).toBeNull();
  });
});
