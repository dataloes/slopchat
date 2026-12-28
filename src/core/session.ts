// Joins the parts: what is hidden, which badge shows, when an attempt counts as seen. Works from changes only.
import { hide, isOurs, show } from '../ui/host';
import { cleanCustom, CUSTOM_KEY } from './custom';
import { createGlyphs } from './glyphs';
import type { Ledger, Rec } from './ledger';
import { parseReactions, reactionBlocks, resolveTarget } from './modelReact';
import { MARKER_PREFIX, parseSent, type Sent } from './protocol';
import { pin, send } from './send';
import { makeResolver } from './shortcode';
import { SETTLE_MS, track, type Changes, type Tracker } from './track';
import type { BadgeItem, Site, Target, Turn, View } from './types';

export interface Session { pin(t: Turn): Target | null; react(t: Target, reactionId: string): Promise<void>; stop(): void }

const ATTEMPT_MS = 10_000;
// shortcut: file chips are guessed from class and test id, name each site's chip if one slips through.
const WORTH_SEEING = 'img,video,audio,picture,canvas,iframe,a[download],[class~="file"],[class*="attachment" i],[data-testid*="file" i],[data-testid*="attachment" i]';

// `after` is the user turn an assistant reply answers: it tells a regenerated reply from an unloaded one.
type Stored = Rec & { after?: string };
type Own = { key: string; turn: Turn };

export function startSession(d: { site: Site; ledger: Ledger; view: View; glyphOf(id: string): string; codes: Record<string, string>; missingMs?: number }): Session {
  const { site, ledger, view } = d;
  const glyphs = createGlyphs(() => makeResolver(d.codes, cleanCustom(ledger.value(CUSTOM_KEY))));
  let tracker: Tracker | undefined;
  let gen = 0; // navigation
  let stopped = false;
  let toldStorage = false;
  let recovered: string | null = null;
  let chain: Promise<unknown> = Promise.resolve();
  let missing: ReturnType<typeof setTimeout> | undefined;
  const attempts = new Set<ReturnType<typeof setTimeout>>();
  const sending = new Set<string>(); // tokens this session clicked and has not seen yet

  let texts = new WeakMap<Element, string>();
  let known = new WeakSet<Element>();
  let entries = new WeakMap<Element, boolean>();
  let unread = new Set<Element>(); // changed and not read yet
  const badged = new Map<Element, { sig: string; turn: Turn }>();
  const rows = new Map<Element, { key: string; shown: boolean; turn: Element }>(); // rows we hid, or would but for the person
  const lines = new Map<Element, HTMLElement[]>(); // reaction lines we hid, per reply
  const revealed = new Set<string>(); // the person's choice to see hidden things

  const fail = () => {
    if (toldStorage || stopped) return;
    toldStorage = true;
    view.tell({ kind: 'storage' });
  };
  const change = (conv: string, id: string, fn: (r: Stored[]) => Stored[]) => ledger.change(conv, id, fn).then(() => render(), fail);

  // A Send that did nothing leaves our text behind. clear() touches it only while it is exactly ours.
  const giveUp = (text: string) => {
    const c = site.composer();
    const had = document.activeElement as HTMLElement | null;
    if (c.ok && c.composer.clear(text)) had?.focus(); // the person may be typing somewhere else by now
  };

  const textOf = (t: Turn) => {
    let s = texts.get(t.el);
    if (s === undefined) texts.set(t.el, (s = site.text(t)));
    return s;
  };
  const sentOf = (t: Turn): Sent | null => {
    const s = textOf(t);
    return s.startsWith(MARKER_PREFIX) ? parseSent(s, d.glyphOf) : null;
  };
  const busy = () => {
    const c = site.composer();
    const b = c.ok ? c.composer.block('') : null;
    return b === 'busy' || b === 'composing';
  };

  // ---- reaction messages of the person ----

  function ownMessages(turns: Turn[]) {
    const conv = site.conversationId();
    const found = new Map<string, { target: string; rec: Rec; turns: Turn[] }>();
    const records = conv ? Object.entries(ledger.conversation(conv)) : [];
    for (const t of records.length ? turns : []) {
      if (t.role !== 'user') continue;
      const sent = sentOf(t);
      if (!sent) continue;
      for (const [target, recs] of records) {
        const rec = recs.find((r) => r.from !== 'assistant' && r.reactionId === sent.reactionId
          && (sent.token ? r.token === sent.token : target === sent.targetId));
        if (!rec) continue;
        const key = `${target}:${rec.token ?? rec.reactionId}`;
        const hit = found.get(key) ?? { target, rec, turns: [] };
        hit.turns.push(t);
        found.set(key, hit);
        break;
      }
    }

    const matched = new Map<Element, Own>();
    for (const [key, { target, rec, turns: copies }] of found) {
      const turn = copies.find((t) => t.id && t.id === rec.turnId) ?? (copies.length === 1 ? copies[0]! : null);
      if (!turn) continue;
      if (!turn.row.matches(WORTH_SEEING) && !turn.row.querySelector(WORTH_SEEING)) matched.set(turn.row, { key, turn });
      const id = turn.id;
      if (rec.status !== 'observed' || (id && rec.turnId !== id)) {
        void change(conv!, target, (rs) => rs.map((r) => (r.from !== 'assistant' && r.reactionId === rec.reactionId && r.token === rec.token
          ? { ...r, status: 'observed' as const, ...(id ? { turnId: id } : {}) }
          : r)));
      }
      if (rec.token && sending.delete(rec.token)) view.tell({ kind: 'sent' }, turn);
    }

    for (const row of rows.keys()) {
      if (matched.has(row)) continue;
      rows.delete(row);
      show(row);
      view.reveal(row, null);
    }
    for (const [row, { key, turn }] of matched) {
      const shown = revealed.has(key);
      const was = rows.get(row);
      if (shown) show(row);
      else {
        hide(row);
        glyphs.clear(turn.el);
      }
      rows.set(row, { key, shown, turn: turn.el });
      if (was?.key !== key || was.shown !== shown || unread.has(turn.el)) view.reveal(row, { shown, toggle: () => toggle(key) });
    }
  }

  function toggle(key: string) {
    if (!revealed.delete(key)) revealed.add(key);
    ownMessages(site.turns());
    for (const r of rows.values()) if (r.key === key && r.shown) glyphs.draw(r.turn);
  }

  // ---- assistant reaction lines ----

  function paintLines(el: Element, key: string) {
    const shown = revealed.has(key);
    lines.get(el)!.forEach(shown ? show : hide);
    view.reveal(el, {
      shown,
      toggle() {
        if (!revealed.delete(key)) revealed.add(key);
        if (lines.has(el)) paintLines(el, key);
      },
    });
  }

  function setLines(el: Element, blocks: HTMLElement[], key: string) {
    const old = lines.get(el);
    old?.filter((b) => !blocks.includes(b)).forEach(show);
    if (blocks.length) {
      lines.set(el, blocks);
      paintLines(el, key);
    } else if (old) {
      lines.delete(el);
      view.reveal(el, null);
    }
  }

  // The stored set of one reply is replaced by what it says now.
  async function readReply(conv: string, turns: Turn[], t: Turn, mine: number) {
    const id = t.id!;
    const prose = site.prose(t);
    if (!prose) return; // not rendered yet: proves nothing
    const at = turns.findIndex((x) => x.el === t.el);
    const before = turns.slice(0, at).filter((x) => x.role === 'user');
    const after = before.at(-1)?.id ?? undefined;
    // A target without an id stays in the list, so "last" never slides to an older message.
    const humans = before.filter((x) => !sentOf(x)).map((x) => ({ id: x.id ?? '', text: textOf(x) }));

    const parsed = parseReactions(prose);
    const want = new Map<string, Set<string>>();
    let note = parsed.ok ? null : parsed.reason;
    let open = false; // a target we cannot prove: keep what is stored and leave the line
    for (const ev of parsed.ok ? parsed.events : []) {
      const target = resolveTarget(ev.to, humans);
      if ('reason' in target || !target.id) {
        open = true;
        // Older messages may always be unloaded, so "no match" says nothing about the reply.
        if ('reason' in target && target.reason === 'quote matches several messages') note = target.reason;
        continue;
      }
      const set = want.get(target.id) ?? new Set();
      ev.emoji.forEach((e) => set.add(e));
      want.set(target.id, set);
    }
    view.note(t, note);
    if (open) return setLines(t.el, [], `a:${id}`);

    const live = new Set(turns.filter((x) => x.role === 'assistant').map((x) => x.id));
    const stale = (r: Stored) => r.from === 'assistant' && (r.assistantId === id || (!!after && r.after === after && !live.has(r.assistantId!)));
    const all = ledger.conversation(conv);
    const targets = new Set([...want.keys(), ...Object.keys(all).filter((k) => all[k]!.some(stale))]);
    for (const target of targets) {
      const emoji = [...(want.get(target) ?? [])];
      const have = (all[target] ?? []).filter(stale) as Stored[];
      if (have.length === emoji.length && have.every((r) => r.assistantId === id && emoji.includes(r.reactionId))) continue;
      await ledger.change(conv, target, (rs: Stored[]) => [
        ...rs.filter((r) => !stale(r)),
        ...emoji.map((e) => rs.find((r) => r.assistantId === id && r.reactionId === e)
          ?? { reactionId: e, ts: Date.now(), status: 'observed' as const, from: 'assistant' as const, assistantId: id, after }),
      ]);
      if (mine !== gen) return;
    }
    // Changed again while storing: the next settled pass decides.
    if (!t.el.isConnected || unread.has(t.el)) return;
    setLines(t.el, parsed.ok ? reactionBlocks(t.el) : [], `a:${id}`);
    render();
  }

  function assistantLines(turns: Turn[], work: Turn[]) {
    const conv = site.conversationId();
    const mine = gen;
    if (!conv) return;
    for (const t of work) {
      if (t.role !== 'assistant' || !t.id) continue;
      chain = chain.then(() => (mine === gen ? readReply(conv, turns, t, mine) : undefined)).catch(fail);
    }
  }

  // ---- badges and entries ----

  function item(conv: string, target: string, r: Rec): BadgeItem {
    const same = (x: Rec) => x.reactionId === r.reactionId && x.from === r.from && x.assistantId === r.assistantId;
    const state = r.status === 'observed' ? 'sent' : r.status === 'unknown' ? 'unknown' : 'sending';
    return {
      key: `${r.reactionId}:${r.from === 'assistant' ? r.assistantId : 'you'}`,
      reactionId: r.reactionId,
      from: r.from ?? 'you',
      state,
      remove: () => void change(conv, target, (rs) => rs.map((x) => (same(x) ? { ...x, removed: true as const } : x))),
      ...(state === 'unknown' ? { resolve: () => void change(conv, target, (rs) => rs.filter((x) => !same(x))) } : {}),
    };
  }

  function badges(turns: Turn[]) {
    const conv = site.conversationId();
    const all = conv ? ledger.conversation(conv) : {};
    const present = new Set<Element>();
    for (const t of turns) {
      present.add(t.el);
      const items = t.id ? (all[t.id] ?? []).filter((r) => !r.removed).map((r) => item(conv!, t.id!, r)) : [];
      const had = badged.get(t.el);
      if (!items.length && !had) continue;
      const sig = items.map((i) => `${i.key}:${i.state}`).join();
      if (had?.sig === sig && !unread.has(t.el)) continue;
      view.badges(t, items);
      if (items.length) badged.set(t.el, { sig, turn: t });
      else badged.delete(t.el);
    }
    for (const [el, { turn }] of badged) {
      if (present.has(el)) continue;
      view.badges(turn, []);
      badged.delete(el);
    }
  }

  function offer(turns: Turn[]) {
    const conv = site.conversationId();
    for (const t of turns) {
      if (t.role !== 'assistant') continue;
      const enabled = t.id !== null && conv !== null;
      if (entries.get(t.el) === enabled && !unread.has(t.el)) continue;
      entries.set(t.el, enabled);
      view.entry(t, { enabled });
    }
  }

  // ---- passes ----

  function render(turns = site.turns()) {
    if (stopped || !tracker) return;
    ownMessages(turns);
    badges(turns);
  }

  function hot(dirty: Set<Element>) {
    const c = site.composer();
    let outside = false;
    for (const el of dirty) {
      if (c.ok && c.composer.root.contains(el)) continue;
      outside = true;
      const t = site.turnOf(el);
      if (!t) continue;
      texts.delete(t.el);
      unread.add(t.el);
      glyphs.clear(t.el);
      // A line that now says something else must not stay hidden.
      const hid = lines.get(t.el);
      if (hid) {
        const still = reactionBlocks(t.el);
        hid.filter((b) => !still.includes(b)).forEach(show);
      }
    }
    if (outside) ownMessages(site.turns()); // before paint
  }

  function flush({ all, settled }: Changes) {
    const box = site.composer();
    view.composer(box.ok ? box.composer.el : null);
    const conv = site.conversationId();
    if (conv && conv !== recovered) {
      recovered = conv;
      void ledger.recover(conv).then(() => render(), fail);
    }
    const turns = site.turns();
    for (const t of turns) {
      if (all || !known.has(t.el)) unread.add(t.el);
      known.add(t.el);
    }
    render(turns);
    offer(turns);
    if (!settled || busy()) return;
    const work = turns.filter((t) => unread.has(t.el));
    unread = new Set();
    const hiddenNow = new Set([...rows.values()].filter((r) => !r.shown).map((r) => r.turn));
    for (const t of work) if (!hiddenNow.has(t.el)) glyphs.draw(t.el);
    assistantLines(turns, work);
  }

  function watchMissing() {
    clearTimeout(missing);
    missing = setTimeout(() => {
      if (site.conversationId() && !site.turns().length) view.tell({ kind: 'no-messages' });
    }, d.missingMs ?? 6000);
  }

  function moved() {
    gen++;
    view.close();
    for (const { turn } of badged.values()) view.badges(turn, []);
    badged.clear();
    glyphs.stop();
    revealed.clear();
    sending.clear();
    recovered = null;
    texts = new WeakMap();
    known = new WeakSet();
    entries = new WeakMap();
    unread = new Set();
    watchMissing();
  }

  const unsubscribe = ledger.onChange(() => render());
  const begin = () => {
    if (stopped) return;
    tracker = track({
      root: () => site.transcript(),
      path: () => location.pathname + location.search,
      ignore: isOurs,
      box: () => {
        const c = site.composer();
        return c.ok ? c.composer.root : null;
      },
      hot,
      flush,
      moved,
    });
    watchMissing();
  };
  void ledger.ready.catch(fail).then(begin);

  return {
    pin: (t) => pin(site, t),
    async react(target, reactionId) {
      const mine = gen;
      let out;
      try {
        out = await send({ site, ledger, quiet: () => !!tracker?.quietFor(SETTLE_MS), glyphOf: d.glyphOf }, target, reactionId);
      } catch {
        return fail();
      }
      if (stopped) return;
      if (out.kind === 'attempted') {
        const { token, text } = out;
        if (mine === gen) sending.add(token);
        const timer = setTimeout(() => {
          attempts.delete(timer);
          let unseen = false;
          void change(target.conv, target.turnId, (rs) =>
            rs.map((r) => (r.token === token && r.status === 'attempted' ? (unseen = true, { ...r, status: 'unknown' as const }) : r)))
            .then(() => { if (unseen && !stopped) giveUp(text); });
        }, ATTEMPT_MS);
        attempts.add(timer);
      }
      // The outcome of a click is said even after a navigation; the old turn is not.
      if (out.kind !== 'attempted') view.tell(out, mine === gen ? (site.turnOf(target.el) ?? undefined) : undefined);
      render();
    },
    stop() {
      stopped = true;
      gen++;
      tracker?.stop();
      unsubscribe();
      clearTimeout(missing);
      attempts.forEach(clearTimeout);
      glyphs.stop();
      for (const row of rows.keys()) show(row);
      for (const blocks of lines.values()) blocks.forEach(show);
      view.stop();
    },
  };
}
