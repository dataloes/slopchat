// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { findComposer } from '../adapters/compose';
import { openLedger, type Area, type Rec } from './ledger';
import { pin, send, type SendDeps } from './send';
import type { Site, Turn } from './types';

const SEL = { editor: 'textarea', composerRoot: 'form', send: 'button.send', stop: '.stop', pending: '.file', notIn: '[data-turn]' };
const KEY = 'test:c1:a2';

function setup({ auto = true, button = true } = {}) {
  document.body.innerHTML = `<main>
    <div data-turn="a1">Here is the first plan. It has steps.<pre>code()</pre></div>
    <div data-turn="a2">Second answer</div></main>
    <form><textarea></textarea></form>`;
  const form = document.querySelector('form')!;
  const box = document.querySelector('textarea')!;
  const s = { conv: 'c1', clicks: 0 };
  const addButton = (disabled: boolean) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'send';
    b.disabled = disabled;
    b.addEventListener('click', () => s.clicks++);
    form.append(b);
    return b;
  };
  const sendButton = button ? addButton(true) : null;
  if (auto) box.addEventListener('input', () => { sendButton!.disabled = box.value === ''; });

  const toTurn = (el: Element): Turn => ({ id: el.getAttribute('data-turn') || null, role: 'assistant', el, row: el });
  const site: Site = {
    platform: 'test',
    conversationId: () => s.conv,
    transcript: () => document.querySelector('main'),
    turns: () => [...document.querySelectorAll('[data-turn]')].map(toTurn),
    turnOf: (n) => {
      const el = (n as Element).closest('[data-turn]');
      return el && toTurn(el);
    },
    text: (t) => t.el.textContent!,
    prose: (t) => {
      const copy = t.el.cloneNode(true) as Element;
      copy.querySelectorAll('pre').forEach((e) => e.remove());
      return copy.textContent!;
    },
    composer: () => findComposer(SEL),
  };

  const data: Record<string, any> = {};
  const hooks: { set?: (items: Record<string, Rec[]>) => void } = {};
  const area: Area = {
    get: async (k) => (k === null ? { ...data } : { [k as string]: data[k as string] }),
    set: async (items) => {
      hooks.set?.(items);
      Object.assign(data, items);
    },
    remove: async (k) => void delete data[k as string],
  };
  const ledger = openLedger('test', area, () => () => {});
  const deps: SendDeps = { site, ledger, quiet: () => true, glyphOf: () => '👍' };
  const target = (id = 'a2') => pin(site, toTurn(document.querySelector(`[data-turn="${id}"]`)!))!;
  // resolves once our text is in the box and send() is waiting
  const written = () => new Promise<void>((r) => box.addEventListener('input', () => setTimeout(r), { once: true }));
  const recs = (): Rec[] => data[KEY] ?? [];
  return { s, box, form, sendButton, addButton, site, data, hooks, deps, ledger, area, target, written, recs };
}

const status = (recs: Rec[]) => recs.map((r) => r.status);

describe('pin', () => {
  it('needs a turn id and a conversation id', () => {
    const p = setup();
    const [turn] = p.site.turns();
    expect(pin(p.site, { ...turn!, id: null })).toBeNull();
    p.s.conv = '';
    expect(pin(p.site, turn!)).toBeNull();
  });
});

describe('send', () => {
  it('sends an ordinary reaction with one click', async () => {
    const p = setup();
    const out = await send(p.deps, p.target(), 'up');
    expect(out.kind).toBe('attempted');
    expect(p.s.clicks).toBe(1);
    expect(p.box.value).toContain('to your last message');
    expect(status(p.recs())).toEqual(['attempted']);
  });

  it('quotes the opening words of an earlier reply', async () => {
    const p = setup();
    await send(p.deps, p.target('a1'), 'up');
    expect(p.box.value).toContain('your message beginning "Here is the first plan. It has steps."');
    expect(p.s.clicks).toBe(1);
  });

  it('refuses while a file is waiting', async () => {
    const p = setup();
    p.form.insertAdjacentHTML('beforeend', '<div class="file"></div>');
    expect(await send(p.deps, p.target(), 'up')).toEqual({ kind: 'refused', why: 'pending' });
    expect([p.s.clicks, p.box.value, p.recs()]).toEqual([0, '', []]);
  });

  it('refuses when text is typed while the record is stored', async () => {
    const p = setup();
    p.hooks.set = () => { p.box.value = 'half a thought'; };
    expect(await send(p.deps, p.target(), 'up')).toEqual({ kind: 'refused', why: 'draft' });
    expect([p.s.clicks, p.box.value, p.recs()]).toEqual([0, 'half a thought', []]);
  });

  it('leaves replacement text alone when Send appears after it', async () => {
    const p = setup({ auto: false, button: false });
    const w = p.written();
    const out = send(p.deps, p.target(), 'up');
    await w;
    p.box.value = 'mine';
    p.addButton(false);
    expect(await out).toEqual({ kind: 'cancelled', why: 'edited', left: false });
    expect([p.s.clicks, p.box.value, p.recs()]).toEqual([0, 'mine', []]);
  });

  it('removes nothing when the person adds words to ours', async () => {
    const p = setup({ auto: false });
    const w = p.written();
    const out = send(p.deps, p.target(), 'up');
    await w;
    p.box.value += ' and more';
    const both = p.box.value;
    p.box.dispatchEvent(new Event('input', { bubbles: true }));
    expect(await out).toEqual({ kind: 'cancelled', why: 'edited', left: true });
    expect([p.s.clicks, p.box.value, p.recs()]).toEqual([0, both, []]);
  });

  it('cancels on navigation and keeps the new draft', async () => {
    const p = setup({ auto: false });
    const w = p.written();
    const out = send(p.deps, p.target(), 'up');
    await w;
    p.s.conv = 'c2';
    p.box.value = 'other draft';
    document.querySelector('main')!.innerHTML = '';
    expect(await out).toEqual({ kind: 'cancelled', why: 'moved', left: false });
    expect([p.s.clicks, p.box.value, p.recs()]).toEqual([0, 'other draft', []]);
  });

  it('cancels when the Send control is replaced', async () => {
    const p = setup({ auto: false });
    const w = p.written();
    const out = send(p.deps, p.target(), 'up');
    await w;
    p.sendButton!.remove();
    p.addButton(false);
    expect(await out).toEqual({ kind: 'cancelled', why: 'control', left: false });
    expect([p.s.clicks, p.box.value, p.recs()]).toEqual([0, '', []]);
  });

  it('cancels with two Send controls', async () => {
    const p = setup();
    p.addButton(true);
    expect(await send(p.deps, p.target(), 'up')).toEqual({ kind: 'cancelled', why: 'control', left: false });
    expect([p.s.clicks, p.box.value, p.recs()]).toEqual([0, '', []]);
  });

  it('refuses with two editors', async () => {
    const p = setup();
    p.form.append(document.createElement('textarea'));
    expect(await send(p.deps, p.target(), 'up')).toEqual({ kind: 'refused', why: 'ambiguous' });
    expect([p.s.clicks, p.box.value, p.recs()]).toEqual([0, '', []]);
  });

  it('gives up when Send never enables, and the next reaction works', async () => {
    const p = setup({ auto: false });
    const t = p.target();
    expect(await send({ ...p.deps, timeoutMs: 20 }, t, 'up')).toEqual({ kind: 'cancelled', why: 'timeout', left: false });
    expect([p.s.clicks, p.box.value, p.recs()]).toEqual([0, '', []]);
    p.box.addEventListener('input', () => { p.sendButton!.disabled = p.box.value === ''; });
    expect((await send(p.deps, t, 'up')).kind).toBe('attempted');
    expect(p.s.clicks).toBe(1);
  });

  it('cancels when the reply is regenerated in place', async () => {
    const p = setup({ auto: false });
    const w = p.written();
    const out = send(p.deps, p.target(), 'up');
    await w;
    document.querySelector('[data-turn="a2"]')!.firstChild!.textContent = 'Another answer';
    expect(await out).toEqual({ kind: 'cancelled', why: 'moved', left: false });
    expect([p.s.clicks, p.box.value, p.recs()]).toEqual([0, '', []]);
  });

  it('cancels when composition starts', async () => {
    const p = setup({ auto: false });
    const w = p.written();
    const out = send(p.deps, p.target(), 'up');
    await w;
    p.box.dispatchEvent(new Event('compositionstart', { bubbles: true }));
    expect(await out).toMatchObject({ kind: 'cancelled', why: 'pending' });
    expect([p.s.clicks, p.box.value, p.recs()]).toEqual([0, '', []]);
  });

  it.each(['attempted', 'unknown'] as const)('does not repeat an %s reaction', async (was) => {
    const p = setup();
    p.data[KEY] = [{ reactionId: 'up', ts: 1, status: was, token: 'aaaaaaaa' }];
    expect(await send(p.deps, p.target(), 'up')).toEqual({ kind: 'refused', why: 'unresolved' });
    expect([p.s.clicks, p.box.value, status(p.recs())]).toEqual([0, '', [was]]);
  });

  it('refuses a duplicate and restores a locally removed one without writing', async () => {
    const p = setup();
    p.data[KEY] = [{ reactionId: 'up', ts: 1, status: 'observed', removed: true }];
    expect(await send(p.deps, p.target(), 'up')).toEqual({ kind: 'refused', why: 'restored' });
    expect(p.recs()[0]!.removed).toBeUndefined();
    expect(await send(p.deps, p.target(), 'up')).toEqual({ kind: 'refused', why: 'duplicate' });
    expect([p.s.clicks, p.box.value, status(p.recs())]).toEqual([0, '', ['observed']]);
  });

  it('refuses a second tab during a send', async () => {
    const p = setup({ auto: false });
    const w = p.written();
    const first = send(p.deps, p.target(), 'up');
    await w;
    const other = openLedger('test', p.area, () => () => {});
    const text = p.box.value;
    expect(await send({ ...p.deps, ledger: other }, p.target(), 'up')).toEqual({ kind: 'refused', why: 'elsewhere' });
    expect([p.s.clicks, p.box.value, status(p.recs())]).toEqual([0, text, ['queued']]);
    p.sendButton!.disabled = false;
    expect((await first).kind).toBe('attempted');
    expect(p.s.clicks).toBe(1);
  });

  it('leaves the page untouched when storage refuses', async () => {
    const p = setup();
    p.hooks.set = () => { throw new Error('quota'); };
    await expect(send(p.deps, p.target(), 'up')).rejects.toThrow('quota');
    expect([p.s.clicks, p.box.value, p.recs()]).toEqual([0, '', []]);
  });

  it('does not click when the page changes between ready and click', async () => {
    const p = setup();
    p.hooks.set = (items) => {
      if (items[KEY]![0]!.status === 'attempted') p.s.conv = 'c2';
    };
    expect(await send(p.deps, p.target(), 'up')).toEqual({ kind: 'cancelled', why: 'moved', left: false });
    expect([p.s.clicks, p.box.value, p.recs()]).toEqual([0, '', []]);
  });

  it('empties the box when storing the attempt fails', async () => {
    const p = setup();
    p.hooks.set = (items) => {
      if (items[KEY]![0]!.status === 'attempted') throw new Error('quota');
    };
    await expect(send(p.deps, p.target(), 'up')).rejects.toThrow('quota');
    expect([p.s.clicks, p.box.value, p.recs()]).toEqual([0, '', []]);
  });
});
