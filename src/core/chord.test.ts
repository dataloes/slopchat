import { describe, expect, it } from 'vitest';
import { isInsertChord } from './chord';

const k = (o: Partial<Parameters<typeof isInsertChord>[0]>) => ({ key: ';', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...o });

describe('insert chord', () => {
  it('Ctrl+; off Mac, Cmd+; on Mac', () => {
    expect(isInsertChord(k({ ctrlKey: true }), false)).toBe(true);
    expect(isInsertChord(k({ metaKey: true }), true)).toBe(true);
  });
  it('the other modifier does not match', () => {
    expect(isInsertChord(k({ metaKey: true }), false)).toBe(false);
    expect(isInsertChord(k({ ctrlKey: true }), true)).toBe(false);
  });
  it('Shift is fine when the layout still types ; (Danish, Nordic, German)', () => {
    expect(isInsertChord(k({ ctrlKey: true, shiftKey: true }), false)).toBe(true);
    expect(isInsertChord(k({ key: ':', ctrlKey: true, shiftKey: true }), false)).toBe(false);
  });
  it('ignores extra modifiers, plain keys, other keys and IME', () => {
    expect(isInsertChord(k({ ctrlKey: true, altKey: true }), false)).toBe(false);
    expect(isInsertChord(k({ ctrlKey: true, metaKey: true }), false)).toBe(false);
    expect(isInsertChord(k({}), false)).toBe(false);
    expect(isInsertChord(k({ key: 'a', ctrlKey: true }), false)).toBe(false);
    expect(isInsertChord(k({ key: ':', ctrlKey: true }), false)).toBe(false);
    expect(isInsertChord({ ...k({ ctrlKey: true }), isComposing: true }, false)).toBe(false);
  });
});
