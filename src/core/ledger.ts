// Reaction records per message, kept in memory and written under a lock so tabs do not overwrite each other.
export type Status = 'queued' | 'attempted' | 'observed' | 'unknown';
export interface Rec { reactionId: string; ts: number; status: Status; token?: string; turnId?: string; removed?: true; from?: 'assistant'; assistantId?: string }
export interface Area { get(k: null | string | string[]): Promise<Record<string, any>>; set(i: Record<string, any>): Promise<void>; remove(k: string | string[]): Promise<void> }
export type Listen = (cb: (changes: Record<string, { newValue?: unknown }>) => void) => () => void;
export interface Ledger {
  ready: Promise<void>;
  conversation(conv: string): Record<string, Rec[]>;
  value(key: string): unknown;
  change(conv: string, messageId: string, fn: (recs: Rec[]) => Rec[]): Promise<Rec[]>;
  exclusive<T>(name: string, fn: () => Promise<T>): Promise<{ got: true; value: T } | { got: false }>;
  recover(conv: string): Promise<void>;
  onChange(cb: () => void): () => void;
  stop(): void;
}

// Older versions stored 'acked', 'sent', 'failed' and a 'queued' without a token; none of the last three proves anything.
function honest(r: any): Rec {
  const status: Status =
    r.from === 'assistant' || r.status === 'acked' || r.status === 'observed' ? 'observed'
    : r.status === 'attempted' || (r.status === 'queued' && r.token) ? r.status
    : 'unknown';
  return { ...r, status };
}

// shortcut: no lock between tabs without Web Locks, replace if a supported browser lacks them
const tails = new Map<string, Promise<unknown>>();
const pageLocks = {
  request(name: string, a: any, b?: any) {
    const cb = b ?? a;
    if (a.ifAvailable && tails.has(name)) return Promise.resolve(cb(null));
    // freed before the caller resumes, so an immediate retry is not refused
    const run: Promise<unknown> = (tails.get(name) ?? Promise.resolve())
      .catch(() => {})
      .then(() => cb({ name }))
      .finally(() => { if (tails.get(name) === run) tails.delete(name); });
    tails.set(name, run);
    return run;
  },
} as LockManager;

// A Firefox content script's own promise is unreadable to the lock manager ("Permission denied to access
// property then"), so the lock is held by a page-realm one. It comes through Xray wrappers: the page cannot
// replace or watch the lock request or the promise. The work and its result stay on our side.
function xrayLocks(locks: LockManager): LockManager {
  const g = globalThis as any;
  if (!g.exportFunction) return locks;
  return {
    async request(name: string, a: any, b?: any) {
      const cb = b ?? a;
      let out!: Promise<unknown>;
      const held = (lock: unknown) => {
        out = new Promise((r) => r(cb(lock)));
        // free() takes nothing: a value of ours could not be read over there either.
        return new g.window.Promise(g.exportFunction((free: () => void) => void out.then(() => free(), () => free()), g.window));
      };
      const run = g.exportFunction(held, g.window);
      await (b ? locks.request(name, a, run) : locks.request(name, run));
      return out;
    },
  } as LockManager;
}

export function openLedger(platform: string, area: Area, listen: Listen, manager: LockManager = globalThis.navigator?.locks ?? pageLocks): Ledger {
  const locks = xrayLocks(manager);
  const mem = new Map<string, unknown>();
  const touched = new Set<string>(); // changed while the first read was still under way
  const subs = new Set<() => void>();
  const keep = (key: string, value: unknown) => {
    touched.add(key);
    if (value === undefined) mem.delete(key);
    else mem.set(key, value);
  };
  const unlisten = listen((changes) => {
    for (const [k, c] of Object.entries(changes)) keep(k, c.newValue);
    subs.forEach((cb) => cb());
  });
  const ready = area.get(null).then((all) => {
    for (const [k, v] of Object.entries(all)) if (!touched.has(k)) mem.set(k, v);
  });

  const conversation = (conv: string) => {
    const prefix = `${platform}:${conv}:`;
    const out: Record<string, Rec[]> = {};
    for (const [k, v] of mem) if (k.startsWith(prefix)) out[k.slice(prefix.length)] = (v as any[]).map(honest);
    return out;
  };

  const change: Ledger['change'] = (conv, messageId, fn) => {
    const key = `${platform}:${conv}:${messageId}`;
    return locks.request(`slopchat:${key}`, async () => {
      const next = fn(((await area.get(key))[key] ?? []).map(honest));
      if (next.length) await area.set({ [key]: next });
      else await area.remove(key);
      keep(key, next.length ? next : undefined);
      return next;
    });
  };

  const exclusive: Ledger['exclusive'] = (name, fn) =>
    locks.request(`slopchat:${platform}:${name}`, { ifAvailable: true }, async (lock) =>
      lock ? { got: true as const, value: await fn() } : { got: false as const });

  // A send cut off by a closed tab: still queued means it never left; attempted means nobody knows.
  const pending = (r: Rec) => r.status === 'queued' || r.status === 'attempted';
  const recover = async (conv: string) => {
    await ready;
    // Only then: while this holds the lock a pick is told that another tab is sending.
    if (!Object.values(conversation(conv)).some((recs) => recs.some(pending))) return;
    await exclusive(`send:${conv}`, async () => {
      for (const [id, recs] of Object.entries(conversation(conv))) {
        if (!recs.some(pending)) continue;
        await change(conv, id, (rs) =>
          rs.filter((r) => r.status !== 'queued').map((r) => (r.status === 'attempted' ? { ...r, status: 'unknown' } : r)));
      }
    });
  };

  return {
    ready,
    conversation,
    value: (key) => mem.get(key),
    change,
    exclusive,
    recover,
    onChange: (cb) => (subs.add(cb), () => void subs.delete(cb)),
    stop: () => {
      unlisten();
      subs.clear();
    },
  };
}
