// The one picker. It holds on to the message and the pick it was opened with until it closes.
import { loadCustom, nameOfId, customId, type Custom } from '../core/custom';
import { GROUPS, loadEmoji, search, type Row } from '../core/emoji';
import { loadPrefs, recordRecent, toggleFav, type Prefs } from '../core/prefs';
import type { Area } from '../core/ledger';
import { el, icon, opening, rove, sheet } from './entry';
import { floating, follow } from './host';

const SIX = [
  ['thumbsup', '👍', 'thumbs up'], ['thumbsdown', '👎', 'thumbs down'], ['heart', '❤️', 'red heart'],
  ['laugh', '😂', 'face with tears of joy'], ['tada', '🎉', 'party popper'], ['thinking', '🤔', 'thinking face'],
] as const;
export const QUICK: { id: string; emoji: string }[] = SIX.map(([id, emoji]) => ({ id, emoji }));
export const glyphOf = (reactionId: string): string =>
  QUICK.find((q) => q.id === reactionId)?.emoji ?? (nameOfId(reactionId) !== null ? `:${nameOfId(reactionId)}:` : reactionId);
// A picked emoji reuses the quick id when it has one, so "already reacted" stays one rule.
const idOf = (emoji: string) => QUICK.find((q) => q.emoji === emoji)?.id ?? emoji;

export interface Picker {
  react(at: Element, from: HTMLElement | null, pick: (reactionId: string) => void): void;
  insert(at: Element, put: (text: string) => boolean, cancel: () => void): void;
  close(): void;
  readonly open: boolean;
  stop(): void;
}

const PICKER_CSS = `
:host{position:fixed;inset:0 auto auto 0;z-index:2147483647}
.surface{position:fixed;display:flex;flex-direction:column;border-radius:var(--sc-r-surface);color:var(--sc-ink);box-shadow:var(--sc-shadow);animation:in var(--sc-slow) var(--sc-spring)}
@keyframes in{from{opacity:0;transform:scale(.9)}}
.react{background:var(--sc-react);border:1px solid var(--sc-line)}
.insert{background:var(--sc-insert);border:1.5px dashed var(--sc-field-line);border-radius:var(--sc-r-card)}
.surface.full{width:min(322px,calc(100vw - 16px))}
.tail{position:absolute;left:var(--tail,24px);width:12px;height:12px;background:inherit;border:inherit;transform:rotate(45deg);border-right-color:transparent;border-bottom-color:transparent;top:-7px;clip-path:polygon(0 0,100% 0,0 100%)}
.above .tail{top:auto;bottom:-7px;transform:rotate(225deg)}
.notail .tail{display:none}
.quick{display:flex;padding:4px 4px 0}
.quick button,.cell{width:var(--sc-cell);height:var(--sc-cell);min-width:0;font-size:var(--sc-emoji);line-height:1;border-radius:50%;transition:background var(--sc-fast)}
.quick i,.cell i{font-style:normal;transition:transform var(--sc-slow) var(--sc-spring)}
.quick button:hover,.quick button:focus-visible{background:var(--sc-hover)}
.quick button:hover i,.quick button:focus-visible i{transform:var(--sc-lift)}
.quick button:active i{transform:scale(.9)}
.quick .more{color:var(--sc-soft);margin-left:auto}
.quick .more svg{transition:transform var(--sc-fast)}
.quick .more[aria-expanded=true] svg{transform:rotate(180deg)}
.head{display:flex;gap:8px;align-items:center;padding:10px 12px 0;color:var(--sc-ink)}
.head b{display:block;font-size:var(--sc-text)}
.head span{color:var(--sc-soft);font-size:var(--sc-text-s)}
.panel{display:flex;flex-direction:column;min-height:0;flex:1 1 auto;padding:6px 8px 0;overflow:hidden auto;scrollbar-width:none}
.quick,.head,.foot,input{flex:none}
input{all:unset;box-sizing:border-box;width:100%;min-height:max(32px,var(--sc-hit));padding:0 12px;border:1px solid var(--sc-field-line);border-radius:var(--sc-r-pill);background:var(--sc-insert);color:var(--sc-ink);font:max(var(--sc-text),13px) var(--sc-font);cursor:text}
.insert input{border-radius:var(--sc-r-cell)}
input::placeholder{color:var(--sc-soft);opacity:1}
input:focus-visible{outline:2px solid var(--sc-focus);outline-offset:1px}
.tabs{display:flex;flex:none;overflow-x:auto;scrollbar-width:none;margin:4px 0 0;padding:2px 0}
.tabs button{flex:1 0 auto;min-width:var(--sc-hit);font-size:15px;border-radius:var(--sc-r-cell);color:var(--sc-soft)}
.tabs button[aria-selected=true]{background:var(--sc-hover);color:var(--sc-ink)}
.tabs button:hover{background:var(--sc-blush)}
.tabs button:focus-visible{outline-offset:-2px;border-radius:var(--sc-r-cell)}
.grid{flex:1 1 172px;min-height:72px;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:var(--sc-field-line) transparent}
.grid h3{margin:6px 4px 2px;font:600 var(--sc-text-s) var(--sc-font);color:var(--sc-soft)}
.cells{display:grid;grid-template-columns:repeat(auto-fill,minmax(var(--sc-cell),1fr))}
.cell{position:relative;width:auto;border-radius:var(--sc-r-cell)}
.cell:hover,.cell:focus-visible{background:var(--sc-hover)}
.cell:focus-visible{outline-offset:-2px;border-radius:var(--sc-r-cell)}
.react .cell:hover i{transform:scale(1.14) rotate(-5deg)}
.cell img{width:var(--sc-emoji);height:var(--sc-emoji);object-fit:contain}
.cell .fav{position:absolute;right:1px;top:1px;width:13px;height:13px;color:var(--sc-berry);fill:var(--sc-berry)}
.empty{padding:14px 6px;color:var(--sc-soft)}
.foot{display:flex;align-items:center;gap:8px;min-height:26px;padding:2px 12px 8px;color:var(--sc-soft);font-size:var(--sc-text-s)}
.foot .line{flex:1;min-width:0}
.foot code{font-family:var(--sc-mono);color:var(--sc-ink);overflow-wrap:anywhere}
.full .foot{padding:4px 8px 8px 14px}
.foot button{gap:4px;padding:0 10px 0 8px;border-radius:var(--sc-r-pill);font-size:var(--sc-text-s);font-weight:600;color:var(--sc-soft)}
.foot button:hover{background:var(--sc-blush);color:var(--sc-ink)}
.foot button svg{width:16px;height:16px}
.foot button[aria-pressed=true]{background:var(--sc-berry);color:var(--sc-on-berry)}
.foot button[aria-pressed=true] svg{fill:currentColor}
.warn{margin:0 8px 8px;padding:8px 12px;border-radius:var(--sc-r-cell);background:var(--sc-blush);color:var(--sc-ink);font-size:var(--sc-text-s)}
@media(max-width:359px){.quick{padding-inline:0}}
`;
const MARK_CSS = `
:host{position:fixed;z-index:2147483646;pointer-events:none;border:2px solid var(--sc-berry);border-radius:var(--sc-r-card);animation:in var(--sc-fast)}
@keyframes in{from{opacity:0}}
`;

type Data = { rows: Row[]; labels: Map<string, string>; codes: Map<string, string>; custom: Custom; prefs: Prefs };
interface Open {
  at: Element;
  from: HTMLElement | null;
  surface: HTMLElement;
  top: number;        // where the message was, to notice it moving
  pick?: (reactionId: string) => void;
  put?: (text: string) => boolean; // set in insert mode
  cancel?: () => void;
  data?: Data;
  tab?: number;
  editing: boolean;
  unwatch(): void;
}

async function load(area: Area): Promise<Data> {
  const [rows, names, custom, prefs] = await Promise.all([
    loadEmoji(),
    import('../core/shortcodes.json').then((m) => m.default as Record<string, string>),
    loadCustom(area).catch((): Custom => ({})),
    loadPrefs(area).catch((): Prefs => ({ recents: [], favs: [] })),
  ]);
  const codes = new Map<string, string>();
  for (const [name, emoji] of Object.entries(names)) if (!codes.has(emoji)) codes.set(emoji, name);
  return { rows, labels: new Map(rows.map((r) => [r[0], r[1]])), codes, custom, prefs };
}

// Where the picker goes. Only the first 72 px of the reply are holy.
function place(o: Open) {
  const { surface, at, from } = o;
  const M = 8;
  const G = o.put ? 12 : 8;
  const vw = innerWidth;
  const vh = innerHeight;
  const a = at.getBoundingClientRect();
  const f = (from ?? at).getBoundingClientRect();
  surface.style.height = '';
  surface.classList.remove('above', 'notail');
  const h = surface.offsetHeight;
  const w = surface.offsetWidth;
  const x = Math.max(M, Math.min(o.put ? a.right - w : f.left - 6, vw - w - M));
  surface.style.left = `${x}px`;
  let top: number;
  let height = h;
  if (o.put) {
    height = Math.min(h, a.top - G - M);
    top = a.top - G - height;
    surface.classList.add('above');
  } else {
    const shown = a.bottom > 0 && a.top < vh ? { top: a.top, bottom: Math.min(a.bottom, a.top + 72) } : null;
    const ceiling = shown ? Math.max(M, shown.bottom + G) : M;
    if (vh - M - f.bottom - G >= h) top = f.bottom + G;
    else if (f.top - G - ceiling >= h) {
      top = f.top - G - h;
      surface.classList.add('above');
    } else {
      const under = vh - M - ceiling;
      const over = shown ? shown.top - G - M : 0;
      height = Math.min(h, Math.max(under, over));
      top = under >= over ? vh - M - height : shown!.top - G - height;
      surface.classList.add('notail');
    }
  }
  top = Math.max(M, Math.min(top, vh - M - height)); // never off the window
  surface.style.top = `${top}px`;
  if (height < h) surface.style.height = `${height}px`;
  const aim = from ? f.left + f.width / 2 : a.right - 24;
  surface.style.setProperty('--tail', `${Math.max(16, Math.min(aim - x - 6, w - 30))}px`);
}

function mark(at: Element) {
  const r = at.getBoundingClientRect();
  const m = floating('mark', sheet(MARK_CSS));
  follow(m, at);
  const x = Math.max(2, r.left - 10);
  const right = Math.min(innerWidth - 2, r.right + 10);
  Object.assign(m.style, { left: `${x}px`, top: `${r.top - 6}px`, width: `${right - x}px`, height: `${r.height + 9}px` });
}

export function createPicker(area: Area, trusted: (e: Event) => boolean = (e) => e.isTrusted): Picker {
  let now: Open | null = null;
  let host: HTMLElement | null = null;
  const root = () => host!.shadowRoot!;
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => now!.surface.querySelector<T>(s)!;
  const cells = () => [...now!.surface.querySelectorAll<HTMLButtonElement>('.cell')];
  const quickButton = () => now!.surface.querySelector<HTMLButtonElement>('.quick button')!;
  const focusQuick = () => quickButton().focus({ preventScroll: true });

  function close(escaped = false) {
    const o = now;
    if (!o) return;
    const held = root().activeElement; // focus in here has to go somewhere
    now = null;
    o.unwatch();
    o.surface.remove();
    document.body.querySelector(':scope > [data-slopchat-mark]')?.remove();
    o.from?.setAttribute('aria-expanded', 'false');
    if (o.put) {
      if (escaped) o.cancel!();
    } else if (held && o.from?.isConnected) o.from.focus({ preventScroll: true });
  }

  const nameOf = (id: string) => nameOfId(id) ?? now!.data!.labels.get(id) ?? id;
  // What goes into the draft: :name: for custom and shortcode emoji, else the emoji itself.
  const textOf = (id: string) => {
    const code = nameOfId(id) ?? now!.data!.codes.get(id);
    return code ? `:${code}:` : id;
  };
  const record = (id: string) => void recordRecent(area, id).catch(() => {}); // recents are a convenience only

  function choose(id: string, e: MouseEvent) {
    const o = now;
    if (!o || !trusted(e) || e.detail > 1) return; // detail > 1: the second half of a double click
    if (!o.at.isConnected) return close();
    if (o.put) {
      if (!o.put(textOf(id))) return void ($('.warn').hidden = false);
      record(id);
      return close();
    }
    record(id);
    close();
    o.pick!(idOf(id));
  }

  async function favourite(id: string) {
    const o = now!;
    const at = cells().indexOf(root().activeElement as HTMLButtonElement);
    try {
      await toggleFav(area, id);
      o.data!.prefs = await loadPrefs(area);
    } catch {
      return; // not saved: the stars stay as they were
    }
    if (now !== o) return;
    fill();
    if (at >= 0) focusCell(cells()[Math.min(at, cells().length - 1)]);
  }

  function focusCell(cell: HTMLButtonElement | undefined) {
    if (!cell) return;
    for (const c of cells()) c.tabIndex = c === cell ? 0 : -1;
    cell.focus();
  }

  function line(id?: string) {
    const o = now!;
    const l = $('.line');
    if (o.editing) l.textContent = 'Pick emoji to add or remove. No reaction is sent.';
    else if (!o.put) l.textContent = 'Sends a short message in this chat.';
    else l.replaceChildren(id ? 'Types ' : 'Goes in as text, like ', el('code', {}, id ? textOf(id) : ':tada:'));
  }

  function cell(id: string) {
    const o = now!;
    const fav = o.data!.prefs.favs.includes(id);
    const name = nameOf(id);
    const custom = nameOfId(id);
    const b = el('button', {
      type: 'button', class: 'cell', title: name,
      'aria-label': o.editing ? `${name}, favourite` : `${o.put ? 'Insert' : 'React with'} ${name}`,
    }, custom !== null ? el('img', { src: o.data!.custom[custom]!, alt: '' }) : el('i', {}, id));
    b.tabIndex = -1;
    if (o.editing) {
      b.setAttribute('aria-pressed', String(fav));
      if (fav) {
        const star = icon('star');
        star.classList.add('fav');
        b.append(star);
      }
    }
    b.onclick = (e) => {
      if (!o.editing) choose(id, e);
      else if (trusted(e) && e.detail <= 1) void favourite(id);
    };
    if (o.put) b.onfocus = b.onpointerenter = () => line(id);
    return b;
  }

  const section = (title: string, ids: string[]) =>
    ids.length ? [el('h3', {}, title), el('div', { class: 'cells', role: 'group', 'aria-label': title }, ...ids.map(cell))] : [];

  function fill() {
    const o = now!;
    if (!o.data) return;
    const { rows, custom, prefs } = o.data;
    const words = $<HTMLInputElement>('input').value.toLowerCase().split(/\s+/).filter(Boolean);
    const own = Object.keys(custom).map(customId);
    const known = (ids: string[]) => ids.filter((id) => nameOfId(id) === null || own.includes(id));
    const yours = [
      ...section('Recent', known(prefs.recents)), ...section('Favourites', known(prefs.favs)), ...section('Custom', own),
    ];
    o.tab ??= yours.length ? 0 : 1;
    let out: HTMLElement[];
    $('.tabs').hidden = !!words.length;
    if (words.length) {
      const mine = own.filter((id) => words.every((w) => nameOfId(id)!.includes(w)));
      const hits = search(rows, words.join(' ')).map((r) => r[0]);
      out = [...section('Custom', mine), ...section('Results', hits)];
      $('.say').textContent = `${mine.length + hits.length} found`;
      if (!out.length) out = [el('div', { class: 'empty' }, 'No emoji found. Try another word.')];
    } else if (o.tab === 0) {
      out = yours.length ? yours : [el('div', { class: 'empty' }, 'Your recent, favourite and custom emoji show up here.')];
    } else {
      const g = GROUPS[o.tab - 1]!;
      out = section(g.name, rows.filter((r) => r[3] === g.g).map((r) => r[0]));
    }
    $('.grid').replaceChildren(...out);
    const first = cells()[0];
    if (first) first.tabIndex = 0;
    now!.surface.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b, i) => {
      b.setAttribute('aria-selected', String(i === o.tab));
      b.tabIndex = i === o.tab ? 0 : -1;
    });
    line();
  }

  function panel() {
    const input = el('input', { type: 'search', placeholder: 'Search emoji', 'aria-label': 'Search emoji', autocomplete: 'off' });
    input.oninput = fill;
    const tabs = el('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Emoji groups' },
      el('button', { type: 'button', role: 'tab', title: 'Yours', 'aria-label': 'Yours: recent, favourites and custom' }, icon('star')),
      ...GROUPS.map((g) => el('button', { type: 'button', role: 'tab', title: g.name, 'aria-label': g.name }, g.icon)));
    const all = [...tabs.children] as HTMLButtonElement[];
    all.forEach((b, i) => {
      b.onclick = () => {
        now!.tab = i;
        fill();
        $('.grid').scrollTop = 0;
      };
    });
    tabs.onkeydown = (e) => {
      rove(e, all);
      const at = root().activeElement as HTMLButtonElement;
      if (e.defaultPrevented && all.includes(at)) at.click(); // arrows move and select
    };
    return el('div', { class: 'panel' }, input, tabs, el('div', { class: 'grid', role: 'tabpanel', 'aria-label': 'Emoji' }));
  }

  function expand() {
    const o = now!;
    $('.foot').before(panel());
    o.surface.classList.add('full');
    const edit = o.surface.querySelector<HTMLElement>('.edit')!;
    edit.hidden = false;
    place(o);
    if (!globalThis.matchMedia?.('(pointer: coarse)').matches) $('input').focus({ preventScroll: true });
    void load(area).then((data) => {
      if (now !== o || !o.surface.querySelector('.panel')) return;
      o.data = data;
      fill();
      place(o);
    });
  }

  function collapse() {
    const o = now!;
    o.editing = false;
    $('.panel').remove();
    o.surface.classList.remove('full');
    const edit = $('.edit');
    edit.hidden = true;
    edit.setAttribute('aria-pressed', 'false');
    line();
    place(o);
  }

  function keys(e: KeyboardEvent) {
    e.stopPropagation(); // the site's own shortcuts never see typing in here
    const all = cells();
    const active = root().activeElement as HTMLElement;
    const i = all.indexOf(active as HTMLButtonElement);
    const input = now!.surface.querySelector('input');
    if (active === input && e.key === 'ArrowDown') {
      e.preventDefault();
      return focusCell(all[0]);
    }
    if (i >= 0 && /^(Arrow.+|Home|End)$/.test(e.key)) {
      e.preventDefault();
      const here = all[i]!.getBoundingClientRect();
      const top = (c: Element) => c.getBoundingClientRect().top;
      const off = (c: Element) => Math.abs(c.getBoundingClientRect().left - here.left);
      // the cell on that row whose column is closest, whatever section it is in
      const inRow = (list: HTMLButtonElement[], y: number) =>
        list.filter((c) => Math.abs(top(c) - y) < 4).sort((a, b) => off(a) - off(b))[0];
      let to: HTMLButtonElement | undefined;
      if (e.key === 'ArrowRight') to = all[i + 1];
      else if (e.key === 'ArrowLeft') to = all[i - 1];
      else if (e.key === 'Home') to = all[0];
      else if (e.key === 'End') to = all.at(-1);
      else if (e.key === 'ArrowDown') {
        const below = all.slice(i + 1).filter((c) => top(c) > here.top + 4);
        to = below[0] && inRow(below, top(below[0]));
      } else {
        const above = all.slice(0, i).filter((c) => top(c) < here.top - 4);
        if (!above.length) return input!.focus();
        to = inRow(above, top(above.at(-1)!));
      }
      return focusCell(to);
    }
    if (e.key === 'Tab') { // stays inside; Escape leaves
      const stops = [...now!.surface.querySelectorAll<HTMLElement>('button,input')].filter((x) => x.tabIndex === 0 && !x.closest('[hidden]'));
      const [from, to] = e.shiftKey ? [stops[0], stops.at(-1)] : [stops.at(-1), stops[0]];
      if (active === from) {
        e.preventDefault();
        to!.focus();
      }
    }
  }

  function show(state: Pick<Open, 'at' | 'from' | 'pick' | 'put' | 'cancel'>) {
    close();
    host = floating('picker', sheet(PICKER_CSS));
    const insert = !!state.put;
    const surface = el('div', {
      class: `surface ${insert ? 'insert' : 'react'}`, role: 'dialog',
      'aria-label': insert ? 'Insert an emoji into your draft' : `React to “${opening(state.at)}”`,
    });
    const o: Open = (now = { ...state, surface, top: 0, editing: false, unwatch: () => {} });
    const edit = el('button', { type: 'button', class: 'edit', 'aria-pressed': 'false', title: 'Choose which emoji are favourites' }, icon('star'), 'Favourites');
    edit.hidden = true;
    edit.onclick = () => {
      o.editing = !o.editing;
      edit.setAttribute('aria-pressed', String(o.editing));
      fill();
      line();
    };
    const foot = el('div', { class: 'foot' }, el('span', { class: 'line' }), edit);
    const tail = el('div', { class: 'tail' });
    if (insert) {
      const warn = el('div', { class: 'warn', role: 'alert' }, 'Could not insert here. Your draft is unchanged.');
      warn.hidden = true;
      surface.append(tail, el('div', { class: 'head' }, icon('insert'),
        el('div', {}, el('b', {}, 'Add to your draft'), el('span', {}, 'Nothing is sent.'))), warn, foot);
    } else {
      const more = el('button', { type: 'button', class: 'more', title: 'More emoji', 'aria-label': 'More emoji', 'aria-expanded': 'false' }, icon('more'));
      more.tabIndex = -1;
      more.onclick = () => {
        const open = more.getAttribute('aria-expanded') === 'true';
        more.setAttribute('aria-expanded', String(!open));
        more.title = open ? 'More emoji' : 'Fewer emoji';
        more.setAttribute('aria-label', more.title);
        if (open) collapse();
        else expand();
      };
      const quick = el('div', { class: 'quick', role: 'toolbar', 'aria-label': 'Common emoji' }, ...SIX.map(([, emoji, name], i) => {
        const b = el('button', { type: 'button', title: name, 'aria-label': `React with ${name}` }, el('i', {}, emoji));
        b.tabIndex = i ? -1 : 0;
        b.onclick = (e) => choose(emoji, e); // the six react even while favourites are being edited
        return b;
      }), more);
      quick.onkeydown = (e) => {
        const input = surface.querySelector('input');
        if (e.key === 'ArrowDown' && input) {
          e.preventDefault();
          e.stopPropagation();
          return input.focus();
        }
        rove(e, [...quick.children] as HTMLElement[]);
      };
      surface.append(tail, quick, foot);
    }
    surface.append(el('div', { class: 'sr say', role: 'status' }));
    surface.addEventListener('keydown', keys);
    for (const type of ['keyup', 'keypress']) surface.addEventListener(type, (e) => e.stopPropagation());
    follow(host, o.at);
    root().append(surface);
    line();
    if (insert) expand();
    else {
      place(o);
      mark(o.at);
    }

    const gone = new MutationObserver(() => { if (!o.at.isConnected) close(); });
    gone.observe(document.documentElement, { childList: true, subtree: true });
    const size = globalThis.ResizeObserver && new ResizeObserver(() => {
      if (now !== o || !o.at.isConnected) return;
      place(o);
      if (!o.put) mark(o.at);
    });
    size?.observe(o.at);
    o.unwatch = () => {
      gone.disconnect();
      size?.disconnect();
    };
    o.top = o.at.getBoundingClientRect().top;
    o.from?.setAttribute('aria-expanded', 'true');
    if (o.from?.dataset.by === 'key') focusQuick();
  }

  const events = new AbortController();
  const on = (target: EventTarget, type: string, run: (e: Event) => void) =>
    target.addEventListener(type, run, { capture: true, signal: events.signal });
  const inside = (e: Event, n: Element | null) => !!n && e.composedPath().includes(n);

  on(document, 'keydown', (e) => {
    const k = e as KeyboardEvent;
    if (!now || k.key !== 'Escape' || k.isComposing) return;
    e.preventDefault();
    e.stopPropagation();
    close(true);
  });
  on(document, 'pointerdown', (e) => { if (now && !inside(e, host) && !inside(e, now.from)) close(); });
  on(document, 'scroll', (e) => {
    if (now && !inside(e, host) && Math.abs(now.at.getBoundingClientRect().top - now.top) > 8) close();
  });
  // Turning to another message's entry closes this one: the pick is never redirected.
  const other = (e: Event) => {
    if (!now || now.put || inside(e, now.from)) return;
    if (e.composedPath().some((n) => n instanceof Element && n.hasAttribute('data-slopchat-react'))) close();
  };
  on(document, 'focusin', other);
  on(document, 'pointerover', other);
  on(window, 'resize', () => {
    if (!now) return;
    place(now);
    if (!now.put) mark(now.at);
    now.top = now.at.getBoundingClientRect().top;
  });

  return {
    get open() { return !!now; },
    close: () => close(),
    react(at, from, pick) {
      if (now && !now.put && now.at === at) return close(); // a second press closes it
      show({ at, from, pick });
    },
    insert(at, put, cancel) { show({ at, from: null, put, cancel }); },
    stop() {
      close();
      events.abort();
      document.body.querySelector(':scope > [data-slopchat-picker]')?.remove();
    },
  };
}
