// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SETTLE_MS, track, type Changes, type Tracker } from './track';

const $ = (s: string) => document.querySelector(s)!;
let tracker: Tracker;
let flushes: Changes[];
let hot: ReturnType<typeof vi.fn>;
let moved: ReturnType<typeof vi.fn>;

// Delivers pending observer records, then runs `ms` of timers.
const tick = (ms = 100) => vi.advanceTimersByTimeAsync(ms);
const settled = () => flushes.filter((f) => f.settled);
const text = () => $('#m').firstChild as Text;

async function begin() {
  tracker = track({
    root: () => document.querySelector('main'),
    path: () => location.pathname + location.search,
    ignore: (n) => n instanceof Element && n.hasAttribute('data-own'),
    box: () => document.querySelector('form'),
    hot: hot as any,
    flush: (c) => void flushes.push(c),
    moved: moved as any,
  });
  await tick(SETTLE_MS + 100);
  flushes.length = 0;
}

beforeEach(async () => {
  vi.useFakeTimers();
  history.replaceState(null, '', '/c/1');
  document.body.innerHTML = '<main><p id="m">hi</p></main><form><button aria-label="Stop">x</button></form>';
  flushes = [];
  hot = vi.fn();
  moved = vi.fn();
  await begin();
});
afterEach(() => {
  tracker.stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('track', () => {
  it('first flush and again() cover everything', async () => {
    tracker.stop();
    await tick(0);
    tracker = track({ root: () => $('main'), path: () => '', ignore: () => false, box: () => null, hot() {}, flush: (c) => void flushes.push(c), moved() {} });
    await tick();
    expect(flushes.map((f) => [f.all, f.settled])).toEqual([[true, false]]);
    await tick(SETTLE_MS);
    flushes.length = 0;
    tracker.again();
    await tick();
    expect(flushes.map((f) => [f.all, f.settled])).toEqual([[true, false]]);
  });

  it('200 text changes in one task give one flush', async () => {
    for (let i = 0; i < 200; i++) text().data = `w${i}`;
    await tick();
    expect(flushes).toHaveLength(1);
    expect([...flushes[0]!.dirty]).toEqual([$('#m')]);
    expect(flushes[0]!.all).toBe(false);
  });

  it('a pure text change is seen', async () => {
    text().data = 'bye';
    await tick(0);
    expect(hot).toHaveBeenCalledWith(new Set([$('#m')]));
    await tick();
    expect(flushes).toHaveLength(1);
    expect(tracker.quietFor(500)).toBe(false);
    await tick(500);
    expect(tracker.quietFor(500)).toBe(true);
  });

  it('our own nodes cause no flush', async () => {
    const own = document.createElement('span');
    own.setAttribute('data-own', '');
    own.textContent = 'a';
    $('#m').append(own);
    await tick(0);
    (own.firstChild as Text).data = 'b';
    own.append('c');
    await tick(0);
    own.remove();
    await tick(SETTLE_MS + 100);
    expect(flushes).toEqual([]);
    expect(hot).not.toHaveBeenCalled();
    expect(tracker.quietFor(SETTLE_MS)).toBe(true);
  });

  it('a removal marks its target', async () => {
    $('#m').remove();
    await tick();
    expect([...flushes[0]!.dirty]).toEqual([$('main')]);
  });

  it('changes in the message box flush but do not end quiet', async () => {
    $('form').append(document.createElement('i'));
    await tick();
    expect(flushes).toHaveLength(1);
    expect(tracker.quietFor(SETTLE_MS)).toBe(true);
  });

  // Chromium still reports changes to a just-removed node; jsdom does not, so the record is handed over by hand.
  it('a button the site took out of the message box does not end quiet when it changes', async () => {
    tracker.stop();
    const seen: MutationCallback[] = [];
    vi.stubGlobal('MutationObserver', class { constructor(cb: MutationCallback) { seen.push(cb); } observe() {} disconnect() {} takeRecords() { return []; } });
    await begin();
    const gone = document.createElement('button');
    seen[0]!([{ type: 'childList', target: gone, addedNodes: [new Text('Start voice')], removedNodes: [] } as any], null as any);
    expect(tracker.quietFor(SETTLE_MS)).toBe(true);
  });

  it('a relabelled button in the message box gives a settled flush', async () => {
    $('button').setAttribute('aria-label', 'Send');
    await tick(SETTLE_MS);
    expect(settled()).toHaveLength(1);
    expect([...settled()[0]!.dirty]).toEqual([$('button')]);
  });

  it('a replaced message box is watched', async () => {
    $('form').replaceWith(document.createElement('form'));
    await tick(SETTLE_MS);
    flushes.length = 0;
    $('form').setAttribute('data-testid', 'send');
    await tick();
    expect(flushes).toHaveLength(1);
  });

  it('replacing the root moves and rebinds', async () => {
    const next = document.createElement('main');
    next.innerHTML = '<p id="m">new</p>';
    $('main').replaceWith(next);
    await tick();
    expect(moved).toHaveBeenCalledTimes(1);
    expect(flushes.map((f) => f.all)).toEqual([true]);
    flushes.length = 0;
    text().data = 'more';
    await tick();
    expect([...flushes[0]!.dirty]).toEqual([$('#m')]);
  });

  it('pushState without popstate is noticed at the next change', async () => {
    history.pushState(null, '', '/c/2');
    expect(moved).not.toHaveBeenCalled();
    text().data = 'x';
    await tick();
    expect(moved).toHaveBeenCalledTimes(1);
    expect(flushes.map((f) => f.all)).toEqual([true]);
  });

  it('popstate checks at once', () => {
    history.pushState(null, '', '/c/3');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(moved).toHaveBeenCalledTimes(1);
  });

  it('settled arrives once, after the last change', async () => {
    text().data = 'a';
    await tick(SETTLE_MS - 100);
    $('main').append(document.createElement('p'));
    await tick(SETTLE_MS - 1);
    expect(settled()).toEqual([]);
    await tick(SETTLE_MS * 3);
    expect(settled()).toHaveLength(1);
    expect(settled()[0]!.dirty).toEqual(new Set([$('#m'), $('main')]));
  });

  it('flushes once when frames do not run', async () => {
    vi.stubGlobal('requestAnimationFrame', () => 0);
    text().data = 'a';
    await tick(99);
    expect(flushes).toEqual([]);
    await tick(1);
    expect(flushes).toHaveLength(1);
    vi.unstubAllGlobals();
  });

  it('idle page schedules nothing', async () => {
    expect(vi.getTimerCount()).toBe(0);
    await tick(60_000);
    expect(flushes).toEqual([]);
  });

  it('stop disconnects everything', async () => {
    text().data = 'a';
    await tick(0);
    tracker.stop();
    expect(vi.getTimerCount()).toBe(0);
    flushes.length = 0;
    text().data = 'b';
    $('button').setAttribute('aria-label', 'Send');
    history.pushState(null, '', '/c/4');
    window.dispatchEvent(new PopStateEvent('popstate'));
    tracker.again();
    await tick(SETTLE_MS * 2);
    expect(flushes).toEqual([]);
    expect(moved).not.toHaveBeenCalled();
  });
});
