// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BadgeItem, Cancel, Refusal, Turn } from '../core/types';
import { badges, note, reveal } from './badges';
import { COPY } from './copy';
import { stopMessages, tell } from './messages';

const tick = () => new Promise((r) => setTimeout(r, 0));
const face = () => ({ text: '👍' });
const any = () => true;
const item = (o: Partial<BadgeItem> = {}): BadgeItem => ({ key: 'a', reactionId: 'up', from: 'you', state: 'sent', remove: vi.fn(), ...o });

let t: Turn;
const row = () => t.el.nextElementSibling as HTMLElement | null;
const part = (kind: string) => row()?.shadowRoot!.querySelector<HTMLElement>(`[data-slopchat-${kind}]`)?.shadowRoot ?? null;
const all = () => [...part('badges')!.querySelectorAll<HTMLButtonElement>('.badge')];
const strip = () => part('badges')!.querySelector('.strip');
const act = () => strip()!.querySelector('button');

beforeEach(() => {
  stopMessages();
  document.body.innerHTML = '<div id="m">hi</div><button id="other">x</button>';
  const el = document.querySelector('#m')!;
  t = { id: '1', role: 'assistant', el, row: el };
});

describe('badges', () => {
  it('each state shows its own words and writes who reacted', () => {
    badges(t, [item({ key: 's', state: 'sending' }), item({ key: 't' }), item({ key: 'u', state: 'unknown' }), item({ key: 'v', from: 'assistant' })], face);
    expect(all().map((b) => b.textContent)).toEqual(['👍you · sending', '👍you', '👍you · not confirmed', '👍assistant']);
    expect(all().map((b) => b.ariaLabel)).toEqual(['You reacted with 👍, sending', 'You reacted with 👍, sent', 'You reacted with 👍, not confirmed', 'The assistant reacted with 👍']);
  });

  it('a custom name is spoken without colons', () => {
    badges(t, [item()], () => ({ text: ':party:', img: 'data:image/png;base64,AA==' }));
    expect(all()[0]!.ariaLabel).toBe('You reacted with party, sent');
    expect(all()[0]!.querySelector('img')).not.toBeNull();
  });

  it('only unknown offers resolve; sending offers nothing', () => {
    badges(t, [item({ key: 's', state: 'sending' }), item({ key: 't', resolve: vi.fn() }), item({ key: 'u', state: 'unknown', resolve: vi.fn() })], face);
    const [sending, sent, unknown] = all();
    sending!.click();
    expect(act()).toBeNull();
    sent!.click();
    expect(act()!.textContent).toBe('Remove badge');
    unknown!.click();
    expect(act()!.textContent).toBe('It was not sent');
    expect(part('badges')!.querySelectorAll('.strip')).toHaveLength(1);
    expect(sent!.ariaExpanded).toBe('false');
    expect(unknown!.ariaExpanded).toBe('true');
  });

  it('remove and resolve run only on trusted events', () => {
    const remove = vi.fn();
    const resolve = vi.fn();
    const items = [item({ remove }), item({ key: 'u', state: 'unknown', resolve })];
    badges(t, items, face);
    for (const b of all()) { b.click(); act()!.click(); }
    expect(remove).not.toHaveBeenCalled();
    expect(resolve).not.toHaveBeenCalled();
    badges(t, items, face, any);
    all()[0]!.click(); act()!.click();
    all()[1]!.click(); act()!.click();
    expect(remove).toHaveBeenCalledOnce();
    expect(resolve).toHaveBeenCalledOnce();
  });

  it('after remove, focus goes to the next badge', () => {
    const b = item({ key: 'b' });
    const a = item({ remove: () => badges(t, [b], face, any) });
    badges(t, [a, b], face, any);
    const next = all()[1]!;
    all()[0]!.click();
    act()!.click();
    expect(part('badges')!.activeElement).toBe(next);
    expect(strip()).toBeNull();
  });

  it('Escape closes the strip and keeps focus on the badge', () => {
    badges(t, [item()], face, any);
    all()[0]!.click();
    act()!.focus();
    act()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(strip()).toBeNull();
    expect(part('badges')!.activeElement).toBe(all()[0]);
  });

  it('the open strip follows the state', () => {
    badges(t, [item({ state: 'sending' })], face);
    all()[0]!.click();
    badges(t, [item()], face);
    expect(strip()!.textContent).toContain('You reacted with 👍.');
  });

  it('same items keep the nodes, and a change keeps focus elsewhere', () => {
    badges(t, [item(), item({ key: 'b' })], face);
    const [a, b] = all();
    b!.focus();
    badges(t, [item(), item({ key: 'b' })], face);
    expect(all()).toEqual([a, b]);
    badges(t, [item({ state: 'unknown' }), item({ key: 'b' })], face);
    badges(t, [item({ key: 'b' })], face);
    expect(all()).toEqual([b]);
    expect(part('badges')!.activeElement).toBe(b);
  });

  it('no items leaves nothing behind', () => {
    badges(t, [item()], face);
    badges(t, [], face);
    expect(row()?.matches('[data-slopchat-row]')).toBeFalsy();
  });

  it('writes nothing about the badges into attributes of the page', () => {
    badges(t, [item()], face);
    const hosts = [row()!, ...row()!.shadowRoot!.querySelectorAll('[data-slopchat-badges]')];
    for (const h of hosts) expect(h.getAttributeNames().filter((n) => n !== 'style' && !n.startsWith('data-slopchat-'))).toEqual([]);
    expect(t.el.getAttributeNames()).toEqual(['id']);
  });

  it('one tab stop, arrows between badges and reveal', async () => {
    badges(t, [item(), item({ key: 'b' })], face);
    reveal(t.el, { shown: false, toggle() {} });
    await tick();
    const link = part('reveal')!.querySelector('button')!;
    expect([...all(), link].map((b) => b.tabIndex)).toEqual([-1, -1, 0]);
    link.focus();
    link.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(part('badges')!.activeElement).toBe(all()[0]);
    expect([...all(), link].map((b) => b.tabIndex)).toEqual([0, -1, -1]);
  });
});

describe('reveal and note', () => {
  it('reveal toggles label and aria-expanded; null removes it', () => {
    const toggle = vi.fn();
    reveal(t.el, { shown: false, toggle });
    const b = part('reveal')!.querySelector('button')!;
    expect([b.textContent, b.ariaExpanded]).toEqual(['Show reaction text', 'false']);
    b.click();
    expect(toggle).toHaveBeenCalledOnce();
    reveal(t.el, { shown: true, toggle });
    expect([b.textContent, b.ariaExpanded]).toEqual(['Tuck away', 'true']);
    reveal(t.el, null);
    expect(row()?.matches('[data-slopchat-row]')).toBeFalsy();
  });

  it('note is last in the row and goes away', () => {
    note(t, 'bad line');
    badges(t, [item()], face);
    expect([...row()!.shadowRoot!.children].slice(1).map((e) => e.getAttributeNames()[0])).toEqual(['data-slopchat-badges', 'data-slopchat-note']);
    expect(part('note')!.querySelector('p')!.textContent).toBe('The assistant tried to react, but Slopchat could not read it (bad line).');
    note(t, null);
    expect(part('note')).toBeNull();
  });
});

describe('messages', () => {
  const root = () => document.querySelector('[data-slopchat-message]')!.shadowRoot!;
  const cards = () => root().querySelectorAll('.card');

  it('shows one message, the newer, and keeps it when the pointer leaves', async () => {
    tell({ kind: 'refused', why: 'draft' });
    const live = root().querySelector('[role=status]')!;
    expect(live.textContent).toBe('');
    tell({ kind: 'cancelled', why: 'timeout', left: true });
    await tick();
    expect(cards()).toHaveLength(1);
    expect(cards()[0]!.querySelector('b')!.textContent).toBe(COPY.cancelled.timeout);
    expect(cards()[0]!.querySelector('span')!.textContent).toBe(COPY.left);
    expect(root().querySelector('[role=status]')).toBe(live);
    expect(live.textContent).toContain(COPY.cancelled.timeout);
    cards()[0]!.dispatchEvent(new Event('pointerleave'));
    expect(cards()).toHaveLength(1);
  });

  it('dismiss returns focus', () => {
    const other = document.querySelector<HTMLElement>('#other')!;
    for (const how of ['ok', 'Escape']) {
      tell({ kind: 'storage' });
      other.focus();
      const ok = root().querySelector('button')!;
      ok.focus();
      if (how === 'ok') ok.click();
      else ok.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(cards()).toHaveLength(0);
      expect(document.activeElement).toBe(other);
    }
  });

  it('sent is only spoken and takes a card away', async () => {
    tell({ kind: 'storage' });
    tell({ kind: 'sent' });
    await tick();
    expect(cards()).toHaveLength(0);
    expect(root().querySelector('[role=status]')!.textContent).toBe('Reaction sent.');
  });

  it('every refusal and cancel has copy', () => {
    const refused: Refusal[] = Object.keys(COPY.refused) as Refusal[];
    const cancelled: Cancel[] = Object.keys(COPY.cancelled) as Cancel[];
    expect(refused).toHaveLength(14);
    expect(cancelled).toHaveLength(6);
    for (const s of [...Object.values(COPY.refused), ...Object.values(COPY.cancelled), COPY.left, COPY.taken, COPY.sent, COPY.noMessages, COPY.updated, COPY.storage]) expect(s.trim()).not.toBe('');
  });
});
