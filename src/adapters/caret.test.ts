// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { holdCaret } from './caret';

afterEach(() => { document.body.innerHTML = ''; delete (document as any).execCommand; vi.unstubAllGlobals(); });

const editable = (html: string) => {
  const d = document.createElement('div');
  d.contentEditable = 'true';
  d.innerHTML = html;
  document.body.append(d);
  return d;
};
const caret = (node: Node, at: number) => getSelection()!.setBaseAndExtent(node, at, node, at);
const execInserts = () => {
  (document as any).execCommand = (_c: string, _u: boolean, text: string) => { getSelection()!.getRangeAt(0).insertNode(document.createTextNode(text)); return true; };
};

describe('holdCaret', () => {
  it('textarea: inserts at the caret, keeps the rest, caret lands after it, fires input', () => {
    const t = document.createElement('textarea');
    t.value = 'hello world';
    document.body.append(t);
    t.setSelectionRange(5, 5);
    let inputs = 0;
    t.addEventListener('input', () => inputs++);
    const h = holdCaret(t);
    expect(h.insert(':smile:')).toBe(true);
    expect(t.value).toBe('hello :smile: world');
    expect(t.selectionStart).toBe(13);
    expect(t.selectionEnd).toBe(13);
    expect(inputs).toBe(1);
  });
  it('textarea: a selection is kept, text goes after it', () => {
    const t = document.createElement('textarea');
    t.value = 'abcdef';
    document.body.append(t);
    t.setSelectionRange(1, 3);
    expect(holdCaret(t).insert('X')).toBe(true);
    expect(t.value).toBe('abcXdef');
  });
  it('contenteditable: inserts at the caret via insertText, existing text kept', () => {
    const d = document.createElement('div');
    d.contentEditable = 'true';
    d.textContent = 'hello world';
    document.body.append(d);
    const r = document.createRange();
    r.setStart(d.firstChild!, 5);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(r);
    const h = holdCaret(d);
    getSelection()!.removeAllRanges(); // focus left the editor
    (document as any).execCommand = (_c: string, _u: boolean, text: string) => {
      const sel = getSelection()!;
      const rg = sel.getRangeAt(0);
      rg.insertNode(document.createTextNode(text));
      return true;
    };
    expect(h.insert(':tada:')).toBe(true);
    expect(d.textContent).toBe('hello :tada: world');
  });
  it('adds a space only where a letter or digit would touch a :name:', () => {
    const put = (value: string, at: number, text: string) => {
      const t = document.createElement('textarea');
      t.value = value;
      document.body.append(t);
      t.setSelectionRange(at, at);
      holdCaret(t).insert(text);
      return t.value;
    };
    expect(put('hello world', 5, ':rocket:')).toBe('hello :rocket: world');
    expect(put('hello world', 6, ':rocket:')).toBe('hello :rocket: world');
    expect(put('', 0, ':rocket:')).toBe(':rocket:');
    expect(put('æ2', 1, ':+1:')).toBe('æ :+1: 2');
    expect(put('hello world', 5, '🚀')).toBe('hello🚀 world');
  });
  it('contenteditable: a new paragraph gets no leading space', () => {
    const d = editable('<p>hello</p><p>x</p>');
    caret(d.lastChild!.firstChild!, 0);
    execInserts();
    expect(holdCaret(d).insert(':tada:')).toBe(true);
    expect(d.lastChild!.textContent).toBe(':tada: x');
  });
  it('a paste the editor cancels and draws later lands once, with no second insert', async () => {
    vi.stubGlobal('DataTransfer', class { d = ''; setData(_t: string, v: string) { this.d = v; } getData() { return this.d; } });
    vi.stubGlobal('ClipboardEvent', class extends Event { clipboardData: DataTransfer; constructor(t: string, o: any) { super(t, o); this.clipboardData = o.clipboardData; } });
    const d = editable('hi ');
    caret(d.firstChild!, 3);
    d.addEventListener('paste', (e) => {
      e.preventDefault();
      const text = (e as ClipboardEvent).clipboardData!.getData('text/plain');
      setTimeout(() => d.append(text));
    });
    let execs = 0;
    (document as any).execCommand = () => { execs++; return true; };
    expect(holdCaret(d).insert(':tada:')).toBe(true);
    await new Promise((r) => setTimeout(r));
    expect(d.textContent).toBe('hi :tada:');
    expect(execs).toBe(0);
  });
  it('the paste also carries its text the way Firefox reads it', () => {
    vi.stubGlobal('DataTransfer', class { setData() {} });
    vi.stubGlobal('ClipboardEvent', class extends Event { constructor(t: string, public init: any) { super(t, init); } });
    const d = editable('hi ');
    caret(d.firstChild!, 3);
    let init: any;
    d.addEventListener('paste', (e: any) => { e.preventDefault(); init = e.init; });
    holdCaret(d).insert(':tada:');
    expect([init.data, init.dataType]).toEqual([':tada:', 'text/plain']);
  });
  it('writes nothing when the caret node or the editor is gone', () => {
    let execs = 0;
    (document as any).execCommand = () => { execs++; return true; };
    const d = editable('<p>keep</p><p>drop</p>');
    caret(d.lastChild!.firstChild!, 1);
    const h = holdCaret(d);
    d.lastChild!.remove();
    expect(h.insert(':tada:')).toBe(false);
    const gone = editable('text');
    caret(gone.firstChild!, 1);
    const h2 = holdCaret(gone);
    gone.remove();
    expect(h2.insert(':tada:')).toBe(false);
    const t = document.createElement('textarea');
    document.body.append(t);
    const h3 = holdCaret(t);
    t.remove();
    expect(h3.insert(':tada:')).toBe(false);
    expect([execs, d.textContent, gone.textContent, t.value]).toEqual([0, 'keep', 'text', '']);
  });
  it('a range with only one end in the editor is refused', () => {
    execInserts();
    const d = editable('inside');
    const out = document.createElement('p');
    out.textContent = 'outside';
    document.body.append(out);
    getSelection()!.removeAllRanges();
    getSelection()!.setBaseAndExtent(d.firstChild!, 2, out.firstChild!, 3);
    expect(holdCaret(d).insert('X')).toBe(false);
    expect(document.body.textContent).toBe('insideoutside');
  });
  it('contenteditable: no known caret or no way to insert changes nothing', () => {
    const d = document.createElement('div');
    d.contentEditable = 'true';
    d.textContent = 'keep me';
    document.body.append(d);
    getSelection()!.removeAllRanges();
    expect(holdCaret(d).insert('X')).toBe(false); // caret unknown
    const r = document.createRange();
    r.setStart(d.firstChild!, 2);
    getSelection()!.addRange(r);
    expect(holdCaret(d).insert('X')).toBe(false); // no execCommand in jsdom, no paste support
    expect(d.textContent).toBe('keep me');
  });
});
