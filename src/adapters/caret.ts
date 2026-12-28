// Insert text at the caret of a composer without replacing anything. Captures the caret when created,
// because the picker takes focus. Never submits; returns false when it cannot insert safely.
import { NAME } from '../core/shortcode';
import { paste } from './compose';

export interface Held { insert(text: string): boolean; restore(): void }

const CODE = new RegExp(`^:${NAME.source}:$`);
const WORD = /[\p{L}\p{N}]/u;

// A :name: touching a letter or digit is never drawn, so it gets a space on that side.
const spaced = (text: string, before: string, after: string) =>
  CODE.test(text) ? (WORD.test([...before].at(-1) ?? '') ? ' ' : '') + text + (WORD.test([...after][0] ?? '') ? ' ' : '') : text;

export function holdCaret(ed: HTMLElement): Held {
  const area = ed instanceof HTMLTextAreaElement ? ed : null;
  const sel = getSelection();
  const range = !area && sel && sel.rangeCount ? sel.getRangeAt(0) : null;
  const saved = range && ed.contains(range.startContainer) && ed.contains(range.endContainer) ? range.cloneRange() : null;
  saved?.collapse(false); // a selection is kept: insert after it, never over it
  const node = saved?.startContainer; // remembered: the live range moves to the parent when its node is removed
  const restore = () => {
    ed.focus();
    if (saved && sel) { sel.removeAllRanges(); sel.addRange(saved); }
  };
  return {
    restore,
    insert(text) {
      if (!ed.isConnected) return false;
      if (area) {
        const before = area.value;
        const at = area.selectionEnd;
        const out = spaced(text, before.slice(0, at), before.slice(at));
        area.focus();
        area.setSelectionRange(at, at);
        document.execCommand?.('insertText', false, out); // the editor's own input path (keeps React-style state in step)
        if (area.value === before) { area.setRangeText(out, at, at, 'end'); area.dispatchEvent(new Event('input', { bubbles: true })); }
        return area.value !== before;
      }
      if (!saved || !node || !ed.contains(node)) return false;
      // Neighbours are read within the caret's own block: the previous paragraph does not touch this one.
      const near = (node instanceof Element ? node : node.parentElement)?.closest('p,div,li,h1,h2,h3,h4,h5,h6,pre,blockquote');
      const block = near && ed.contains(near) ? near : ed;
      const head = document.createRange();
      head.selectNodeContents(block);
      head.setEnd(saved.startContainer, saved.startOffset);
      const tail = document.createRange();
      tail.selectNodeContents(block);
      tail.setStart(saved.startContainer, saved.startOffset);
      const out = spaced(text, head.toString(), tail.toString());
      const before = ed.textContent;
      restore();
      // ProseMirror ignores raw DOM edits: paste-like first, then insertText at the selection.
      if (typeof DataTransfer === 'function' && typeof ClipboardEvent === 'function') {
        // Cancelled means the editor took the paste, though it may render a tick later: inserting again would double it.
        if (!paste(ed, out)) return true;
        if (ed.textContent !== before) return true;
      }
      document.execCommand?.('insertText', false, out);
      return ed.textContent !== before;
    },
  };
}
