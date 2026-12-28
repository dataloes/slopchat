// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Area } from '../core/ledger';
import type { Session } from '../core/session';
import type { BadgeItem, Target, Turn } from '../core/types';
import { createView } from './view';

const picker = vi.hoisted(() => ({ react: vi.fn(), insert: vi.fn(), close: vi.fn(), stop: vi.fn(), open: false }));
vi.mock('./picker', () => ({ createPicker: () => picker, glyphOf: (id: string) => (id.startsWith('custom:') ? `:${id.slice(7)}:` : id) }));

const target: Target = { conv: 'c', turnId: 'a1', el: document.body, text: 'x' };
let session: Session;
const view = () => createView({ area: {} as Area, custom: () => ({ cat: 'data:image/png;base64,AA==' }), codes: {}, session: () => session });
const page = () => {
  document.body.innerHTML = '<div id="log"><div id="a1">Reply</div></div><form><textarea></textarea></form>';
  const el = document.getElementById('a1')!;
  return { id: 'a1', role: 'assistant', el, row: el } as Turn;
};
const inRow = (kind: string) => document.querySelector('[data-slopchat-row]')!.shadowRoot!.querySelector<HTMLElement>(`[data-slopchat-${kind}]`)!;
const entryButton = () => inRow('react').shadowRoot!.querySelector('button')!;
const box = () => document.querySelector('textarea')!;
const chord = () => box().dispatchEvent(new KeyboardEvent('keydown', { key: ';', ctrlKey: true, bubbles: true, cancelable: true }));
const ours = () => [...document.querySelectorAll('*')].filter((e) => e.getAttributeNames().some((a) => a.startsWith('data-slopchat-')));
const item: BadgeItem = { key: 'k', reactionId: 'custom:cat', from: 'you', state: 'sent', remove() {} };

beforeEach(() => {
  vi.clearAllMocks();
  document.documentElement.removeAttribute('style');
  session = { pin: vi.fn(() => target), react: vi.fn(async () => {}), stop: vi.fn() };
});

describe('entry', () => {
  it('pins the reply before the picker opens, and the pick goes to that pin', () => {
    const t = page();
    view().entry(t, { enabled: true });
    entryButton().click();
    expect(session.pin).toHaveBeenCalledWith(t);
    expect(vi.mocked(session.pin).mock.invocationCallOrder[0]!).toBeLessThan(picker.react.mock.invocationCallOrder[0]!);
    picker.react.mock.calls[0]![2]('tada');
    expect(session.react).toHaveBeenCalledWith(target, 'tada');
  });

  it('a reply that cannot be pinned is said on a press and opens nothing', async () => {
    vi.useFakeTimers();
    vi.mocked(session.pin).mockReturnValue(null);
    view().entry(page(), { enabled: true });
    entryButton().click();
    await vi.advanceTimersByTimeAsync(10);
    const said = () => document.querySelector('[data-slopchat-message]')?.shadowRoot!.querySelector('.card')?.textContent ?? '';
    expect(said()).toContain('This reply changed');
    expect(picker.react).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('a resting mouse opens nothing', async () => {
    vi.useFakeTimers();
    view().entry(page(), { enabled: true });
    entryButton().dispatchEvent(Object.assign(new Event('pointerenter'), { pointerType: 'mouse' }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(session.pin).not.toHaveBeenCalled();
    expect(picker.react).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});

describe('message box', () => {
  it('chord and button open the same insert picker on the box around it', () => {
    page();
    const v = view();
    v.composer(box());
    chord();
    document.querySelector('[data-slopchat-insert]')!.shadowRoot!.querySelector('button')!.click();
    expect(picker.insert.mock.calls.map((c) => c[0])).toEqual([box().closest('form'), box().closest('form')]);
    box().value = 'ab';
    box().setSelectionRange(1, 1);
    chord();
    box().blur(); // the picker takes focus: the caret was held before
    expect(picker.insert.mock.calls[2]![1]('🎉')).toBe(true);
    expect(box().value).toBe('a🎉b');
  });

  it('the chord follows the box and leaves with it', () => {
    page();
    const v = view();
    v.composer(box());
    v.composer(box());
    chord();
    v.composer(null);
    chord();
    expect(picker.insert).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-slopchat-insert]')).toBeNull();
  });
});

it('a custom badge gets its picture', () => {
  view().badges(page(), [item]);
  expect(inRow('badges').shadowRoot!.querySelector('img')!.getAttribute('src')).toBe('data:image/png;base64,AA==');
});

it('a theme change colours every part again', async () => {
  const t = page();
  const v = view();
  v.entry(t, { enabled: true });
  v.note(t, 'why');
  v.composer(box());
  const hosts = () => [inRow('react'), inRow('note'), document.querySelector<HTMLElement>('[data-slopchat-insert]')!];
  expect(hosts().map((h) => h.style.colorScheme)).toEqual(['light', 'light', 'light']);
  // jsdom does not inherit colour: set it where it is read, then switch the theme the way a site does.
  for (const e of [t.el, box(), document.body]) (e as HTMLElement).style.color = 'rgb(238, 238, 238)';
  document.documentElement.setAttribute('data-theme', 'dark');
  await vi.waitFor(() => expect(hosts().map((h) => h.style.colorScheme)).toEqual(['dark', 'dark', 'dark']));
});

// What content.ts calls when the extension context ends.
it('stop leaves the page as it was', () => {
  const t = page();
  const before = document.body.innerHTML;
  const v = view();
  v.entry(t, { enabled: true });
  v.badges(t, [item]);
  v.composer(box());
  v.tell({ kind: 'storage' });
  v.stop();
  v.stop();
  expect(ours()).toEqual([]);
  expect(document.body.innerHTML).toBe(before);
  expect(picker.stop).toHaveBeenCalled();
  chord();
  expect(picker.insert).not.toHaveBeenCalled();
});
