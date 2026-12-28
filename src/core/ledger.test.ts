import { afterEach, describe, expect, it, vi } from 'vitest';
import { openLedger, type Area, type Ledger, type Listen, type Rec } from './ledger';

function memory(init: Record<string, unknown> = {}) {
  const data = new Map<string, unknown>(Object.entries(init));
  const subs = new Set<Parameters<Listen>[0]>();
  const emit = (c: Record<string, { newValue?: unknown }>) => subs.forEach((s) => s(structuredClone(c)));
  const area = {
    get: vi.fn(async (k: null | string | string[]) => {
      const keys = k === null ? [...data.keys()] : [k].flat();
      return structuredClone(Object.fromEntries(keys.filter((x) => data.has(x)).map((x) => [x, data.get(x)])));
    }),
    set: vi.fn(async (items: Record<string, any>) => {
      for (const [k, v] of Object.entries(items)) data.set(k, structuredClone(v));
      emit(Object.fromEntries(Object.entries(items).map(([k, v]) => [k, { newValue: v }])));
    }),
    remove: vi.fn(async (k: string | string[]) => {
      for (const x of [k].flat()) data.delete(x);
      emit(Object.fromEntries([k].flat().map((x) => [x, {}])));
    }),
  } satisfies Area;
  const listen: Listen = (cb) => (subs.add(cb), () => void subs.delete(cb));
  return { area, listen, data };
}

function fakeLocks(): LockManager {
  const held = new Map<string, Promise<unknown>>();
  return {
    request(name: string, a: any, b?: any) {
      const cb = b ?? a;
      if (a.ifAvailable && held.has(name)) return Promise.resolve(cb(null));
      const run: Promise<unknown> = (held.get(name) ?? Promise.resolve())
        .catch(() => {})
        .then(() => cb({ name }))
        .finally(() => { if (held.get(name) === run) held.delete(name); });
      held.set(name, run);
      return run;
    },
  } as LockManager;
}

describe('Firefox content script', () => {
  class PagePromise<T> extends Promise<T> {}
  // Like Firefox: the callback must be exported, and only a promise of the page's realm can be read.
  function pageRealm() {
    const inner = fakeLocks() as any;
    vi.stubGlobal('window', { Promise: PagePromise });
    vi.stubGlobal('exportFunction', (f: Function) => Object.assign(f, { exported: true }));
    return {
      request(name: string, a: any, b?: any) {
        const cb = b ?? a;
        if (!cb.exported) throw new Error('Permission denied to access property "then"');
        return inner.request(name, b ? a : {}, (lock: unknown) => {
          const out = cb(lock);
          if (lock && !(out instanceof PagePromise)) throw new Error('Permission denied to access property "then"');
          return out;
        });
      },
    } as LockManager;
  }

  it('saves, holds the lock against another tab and frees it before the holder resumes', async () => {
    const mem = memory();
    const locks = pageRealm();
    const one = await open(mem, locks);
    const two = await open(mem, locks);
    await one.change('c1', 'm1', add(rec('up')));
    expect(one.conversation('c1').m1).toHaveLength(1);
    const { release, done } = await hold(one);
    expect(await two.exclusive('send:c1', async () => 2)).toEqual({ got: false });
    release();
    expect(await done).toEqual({ got: true, value: 1 });
    expect(await two.exclusive('send:c1', async () => 2)).toEqual({ got: true, value: 2 });
  });

  it('an error inside the lock reaches the caller and frees it', async () => {
    const l = await open(memory(), pageRealm());
    await expect(l.exclusive('send:c1', async () => { throw new Error('quota'); })).rejects.toThrow('quota');
    expect(await l.exclusive('send:c1', async () => 1)).toEqual({ got: true, value: 1 });
  });
});

describe('recover', () => {
  // Holding the send lock for nothing told a quick pick that another tab was sending.
  it('asks for no lock when no send was cut off', async () => {
    const locks = fakeLocks();
    const request = vi.spyOn(locks, 'request');
    const l = await open(memory({ 'chatgpt:c1:m1': [rec('up')] }), locks);
    await l.recover('c1');
    expect(request).not.toHaveBeenCalled();
  });
});

// takes send:c1 and returns once it is really held
async function hold(l: Ledger) {
  let release!: () => void;
  let done!: Promise<unknown>;
  await new Promise<void>((started) => {
    done = l.exclusive('send:c1', () => new Promise<number>((r) => {
      release = () => r(1);
      started();
    }));
  });
  return { release, done };
}

const rec = (reactionId: string, extra: Partial<Rec> = {}): Rec => ({ reactionId, ts: 1, status: 'observed', ...extra });
const add = (r: Rec) => (rs: Rec[]) => [...rs, r];

async function open(mem = memory(), locks = fakeLocks()) {
  const ledger = openLedger('chatgpt', mem.area, mem.listen, locks);
  await ledger.ready;
  return ledger;
}

afterEach(() => vi.unstubAllGlobals());

describe('ledger', () => {
  it('reads old records with honest states', async () => {
    const l = await open(memory({
      'chatgpt:c1:m': [
        { reactionId: 'a', ts: 1, status: 'acked' },
        { reactionId: 'b', ts: 2, status: 'sent' },
        { reactionId: 'c', ts: 3, status: 'failed' },
        { reactionId: 'd', ts: 4, status: 'queued' },
        { reactionId: 'e', ts: 5, status: 'sent', from: 'assistant' },
        { reactionId: 'f', ts: 6, status: 'queued', token: 't' },
      ],
    }));
    expect(l.conversation('c1').m!.map((r) => r.status)).toEqual(['observed', 'unknown', 'unknown', 'unknown', 'observed', 'queued']);
  });

  it('two tabs adding to the same message keep both', async () => {
    const mem = memory();
    const locks = fakeLocks();
    const a = await open(mem, locks);
    const b = await open(mem, locks);
    await Promise.all([a.change('c1', 'm', add(rec('a'))), b.change('c1', 'm', add(rec('b')))]);
    expect((mem.data.get('chatgpt:c1:m') as Rec[]).map((r) => r.reactionId)).toEqual(['a', 'b']);
  });

  it('exclusive is refused while another tab holds it', async () => {
    const mem = memory();
    const locks = fakeLocks();
    const a = await open(mem, locks);
    const b = await open(mem, locks);
    const first = await hold(a);
    const fn = vi.fn(async () => 2);
    expect(await b.exclusive('send:c1', fn)).toEqual({ got: false });
    expect(fn).not.toHaveBeenCalled();
    first.release();
    expect(await first.done).toEqual({ got: true, value: 1 });
    expect(await b.exclusive('send:c1', fn)).toEqual({ got: true, value: 2 });
  });

  it('reads everything once', async () => {
    const mem = memory({ prefs: { x: 1 } });
    const l = await open(mem);
    for (let i = 0; i < 10; i++) l.conversation('c1');
    for (let i = 0; i < 3; i++) await mem.area.set({ [`chatgpt:c1:m${i}`]: [rec('a')] });
    expect(Object.keys(l.conversation('c1'))).toHaveLength(3);
    expect(l.value('prefs')).toEqual({ x: 1 });
    expect(mem.area.get.mock.calls.filter(([k]) => k === null)).toHaveLength(1);
  });

  it('a change from another tab arrives in memory and fires onChange', async () => {
    const mem = memory();
    const a = await open(mem);
    const b = await open(mem);
    const cb = vi.fn();
    const off = a.onChange(cb);
    await b.change('c1', 'm', add(rec('a')));
    expect(a.conversation('c1').m).toEqual([rec('a')]);
    expect(cb).toHaveBeenCalledTimes(1);
    await b.change('c1', 'm', () => []);
    expect(a.conversation('c1')).toEqual({});
    expect(mem.data.has('chatgpt:c1:m')).toBe(false);
    off();
    await b.change('c1', 'm', add(rec('b')));
    expect(cb).toHaveBeenCalledTimes(2);
    a.stop();
    await b.change('c1', 'n', add(rec('c')));
    expect(a.conversation('c1').n).toBeUndefined();
  });

  it('a change during the first read is not overwritten by it', async () => {
    const mem = memory({ 'chatgpt:c1:m': [rec('old')] });
    const stale = await mem.area.get(null);
    mem.area.get.mockImplementationOnce(async () => {
      await mem.area.remove('chatgpt:c1:m');
      return stale;
    });
    expect((await open(mem)).conversation('c1')).toEqual({});
  });

  it('recover', async () => {
    const mem = memory({
      'chatgpt:c1:m': [rec('q', { status: 'queued', token: 't' }), rec('s', { status: 'attempted' }), rec('o')],
      'chatgpt:c1:n': [rec('q', { status: 'queued', token: 't' })],
      'chatgpt:c2:m': [rec('s', { status: 'attempted' })],
    });
    const locks = fakeLocks();
    const a = await open(mem, locks);
    const b = await open(mem, locks);
    const held = await hold(b);
    await a.recover('c1');
    expect(mem.area.set).not.toHaveBeenCalled();
    expect(mem.area.remove).not.toHaveBeenCalled();
    held.release();
    await held.done;
    await a.recover('c1');
    expect(a.conversation('c1')).toEqual({ m: [rec('s', { status: 'unknown' }), rec('o')] });
    expect(mem.data.has('chatgpt:c1:n')).toBe(false);
    expect(a.conversation('c2').m![0]!.status).toBe('attempted');
  });

  it('a refused write rejects and memory keeps the old value', async () => {
    const mem = memory({ 'chatgpt:c1:m': [rec('a')] });
    const l = await open(mem);
    mem.area.set.mockRejectedValueOnce(new Error('quota'));
    await expect(l.change('c1', 'm', add(rec('b')))).rejects.toThrow('quota');
    expect(l.conversation('c1').m).toEqual([rec('a')]);
  });

  it('conversation "c1" never sees "c10" and message ids containing ":" survive', async () => {
    const l = await open(memory({ 'chatgpt:c10:m': [rec('x')], 'claude:c1:m': [rec('y')] }));
    await l.change('c1', 'a:b:c', add(rec('a')));
    expect(l.conversation('c1')).toEqual({ 'a:b:c': [rec('a')] });
  });

  it('still queues and refuses inside one page without Web Locks', async () => {
    vi.stubGlobal('navigator', {});
    const mem = memory();
    const l = openLedger('chatgpt', mem.area, mem.listen);
    await Promise.all([l.change('c1', 'm', add(rec('a'))), l.change('c1', 'm', add(rec('b')))]);
    expect(l.conversation('c1').m).toHaveLength(2);
    const first = await hold(l);
    expect(await l.exclusive('send:c1', async () => 1)).toEqual({ got: false });
    first.release();
    await first.done;
    expect(await l.exclusive('send:c1', async () => 1)).toEqual({ got: true, value: 1 });
  });
});
