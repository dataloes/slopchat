// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findComposer, watchComposition, type ComposerSelectors } from './compose';

const S: ComposerSelectors = {
  editor: '[contenteditable="true"], textarea',
  composerRoot: 'form',
  send: '.send',
  stop: '.stop',
  pending: '.chip',
  notIn: '.msg',
};
const page = (inner = '<p><br></p>', extra = '') => {
  document.body.innerHTML = `<main><form><div contenteditable="true" id="ed">${inner}</div>${extra}<button class="send" disabled>Send</button></form></main>`;
};
const get = () => {
  const r = findComposer(S);
  if (!r.ok) throw new Error(r.block);
  return r.composer;
};
const ed = () => document.getElementById('ed')!;
const exec = (fn: (cmd: string, v?: string) => void) => {
  const ex = vi.fn((cmd: string, _ui?: boolean, v?: string) => { fn(cmd, v); return true; });
  (document as any).execCommand = ex;
  return ex;
};
const stubClipboard = () => {
  vi.stubGlobal('DataTransfer', class { t = ''; setData(_: string, v: string) { this.t = v; } getData() { return this.t; } });
  vi.stubGlobal('ClipboardEvent', class extends Event { clipboardData: any; constructor(n: string, o: any) { super(n, o); this.clipboardData = o.clipboardData; } });
};

beforeEach(() => page());
afterEach(() => { vi.unstubAllGlobals(); delete (document as any).execCommand; });

describe('finding the message box', () => {
  it('missing when there is no connected visible editor outside messages', () => {
    document.body.innerHTML = '<div class="msg"><textarea></textarea></div><textarea id="hidden"></textarea>';
    (document.getElementById('hidden') as any).checkVisibility = () => false;
    expect(findComposer(S)).toEqual({ ok: false, block: 'missing' });
  });
  it('ambiguous with two editors', () => {
    document.body.insertAdjacentHTML('beforeend', '<textarea></textarea>');
    expect(findComposer(S)).toEqual({ ok: false, block: 'ambiguous' });
  });
  it('ignores an edit box inside a message', () => {
    document.body.insertAdjacentHTML('afterbegin', '<div class="msg"><textarea></textarea></div>');
    expect(get().el).toBe(ed());
  });
  it('root is the composerRoot ancestor', () => {
    expect(get().root).toBe(document.querySelector('form'));
  });
  it('root falls back to the largest ancestor with only this editor and no message, below body', () => {
    document.body.innerHTML = '<div><div class="msg">hi</div><section id="box"><div><textarea></textarea></div><button class="send"></button></section></div>';
    expect(get().root.id).toBe('box');
    document.body.innerHTML = '<section id="box"><textarea></textarea></section>';
    expect(get().root.id).toBe('box');
  });
  it('control reads inside root only', () => {
    document.body.insertAdjacentHTML('beforeend', '<button class="send"></button>');
    const c = get();
    const b = document.querySelector<HTMLButtonElement>('form .send')!;
    expect(c.control()).toEqual({ count: 1, el: b, enabled: false });
    b.disabled = false;
    expect(c.control().enabled).toBe(true);
    b.setAttribute('aria-disabled', 'true');
    expect(c.control().enabled).toBe(false);
    b.after(b.cloneNode());
    expect(c.control()).toMatchObject({ count: 2, el: null });
  });
});

describe('block', () => {
  it('only an empty paragraph, br or placeholder is free', () => {
    page('<p data-placeholder="Ask anything"><br class="ProseMirror-trailingBreak"></p>');
    expect(get().block()).toBeNull();
    page('\u200B\uFEFF');
    expect(get().block()).toBeNull();
    document.body.innerHTML = '<form><textarea placeholder="Ask"></textarea></form>';
    expect(get().block()).toBeNull();
  });
  it('busy while a stop control exists anywhere', () => {
    const c = get();
    document.body.insertAdjacentHTML('beforeend', '<button class="stop"></button>');
    expect(c.block()).toBe('busy');
  });
  it('detached once the editor leaves the page', () => {
    const c = get();
    ed().remove();
    expect(c.block()).toBe('detached');
  });
  it('composing while an IME composition runs', () => {
    const stop = watchComposition();
    const c = get();
    ed().querySelector('p')!.dispatchEvent(new Event('compositionstart', { bubbles: true }));
    expect(c.block()).toBe('composing');
    ed().dispatchEvent(new Event('compositionend', { bubbles: true }));
    expect(c.block()).toBeNull();
    stop();
    ed().dispatchEvent(new Event('compositionstart', { bubbles: true }));
    expect(c.block()).toBeNull();
  });
  it('any character is a draft, spaces and empty lines included', () => {
    for (const inner of ['<p>a</p>', '<p> </p>', '<p><br></p><p><br></p>']) {
      page(inner);
      expect(get().block()).toBe('draft');
    }
    document.body.innerHTML = '<form><textarea> </textarea></form>';
    expect(get().block()).toBe('draft');
  });
  it('atoms are a draft', () => {
    for (const a of ['<img>', '<picture></picture>', '<video></video>', '<canvas></canvas>', '<iframe></iframe>', '<ul></ul>', '<ol></ol>', '<table></table>', '<hr>', '<span contenteditable="false"></span>']) {
      page(`<p>${a}</p>`);
      expect(get().block(), a).toBe('draft');
    }
  });
  it('anything waiting in the box is pending', () => {
    for (const x of ['<div class="chip"></div>', '<div aria-busy="true"></div>', '<progress></progress>', '<div role="progressbar"></div>']) {
      page(undefined, x);
      expect(get().block(), x).toBe('pending');
    }
    page(undefined, '<input type="file">');
    expect(get().block()).toBeNull();
    Object.defineProperty(document.querySelector('input'), 'files', { value: [{}] });
    expect(get().block()).toBe('pending');
  });
  it('empty editor with an enabled send control is pending', () => {
    document.querySelector<HTMLButtonElement>('.send')!.disabled = false;
    expect(get().block()).toBe('pending');
  });
  it('our own text is not a draft and its enabled send control is expected', () => {
    page('<p>one</p><p>two</p>');
    document.querySelector<HTMLButtonElement>('.send')!.disabled = false;
    const c = get();
    expect(c.holds('one\ntwo')).toBe(true);
    expect(c.block('one\ntwo')).toBeNull();
    expect(c.block('one')).toBe('draft');
    ed().insertAdjacentHTML('beforeend', '<img>');
    expect(c.holds('one\ntwo')).toBe(false);
    expect(c.block('one\ntwo')).toBe('draft');
  });
});

describe('write and clear', () => {
  it('writes with a caret, not a selection', () => {
    let collapsed: boolean | undefined;
    const ex = exec(() => { collapsed = getSelection()!.isCollapsed && ed().contains(getSelection()!.anchorNode); });
    get().write('hi');
    expect(ex).toHaveBeenCalledWith('insertText', false, 'hi');
    expect(collapsed).toBe(true);
  });
  it('a cancelled paste that renders later is not inserted twice', () => {
    stubClipboard();
    const ex = exec(() => {});
    let got = '';
    ed().addEventListener('paste', (e: any) => { e.preventDefault(); got = e.clipboardData.getData('text/plain'); });
    get().write('hi');
    expect(got).toBe('hi');
    expect(ex).not.toHaveBeenCalled();
  });
  it('the paste also carries its text the way Firefox reads it', () => {
    stubClipboard();
    vi.stubGlobal('ClipboardEvent', class extends Event { constructor(n: string, public init: any) { super(n, init); } });
    exec(() => {});
    let init: any;
    ed().addEventListener('paste', (e: any) => { e.preventDefault(); init = e.init; });
    get().write('hi');
    expect([init.data, init.dataType]).toEqual(['hi', 'text/plain']);
  });
  it('a paste nobody took falls through to insertText', () => {
    stubClipboard();
    const ex = exec(() => {});
    get().write('hi');
    expect(ex).toHaveBeenCalledOnce();
  });
  it('textarea falls back to setRangeText and an input event', () => {
    document.body.innerHTML = '<form><textarea></textarea></form>';
    exec(() => {});
    const t = document.querySelector('textarea')!;
    const input = vi.fn();
    t.addEventListener('input', input);
    const c = get();
    c.write('hi');
    expect(t.value).toBe('hi');
    expect(input).toHaveBeenCalledOnce();
    expect(c.clear('hi')).toBe(true);
    expect(t.value).toBe('');
    expect(input).toHaveBeenCalledTimes(2);
  });
  it('clear deletes our text and reports whether the box is empty', () => {
    page('<p>hi</p>');
    const c = get();
    exec(() => {});
    expect(c.clear('hi')).toBe(false);
    const ex = exec(() => { ed().innerHTML = '<p><br></p>'; });
    ed().innerHTML = '<p>hi</p>';
    expect(c.clear('hi')).toBe(true);
    expect(ex).toHaveBeenCalledWith('delete');
  });
  it('clear refuses when a character was added', () => {
    page('<p>hi!</p>');
    const ex = exec(() => {});
    expect(get().clear('hi')).toBe(false);
    expect(ex).not.toHaveBeenCalled();
    expect(ed().textContent).toBe('hi!');
  });
  it('a second editor elsewhere is never written to', () => {
    const c = get();
    document.body.insertAdjacentHTML('afterbegin', '<textarea></textarea>');
    const other = document.querySelector('textarea')!;
    other.focus();
    exec(() => {});
    let pasted = 0;
    other.addEventListener('paste', () => pasted++);
    stubClipboard();
    c.write('hi');
    expect(ed().contains(getSelection()!.anchorNode)).toBe(true);
    expect(pasted).toBe(0);
    expect(other.value).toBe('');
  });
});
