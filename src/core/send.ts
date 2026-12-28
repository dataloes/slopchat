// Sends exactly one checked reaction, or nothing.
import type { Ledger, Rec } from './ledger';
import { compose, newToken } from './protocol';
import type { Cancel, Composer, Outcome, Refusal, Site, Target, Turn } from './types';

export interface SendDeps { site: Site; ledger: Ledger; quiet(): boolean; glyphOf(id: string): string; now?(): number; timeoutMs?: number }

export function pin(site: Site, t: Turn): Target | null {
  const conv = site.conversationId();
  return conv && t.id ? { conv, turnId: t.id, el: t.el, text: site.text(t) } : null;
}

// Is this still the message the person reacted to?
function changed(site: Site, t: Target): 'moved' | 'changing' | null {
  if (site.conversationId() !== t.conv || !t.el.isConnected) return 'moved';
  const turn = site.turnOf(t.el);
  if (turn?.id !== t.turnId) return 'moved';
  return site.text(turn) === t.text ? null : 'changing';
}

export async function send(d: SendDeps, t: Target, reactionId: string): Promise<Outcome> {
  const refused = (why: Refusal): Outcome => ({ kind: 'refused', why });
  const same = () => changed(d.site, t) ?? (d.quiet() ? null : 'busy');
  const first = same();  if (first) return refused(first);
  const locked = await d.ledger.exclusive(`send:${t.conv}`, () => underLock(d, t, reactionId, same));
  return locked.got ? locked.value : refused('elsewhere');
}

// Runs under the conversation's send lock.
async function underLock(d: SendDeps, t: Target, reactionId: string, same: () => Refusal | null): Promise<Outcome> {
  const token = newToken();
  let why: Refusal | null = null;
  await d.ledger.change(t.conv, t.turnId, (recs) => {
    const own = (r: Rec) => r.reactionId === reactionId && r.from !== 'assistant';
    const mine = recs.find((r) => own(r) && r.status !== 'queued');
    if (!mine) {
      why = null;
      // A queued record found under the lock never left.
      return [...recs.filter((r) => !own(r)), { reactionId, ts: d.now?.() ?? Date.now(), status: 'queued', token }];
    }
    why = mine.status !== 'observed' ? 'unresolved' : mine.removed ? 'restored' : 'duplicate';
    return why === 'restored' ? recs.map((r) => (r === mine ? (({ removed, ...rest }) => rest)(r) : r)) : recs;
  });
  if (why) return { kind: 'refused', why };

  const drop = () => d.ledger.change(t.conv, t.turnId, (recs) => recs.filter((r) => r.token !== token));
  const refuse = async (w: Refusal): Promise<Outcome> => {
    await drop();
    return { kind: 'refused', why: w };
  };

  // No await from these checks to the write.
  const stale = same();
  if (stale) return refuse(stale);
  const found = d.site.composer();
  if (!found.ok) return refuse(found.block);
  const { composer } = found;
  const blocked = composer.block();
  if (blocked) return refuse(blocked);
  const turns = d.site.turns();
  const turn = turns.find((x) => x.id === t.turnId)!;
  const latest = turns.filter((x) => x.role === 'assistant').at(-1)?.id === t.turnId;
  const text = compose(reactionId, d.glyphOf(reactionId), token, latest ? { kind: 'last' } : { kind: 'earlier', text: d.site.prose(turn) });
  composer.write(text);

  const watch = watcher(d, t, composer, text);
  // Empties the box if it still holds only our text; says whether our text is still somewhere in a box.
  const takeBack = () => {
    const now = d.site.composer();
    const boxes = now.ok ? [composer, now.composer] : [composer];
    boxes.forEach((c) => c.clear(text));
    return boxes.some(({ el }) => el.isConnected && (el instanceof HTMLTextAreaElement ? el.value : el.textContent ?? '').includes(token));
  };
  const cancel = async (w: Cancel): Promise<Outcome> => {
    watch.stop();
    const left = takeBack();
    await drop();
    return { kind: 'cancelled', why: w, left };
  };

  try {
    const verdict = await watch.until(d.timeoutMs ?? 5000);
    if (verdict !== 'ready') return await cancel(verdict);
    await d.ledger.change(t.conv, t.turnId, (recs) => recs.map((r) => (r.token === token ? { ...r, status: 'attempted' } : r)));
    // No await from this judgement to the click.
    const again = watch.judge();
    if (again !== 'ready') return await cancel(again ?? (composer.holds(text) ? 'control' : 'edited'));
    watch.stop();
  } catch (e) {
    watch.stop();
    takeBack();
    await drop().catch(() => {});
    throw e;
  }
  composer.control().el!.click();
  return { kind: 'attempted', token, text };
}

function watcher(d: SendDeps, t: Target, composer: Composer, text: string) {
  let button: HTMLButtonElement | null = null;
  let ime = false;
  let onChange = () => {};

  // null: keep waiting.
  const judge = (): Cancel | 'ready' | null => {
    if (changed(d.site, t)) return 'moved';
    const now = d.site.composer();
    if (!now.ok || now.composer.el !== composer.el || now.composer.root !== composer.root) return 'composer';
    const block = composer.block(text);
    if (ime || block === 'pending' || block === 'busy' || block === 'composing') return 'pending';
    if (!composer.holds(text)) return composer.holds('') ? null : 'edited';
    const c = composer.control();
    if (c.count > 1 || (button && c.el !== button)) return 'control';
    button ??= c.el;
    return c.el && c.enabled ? 'ready' : null;
  };

  const observer = new MutationObserver(() => onChange());
  const heard = (e: Event) => {
    if (e.type === 'compositionstart' && composer.el.contains(e.target as Node)) ime = true;
    onChange();
  };
  const events = ['input', 'compositionstart', 'compositionend'];
  observer.observe(document.body, { childList: true, characterData: true, attributes: true, subtree: true });
  events.forEach((n) => document.addEventListener(n, heard, true));
  let timer: ReturnType<typeof setTimeout> | undefined;

  return {
    judge,
    // The timer only gives up; it never sends.
    until: (ms: number) => new Promise<Cancel | 'ready'>((resolve, reject) => {
      const done = (v: Cancel | 'ready') => {
        onChange = () => {};
        clearTimeout(timer);
        resolve(v);
      };
      onChange = () => {
        try {
          const v = judge();
          if (v) done(v);
        } catch (e) {
          clearTimeout(timer);
          reject(e);
        }
      };
      timer = setTimeout(() => done('timeout'), ms);
      onChange();
    }),
    stop() {
      onChange = () => {};
      clearTimeout(timer);
      observer.disconnect();
      events.forEach((n) => document.removeEventListener(n, heard, true));
    },
  };
}
