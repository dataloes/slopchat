// The session's face on the page: entry, badges, messages, picker, insert button and chord.
import { holdCaret } from '../adapters/caret';
import { isInsertChord } from '../core/chord';
import { nameOfId, type Custom } from '../core/custom';
import type { Area } from '../core/ledger';
import type { Session } from '../core/session';
import type { Turn, View } from '../core/types';
import { badges, note, reveal } from './badges';
import { entry, insertButton } from './entry';
import { followAll, onThemeChange } from './host';
import { stopMessages, tell } from './messages';
import { createPicker, glyphOf } from './picker';

export function createView(d: { area: Area; custom(): Custom; codes: Record<string, string>; session(): Session }): View {
  const picker = createPicker(d.area);
  let box: HTMLElement | null = null; // the message box
  const unwatch = onThemeChange(() => followAll(box));

  const face = (id: string) => {
    const name = nameOfId(id);
    return { text: glyphOf(id), img: name === null ? undefined : d.custom()[name] };
  };

  // Pinned before the picker opens: the choice cannot drift to another message.
  function open(t: Turn, from: HTMLElement) {
    const target = d.session().pin(t);
    if (target) picker.react(t.el, from, (id) => void d.session().react(target, id));
    else tell({ kind: 'refused', why: 'changing' }, t.el);
  }

  function insert() {
    if (!box) return;
    const held = holdCaret(box); // before the picker takes focus
    picker.insert(box.closest('form,fieldset') ?? box, held.insert, held.restore);
  }

  function chord(e: KeyboardEvent) {
    if (!isInsertChord(e)) return;
    e.preventDefault();
    e.stopPropagation();
    insert();
  }

  return {
    entry: (t, { enabled }) => entry(t, enabled, open),
    badges: (t, items) => badges(t, items, face),
    reveal,
    note,
    composer(el) {
      if (el !== box) {
        box?.removeEventListener('keydown', chord);
        el?.addEventListener('keydown', chord);
        box = el;
      }
      insertButton(el, insert); // every time: the box can move without changing size
    },
    tell: (what, at) => tell(what, at?.el),
    close: () => picker.close(),
    stop() {
      unwatch();
      picker.stop();
      this.composer(null);
      stopMessages();
      document.querySelectorAll('[data-slopchat-row],[data-slopchat-glyphs]').forEach((n) => n.remove());
    },
  };
}
