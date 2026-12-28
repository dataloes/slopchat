// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fixtureSite } from '../adapters/fixture';
import { HIDDEN } from '../ui/host';
import { openLedger, type Area, type Ledger, type Rec } from './ledger';
import { compose } from './protocol';
import { startSession, type Session } from './session';
import { SETTLE_MS } from './track';
import type { BadgeItem, Site, Tell, Turn, View } from './types';

const drawn = vi.hoisted(() => [] as Element[]);
vi.mock('./glyphs', () => ({
  createGlyphs: () => ({ draw: (m: Element) => (drawn.push(m), 0), clear() {}, stop() {} }),
}));

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s as any) as unknown as T;
const tick = (ms = SETTLE_MS + 200) => vi.advanceTimersByTimeAsync(ms);
const msg = (role: 'user' | 'assistant', id: string, html: string) => `<div class="msg ${role}" data-id="${id}">${html}</div>`;
const PAGE = msg('user', 'u1', 'Please plan') + msg('assistant', 'a1', '<p>First plan</p>');
const byId = (id: string) => $(`[data-id="${id}"]`);
const add = (html: string) => $('#log').insertAdjacentHTML('beforeend', html);
const hidden = (id: string) => byId(id).hasAttribute(HIDDEN);
const own = (token: string, reactionId = '👍') => compose(reactionId, reactionId, token, { kind: 'last' });
const react = (line = '[slopchat-react: 🎉 | to: last]') => `<p>Done.</p><p>${line}</p>`;
const line = () => byId('a2').querySelectorAll('p')[1]!;
const streaming = (on: boolean) => {
  if (on) $('#box').insertAdjacentHTML('beforeend', '<i data-streaming="true"></i>');
  else $('#box i').remove();
};

let data: Record<string, any>;
let listeners: ((c: Record<string, { newValue?: unknown }>) => void)[];
let failing: boolean;
let gets: number;
let clicks: number;
let echo: boolean;
let dead: boolean;
const area: Area = {
  get: async (k) => {
    if (k === null) return gets++, structuredClone(data);
    return { [k as string]: structuredClone(data[k as string]) };
  },
  set: async (items) => {
    if (failing) throw new Error('quota');
    Object.assign(data, structuredClone(items));
    listeners.forEach((l) => l(Object.fromEntries(Object.entries(items).map(([k, v]) => [k, { newValue: v }]))));
  },
  remove: async (k) => void delete data[k as string],
};
const recs = (target = 'a1'): Rec[] => data[`fixture:t1:${target}`] ?? [];
const seed = (r: Partial<Rec>, target = 'a1') =>
  (data[`fixture:t1:${target}`] = [...recs(target), { reactionId: '👍', ts: 1, status: 'attempted', token: 'aaaaaaaa', ...r }]);

function fakeView() {
  const v = {
    entries: new Map<Element, boolean>(),
    shownBadges: new Map<Element, BadgeItem[]>(),
    states: [] as string[],
    reveals: new Map<Element, { shown: boolean; toggle(): void }>(),
    notes: [] as (string | null)[],
    told: [] as Tell['kind'][],
    closed: 0,
    entry: (t: Turn, s: { enabled: boolean }) => void v.entries.set(t.el, s.enabled),
    badges(t: Turn, items: BadgeItem[]) {
      if (!items.length) return void v.shownBadges.delete(t.el);
      v.shownBadges.set(t.el, items);
      const s = items.map((i) => i.state).join();
      if (v.states.at(-1) !== s) v.states.push(s);
    },
    reveal(at: Element, s: { shown: boolean; toggle(): void } | null) {
      if (s) v.reveals.set(at, s);
      else v.reveals.delete(at);
    },
    note: (_t: Turn, reason: string | null) => void v.notes.push(reason),
    boxes: [] as (HTMLElement | null)[],
    composer: (el: HTMLElement | null) => void v.boxes.push(el),
    tell: (w: Tell) => void v.told.push(w.kind),
    close: () => void v.closed++,
    stop() {},
  };
  return v satisfies View;
}

let view: ReturnType<typeof fakeView>;
let session: Session;
let ledger: Ledger;
const badges = (id: string) => view.shownBadges.get(byId(id)) ?? [];
const labels = (id: string) => badges(id).map((b) => `${b.from} ${b.reactionId} ${b.state}`);

async function open(site: Site = fixtureSite) {
  view = fakeView();
  ledger = openLedger('fixture', area, (cb) => (listeners.push(cb), () => void listeners.splice(listeners.indexOf(cb), 1)));
  session = startSession({ site, ledger, view, glyphOf: (id) => id, codes: {} });
  await tick();
}
const close = () => (session.stop(), ledger.stop());
const reload = async () => (close(), await open());

async function reactTo(id = 'a1') {
  const turn = fixtureSite.turns().find((t) => t.id === id)!;
  await session.react(session.pin(turn)!, '👍');
}

beforeEach(() => {
  vi.useFakeTimers();
  history.replaceState(null, '', '/?c=t1');
  document.body.innerHTML = `<div id="log">${PAGE}</div><form id="box"><textarea id="composer"></textarea><button type="button" id="send" disabled></button></form>`;
  const box = $<HTMLTextAreaElement>('#composer');
  const send = $<HTMLButtonElement>('#send');
  box.addEventListener('input', () => { send.disabled = !box.value; });
  send.addEventListener('click', () => {
    clicks++;
    if (dead) return;
    if (echo) {
      add(msg('user', 'u2', ''));
      byId('u2').textContent = box.value;
    }
    box.value = '';
    send.disabled = true;
  });
  data = {};
  listeners = [];
  failing = false;
  gets = clicks = 0;
  echo = true;
  dead = false;
  drawn.length = 0;
});
afterEach(() => {
  close();
  vi.useRealTimers();
});

describe('own messages and badges', () => {
  it('reaction appears, turn hidden, badge goes sending → sent; a reload keeps both', async () => {
    await open();
    await reactTo();
    await tick();
    expect([clicks, hidden('u2'), recs()[0]!.status, recs()[0]!.turnId]).toEqual([1, true, 'observed', 'u2']);
    expect(view.states).toEqual(['sending', 'sent']);
    expect(view.told).toEqual(['sent']);
    await reload();
    expect(hidden('u2')).toBe(true);
    expect(labels('a1')).toEqual(['you 👍 sent']);
  });

  it('the hidden message is hidden before the first flush', async () => {
    seed({});
    await open();
    add(msg('user', 'u2', own('aaaaaaaa')));
    await tick(0);
    expect(hidden('u2')).toBe(true);
  });

  it('a pasted copy of the message stays visible', async () => {
    await open();
    await reactTo();
    await tick();
    add(msg('user', 'u3', byId('u2').textContent!));
    await tick();
    expect([hidden('u2'), hidden('u3')]).toEqual([true, false]);
  });

  it('two copies and no bound id: both stay visible', async () => {
    seed({});
    add(msg('user', 'u2', own('aaaaaaaa')) + msg('user', 'u3', own('aaaaaaaa')));
    await open();
    expect([hidden('u2'), hidden('u3')]).toEqual([false, false]);
  });

  it('an ordinary message starting with a marker stays visible', async () => {
    seed({});
    add(msg('user', 'u2', '⟦slopchat:👍:#aaaaaaaa⟧ what is this?'));
    await open();
    expect(hidden('u2')).toBe(false);
  });

  it('with no record it stays visible', async () => {
    add(msg('user', 'u2', own('aaaaaaaa')));
    await open();
    expect(hidden('u2')).toBe(false);
  });

  it('the old form is matched by target and reaction', async () => {
    seed({ token: undefined, status: 'observed' });
    add(msg('user', 'u2', '⟦slopchat:👍:a1⟧\nReacting with 👍 to your message beginning "First plan".'));
    await open();
    expect(hidden('u2')).toBe(true);
  });

  it('reveal shows and hides again', async () => {
    seed({});
    add(msg('user', 'u2', own('aaaaaaaa')));
    await open();
    const row = byId('u2');
    view.reveals.get(row)!.toggle();
    expect([hidden('u2'), view.reveals.get(row)!.shown]).toEqual([false, true]);
    add(msg('assistant', 'a2', 'ok'));
    await tick();
    expect(hidden('u2')).toBe(false);
    view.reveals.get(row)!.toggle();
    expect(hidden('u2')).toBe(true);
  });

  it('a hidden row reused for other text is shown', async () => {
    seed({});
    add(msg('user', 'u2', own('aaaaaaaa')));
    await open();
    byId('u2').textContent = 'something else';
    await tick(0);
    expect([hidden('u2'), view.reveals.size]).toEqual([false, 0]);
  });

  it('a row with a picture is never hidden', async () => {
    seed({});
    add(msg('user', 'u2', `${own('aaaaaaaa')}<img>`));
    await open();
    expect([hidden('u2'), recs()[0]!.status]).toEqual([false, 'observed']);
  });

  it('late turn: unknown becomes sent, no second send', async () => {
    echo = false;
    await open();
    await reactTo();
    await tick(11_000);
    expect(labels('a1')).toEqual(['you 👍 unknown']);
    add(msg('user', 'u2', own(recs()[0]!.token!)));
    await tick();
    expect([labels('a1'), clicks, hidden('u2')]).toEqual([['you 👍 sent'], 1, true]);
  });

  it.each([['', ''], [' and mine', ' and mine']])('Send does nothing, then "%s" typed: only untouched text of ours is taken back', async (typed, kept) => {
    dead = true;
    await open();
    await reactTo();
    const box = $<HTMLTextAreaElement>('#composer');
    const ours = box.value;
    box.value += typed;
    await tick(11_000);
    expect([box.value, labels('a1')]).toEqual([kept && ours + kept, ['you 👍 unknown']]);
  });

  it('tab closed mid-send: after restart unknown, retry refused, after resolve allowed', async () => {
    seed({});
    await open();
    expect(labels('a1')).toEqual(['you 👍 unknown']);
    await reactTo();
    expect([view.told, clicks]).toEqual([['refused'], 0]);
    badges('a1')[0]!.resolve!();
    await tick();
    expect([recs(), badges('a1')]).toEqual([[], []]);
    await reactTo();
    expect(clicks).toBe(1);
  });

  it("the site changes the turn's id: still hidden, badge stays, record re-bound", async () => {
    await open();
    await reactTo();
    await tick();
    byId('u2').outerHTML = msg('user', 'srv2', byId('u2').textContent!);
    await tick();
    expect([hidden('srv2'), recs()[0]!.turnId, labels('a1')]).toEqual([true, 'srv2', ['you 👍 sent']]);
  });

  it('older messages unload and return: no badge moves', async () => {
    add(msg('user', 'u2', 'More') + msg('assistant', 'a2', react('[slopchat-react: 🎉 | to: "Please"]')));
    await open();
    expect(labels('u1')).toEqual(['assistant 🎉 sent']);
    const old = [byId('u1'), byId('a1')];
    old.forEach((e) => e.remove());
    byId('a2').querySelector('p')!.textContent = 'Done!';
    await tick();
    expect([labels('u2'), recs('u1').length]).toEqual([[], 1]);
    $('#log').prepend(...old);
    await tick();
    expect([labels('u1'), labels('u2')]).toEqual([['assistant 🎉 sent'], []]);
  });

  it('turn without id: entry off, no badge', async () => {
    add('<div class="msg assistant">no id</div>');
    await open();
    const el = $('.msg:last-child');
    expect([view.entries.get(el), view.entries.get(byId('a1')), view.shownBadges.has(el)]).toEqual([false, true, false]);
  });
});

describe('assistant lines', () => {
  const reply = async (html = react()) => {
    add(msg('user', 'u2', 'Nice') + msg('assistant', 'a2', html));
    await open();
  };

  it('regenerated without its reaction: badge gone', async () => {
    await reply();
    expect([labels('u2'), line().hasAttribute(HIDDEN)]).toEqual([['assistant 🎉 sent'], true]);
    line().textContent = 'Other words';
    await tick();
    expect([labels('u2'), recs('u2'), line().hasAttribute(HIDDEN)]).toEqual([[], [], false]);
  });

  it('regenerated under a new id: the old badge goes too', async () => {
    await reply();
    byId('a2').outerHTML = msg('assistant', 'a3', '<p>Fresh answer</p>');
    await tick();
    expect([labels('u2'), recs('u2')]).toEqual([[], []]);
  });

  it('removed assistant badge stays gone after reload', async () => {
    await reply();
    badges('u2')[0]!.remove();
    await tick();
    await reload();
    expect([labels('u2'), recs('u2')[0]!.removed, line().hasAttribute(HIDDEN)]).toEqual([[], true, true]);
  });

  it('a hidden line can be shown again', async () => {
    await reply();
    view.reveals.get(byId('a2'))!.toggle();
    expect(line().hasAttribute(HIDDEN)).toBe(false);
  });

  it('reaction line hidden only after storage succeeded; the failure is told once', async () => {
    failing = true;
    await reply();
    expect([line().hasAttribute(HIDDEN), view.told]).toEqual([false, ['storage']]);
    failing = false;
    line().textContent = '[slopchat-react: 🚀 | to: last]';
    await tick();
    expect([line().hasAttribute(HIDDEN), labels('u2'), view.told]).toEqual([true, ['assistant 🚀 sent'], ['storage']]);
  });

  it('a malformed line gives the note; an unmatched quote only stays visible', async () => {
    await reply(react('[slopchat-react: nope]'));
    expect(view.notes).toContain('malformed line');
    view.notes.length = 0;
    line().textContent = '[slopchat-react: 🎉 | to: "not loaded"]';
    await tick();
    expect([view.notes, line().hasAttribute(HIDDEN), recs('u2')]).toEqual([[null], false, []]);
  });

  it('our own reaction message is not a target', async () => {
    seed({});
    add(msg('user', 'u2', own('aaaaaaaa')) + msg('assistant', 'a2', react()));
    await open();
    expect(labels('u1')).toEqual(['assistant 🎉 sent']);
  });

  it('reply still streaming: no parsing, no note, no shortcode', async () => {
    await open();
    streaming(true);
    add(msg('user', 'u2', 'Nice') + msg('assistant', 'a2', react()));
    const prose = vi.spyOn(fixtureSite, 'prose');
    drawn.length = 0;
    view.notes.length = 0;
    await tick();
    expect([prose.mock.calls.length, view.notes, drawn]).toEqual([0, [], []]);
    streaming(false);
    await tick();
    expect([labels('u2'), drawn.includes(byId('a2'))]).toEqual([['assistant 🎉 sent'], true]);
    prose.mockRestore();
  });
});

describe('the page', () => {
  it('tells the view where the message box is', async () => {
    await open();
    expect(view.boxes.at(-1)).toBe($('#composer'));
    $('#composer').remove();
    add(msg('user', 'u2', 'more'));
    await tick();
    expect(view.boxes.at(-1)).toBeNull();
  });

  it('a hidden reaction message gets no shortcode glyphs', async () => {
    seed({ status: 'observed' });
    add(msg('user', 'u2', own('aaaaaaaa')));
    drawn.length = 0;
    await open();
    expect([hidden('u2'), drawn.includes(byId('u2'))]).toEqual([true, false]);
  });

  it('stays quiet off a conversation', async () => {
    history.replaceState(null, '', '/');
    $('#log').innerHTML = '';
    await open();
    await tick(20_000);
    expect(view.told).toEqual([]);
  });

  it('navigation closes the picker and leaves no badge of the old chat', async () => {
    seed({ status: 'observed' });
    await open();
    expect(view.shownBadges.size).toBe(1);
    history.pushState(null, '', '/?c=t2');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await tick();
    expect([view.closed, view.shownBadges.size]).toEqual([1, 0]);
  });

  it('a conversation with no messages is told once', async () => {
    $('#log').innerHTML = '';
    await open();
    await tick(20_000);
    expect(view.told).toEqual(['no-messages']);
  });

  it('work follows change', async () => {
    $('#log').innerHTML = Array.from({ length: 200 }, (_, i) => msg('user', `u${i}`, `q ${i}`) + msg('assistant', `a${i}`, `<p>r ${i}</p>`)).join('');
    await open();
    const prose = vi.spyOn(fixtureSite, 'prose');
    const text = vi.spyOn(fixtureSite, 'text');
    drawn.length = 0;
    const node = byId('a199').querySelector('p')!.firstChild as Text;
    for (let i = 0; i < 100; i++) {
      node.data = `w ${i}`;
      await tick(10);
    }
    await tick();
    const read = [...prose.mock.calls, ...text.mock.calls].map(([t]) => t.id);
    expect([...new Set(read)]).toEqual(['a199']);
    expect(new Set(drawn)).toEqual(new Set([byId('a199')]));
    expect(gets).toBe(1);
    prose.mockRestore();
    text.mockRestore();
  });

  it('replaced transcript root: everything is found again once', async () => {
    seed({ status: 'observed' });
    await open();
    const prose = vi.spyOn(fixtureSite, 'prose');
    drawn.length = 0;
    $('#log').replaceWith($('#log').cloneNode(true));
    await tick();
    expect(prose.mock.calls.map(([t]) => t.id)).toEqual(['a1']);
    expect(drawn).toEqual([byId('u1'), byId('a1')]);
    expect(labels('a1')).toEqual(['you 👍 sent']);
    prose.mockRestore();
  });
});
