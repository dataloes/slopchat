// The one chord listened for (Ctrl+; or Cmd+; on Mac). Pure: no state, nothing read from any other key.
type K = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'> & { isComposing?: boolean };
export const isMac = () => /Mac/i.test(navigator.platform);
export const chordLabel = (mac = isMac()) => (mac ? 'Cmd' : 'Ctrl') + '+;';
// Shift is not checked: Nordic and German layouts need it to type ";".
export const isInsertChord = (e: K, mac = isMac()) =>
  e.key === ';' && !e.altKey && !e.isComposing && (mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey);
