export interface Changes { dirty: Set<Element>; all: boolean; settled: boolean }
export interface Tracker { quietFor(ms: number): boolean; again(): void; stop(): void }
export const SETTLE_MS = 800;
const FRAMELESS_MS = 100;
const WATCH: MutationObserverInit = { childList: true, characterData: true, subtree: true };
// A site may only relabel its Stop button when a reply ends.
const WATCH_BOX: MutationObserverInit = { ...WATCH, attributeFilter: ['aria-label', 'type', 'disabled', 'data-testid'] };

export function track(o: {
  root(): Element | null;
  path(): string;
  ignore(n: Node): boolean;
  box(): Element | null;
  hot(dirty: Set<Element>): void;
  flush(c: Changes): void;
  moved(): void;
}): Tracker {
  let root = o.root();
  let box = o.box();
  let path = o.path();
  let last = Date.now();
  let dirty = new Set<Element>(); // since the last flush
  let since = new Set<Element>(); // since the last settled flush
  let all = true;
  let allSince = true;
  let frame = 0;
  let fallback: ReturnType<typeof setTimeout> | undefined;
  let settle: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const cancelFlush = () => {
    cancelAnimationFrame(frame);
    clearTimeout(fallback);
    fallback = undefined;
  };
  const emit = (settled: boolean) => {
    cancelFlush();
    const c = { dirty: settled ? since : dirty, all: all || (settled && allSince), settled };
    dirty = new Set();
    all = false;
    if (settled) {
      since = new Set();
      allSince = false;
    }
    o.flush(c);
  };
  const schedule = () => {
    if (fallback !== undefined) return;
    fallback = setTimeout(() => emit(false), FRAMELESS_MS);
    frame = requestAnimationFrame(() => emit(false));
  };
  const changed = () => {
    schedule();
    clearTimeout(settle);
    settle = setTimeout(() => emit(true), SETTLE_MS);
  };

  const own = (n: Node | null) => {
    for (; n && n !== root && n !== box; n = n.parentNode) if (o.ignore(n)) return true;
    return false;
  };
  const read = (records: MutationRecord[]) => {
    if (check()) return;
    const batch = new Set<Element>();
    let seen = false;
    for (const r of records) {
      // A node already taken out still reports; its removal was its parent's record.
      if (!r.target.isConnected || own(r.target)) continue;
      if (r.type === 'childList' && [...r.addedNodes, ...r.removedNodes].every((n) => o.ignore(n))) continue;
      seen = true;
      if (!box?.contains(r.target)) last = Date.now();
      const el = r.target instanceof Element ? r.target : r.target.parentElement;
      if (el) batch.add(el);
    }
    if (!seen) return;
    for (const el of batch) {
      dirty.add(el);
      since.add(el);
    }
    changed();
    o.hot(batch);
  };

  const observer = new MutationObserver(read);
  const bind = () => {
    observer.disconnect();
    if (root) observer.observe(root, WATCH);
    if (box) observer.observe(box, WATCH_BOX);
  };

  // True when the page moved; what was collected belongs to the old page and is dropped.
  function check() {
    if (stopped) return true;
    const nextPath = o.path();
    const nextRoot = root?.isConnected ? root : o.root();
    const nextBox = box?.isConnected ? box : o.box();
    const move = nextPath !== path || nextRoot !== root;
    if (!move && nextBox === box) return false;
    const pending = move ? [] : observer.takeRecords();
    path = nextPath;
    root = nextRoot;
    box = move ? o.box() : nextBox;
    bind();
    if (move) {
      dirty = new Set();
      since = new Set();
      all = allSince = true;
      last = Date.now();
      changed();
      o.moved();
    } else {
      changed();
      if (pending.length) read(pending);
    }
    return move;
  }

  const body = new MutationObserver(() => void check());
  body.observe(document.body, { childList: true, subtree: true });
  const navigation: EventTarget | undefined = (window as any).navigation;
  window.addEventListener('popstate', check);
  navigation?.addEventListener('currententrychange', check);
  bind();
  changed();

  return {
    quietFor: (ms) => Date.now() - last >= ms,
    again() {
      if (stopped) return;
      all = true;
      schedule();
    },
    stop() {
      stopped = true;
      observer.disconnect();
      body.disconnect();
      window.removeEventListener('popstate', check);
      navigation?.removeEventListener('currententrychange', check);
      cancelFlush();
      clearTimeout(settle);
    },
  };
}
