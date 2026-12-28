import type { Composer, ComposerResult } from '../core/types';

export interface ComposerSelectors {
  editor: string; composerRoot: string; send: string; stop: string;
  pending: string;  // anything waiting inside the box: file, picture, quote, tool, upload
  notIn: string;    // message elements: an editor inside one is an edit box, not the composer
}

const ATOMS = 'img,picture,video,canvas,iframe,ul,ol,table,hr,[contenteditable="false"]';
const BUSY_IN_BOX = '[aria-busy="true"],progress,[role="progressbar"]';
const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF]/g;
const bare = (s: string) => s.replace(ZERO_WIDTH, '').replace(/\s/g, '');

let composing: Node | null = null;

export function watchComposition(): () => void {
  const start = (e: Event) => { composing = e.target as Node; };
  const end = () => { composing = null; };
  document.addEventListener('compositionstart', start, true);
  document.addEventListener('compositionend', end, true);
  return () => {
    document.removeEventListener('compositionstart', start, true);
    document.removeEventListener('compositionend', end, true);
    composing = null;
  };
}

const textOf = (el: HTMLElement) => (el instanceof HTMLTextAreaElement ? el.value : el.textContent ?? '').replace(ZERO_WIDTH, '');
const hasAtom = (el: HTMLElement) => !!el.querySelector(ATOMS);
// Two paragraphs or line breaks are newlines the person typed, though textContent shows nothing.
const isDraft = (el: HTMLElement) =>
  textOf(el) !== '' || hasAtom(el) || el.querySelectorAll('p').length > 1 || el.querySelectorAll('br').length > 1;

function rootOf(el: HTMLElement, s: ComposerSelectors): Element {
  const near = el.closest(s.composerRoot);
  if (near) return near;
  let root: Element = el;
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    if (p.querySelectorAll(s.editor).length !== 1 || p.querySelector(s.notIn)) break;
    root = p;
  }
  return root;
}

// execCommand on a textarea acts on whatever has focus, so fall back instead when the focus did not land.
const exec = (el: HTMLElement, cmd: string, value?: string) => {
  if (el instanceof HTMLTextAreaElement && document.activeElement !== el) return;
  if (value === undefined) document.execCommand?.(cmd);
  else document.execCommand?.(cmd, false, value);
};
const changed = (el: HTMLElement) => el.dispatchEvent(new Event('input', { bubbles: true }));

// Sends `text` as a paste; false means the editor cancelled it, so it took the text.
// Firefox drops clipboardData made in a content script and builds its own from data and dataType instead.
export function paste(el: HTMLElement, text: string): boolean {
  const dt = new DataTransfer();
  dt.setData('text/plain', text);
  return el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, data: text, dataType: 'text/plain', bubbles: true, cancelable: true } as ClipboardEventInit));
}

function write(el: HTMLElement, text: string) {
  el.focus();
  if (el instanceof HTMLTextAreaElement) {
    const before = el.value;
    el.setSelectionRange(before.length, before.length);
    exec(el, 'insertText', text);
    if (el.value === before) {
      el.setRangeText(text, before.length, before.length, 'end');
      changed(el);
    }
    return;
  }
  getSelection()?.collapse(el.querySelector('p') ?? el, 0);
  if (typeof DataTransfer === 'function' && typeof ClipboardEvent === 'function') {
    // Cancelled means the editor took the paste, though it may render a tick later: inserting again would double it.
    if (!paste(el, text)) return;
  }
  exec(el, 'insertText', text);
}

export function findComposer(s: ComposerSelectors): ComposerResult {
  const found = [...document.querySelectorAll<HTMLElement>(s.editor)].filter(
    (e) => !e.closest(s.notIn) && (e.checkVisibility?.({ visibilityProperty: true }) ?? true),
  );
  const [el, second] = found;
  if (!el) return { ok: false, block: 'missing' };
  if (second) return { ok: false, block: 'ambiguous' };
  const root = rootOf(el, s);
  const inRoot = (sel: string) => root.matches(sel) || !!root.querySelector(sel);
  const enabled = (b: HTMLButtonElement) => !b.disabled && b.getAttribute('aria-disabled') !== 'true';

  const composer: Composer = {
    el,
    root,
    block(own) {
      if (!el.isConnected || !root.contains(el)) return 'detached';
      if (composing && el.contains(composing)) return 'composing';
      if (document.querySelector(s.stop)) return 'busy';
      const ours = !!own && composer.holds(own);
      if (!ours && isDraft(el)) return 'draft';
      const files = [...root.querySelectorAll<HTMLInputElement>('input[type="file"]')].some((i) => i.files?.length);
      if (files || inRoot(s.pending) || inRoot(BUSY_IN_BOX)) return 'pending';
      // An enabled send control over an empty box means something we cannot see is waiting.
      return !ours && composer.control().enabled ? 'pending' : null;
    },
    holds: (text) => !hasAtom(el) && bare(textOf(el)) === bare(text),
    write: (text) => write(el, text),
    clear(text) {
      if (!el.isConnected || !composer.holds(text)) return false;
      el.focus();
      if (el instanceof HTMLTextAreaElement) el.select();
      else {
        const range = document.createRange();
        range.selectNodeContents(el);
        getSelection()?.removeAllRanges();
        getSelection()?.addRange(range);
      }
      exec(el, 'delete');
      if (el instanceof HTMLTextAreaElement && el.value) {
        el.value = '';
        changed(el);
      }
      return textOf(el) === '';
    },
    control() {
      const all = [...root.querySelectorAll<HTMLButtonElement>(s.send)];
      return { count: all.length, el: all.length === 1 ? all[0]! : null, enabled: all.some(enabled) };
    },
  };
  return { ok: true, composer };
}
