// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chatgptSite } from './chatgpt';
import { claudeSite } from './claude';
import { fixtureSite } from './fixture';

const page = (html: string, path = '/') => {
  document.body.innerHTML = html;
  history.pushState({}, '', path);
};
const load = (f: string) => page(readFileSync(`fixtures/${f}`, 'utf8'));
const ids = () => fixtureSite.turns().map((t) => t.id);
const user = (id: string, text = 'hi') => `<div class="msg user" data-id="${id}">${text}</div>`;

describe('turns', () => {
  it('both roles in page order', () => {
    load('chatgpt-approx.html');
    expect(chatgptSite.turns().map((t) => [t.role, t.id])).toEqual([['user', 'u1'], ['assistant', 'a1'], ['user', 'u2']]);
  });
  it('outermost matches only', () => {
    page('<div class="msg user" data-id="u1"><div class="msg user" data-id="x">a</div></div>');
    expect(ids()).toEqual(['u1']);
  });
  it('our own elements never count, a merely hidden one does', () => {
    page(`<div data-slopchat-note>${user('o1')}</div><div class="msg user" data-id="o2" data-slopchat-badges></div><div class="msg user" data-id="u1" data-slopchat-hidden></div>`);
    expect(ids()).toEqual(['u1']);
  });
});

describe('id', () => {
  it('a doubled word is one id; missing or empty is null, never a position', () => {
    page(user('u1 u1') + '<div class="msg user">a</div>' + user('  '));
    expect(ids()).toEqual(['u1', null, null]);
    load('claude-approx.html');
    expect(claudeSite.turns().map((t) => t.id)).toEqual([null, null, null]);
  });
  it('several words: the element own id if listed, else null', () => {
    page('<div data-chatgpt-search-message-ids="a1 a2"><div data-chatgpt-selection-message-id="a2">x</div></div><div data-chatgpt-search-message-ids="a3 a4"><div data-chatgpt-selection-message-id="zz">y</div></div>');
    expect(chatgptSite.turns().map((t) => t.id)).toEqual(['a2', null]);
  });
  it('the same id on two containers is null for both', () => {
    page(user('u1') + user('u1') + user('u2'));
    expect(ids()).toEqual([null, null, 'u2']);
  });
  it('several content blocks in one container are one turn, the last block', () => {
    page('<div data-chatgpt-search-message-ids="a1"><div data-chatgpt-selection-message-id="a1">one</div><div data-chatgpt-selection-message-id="a1">two</div></div>');
    const turns = chatgptSite.turns();
    expect(turns.map((t) => [t.id, t.el.textContent])).toEqual([['a1', 'two']]);
    expect(chatgptSite.turnOf(document.querySelector('[data-chatgpt-selection-message-id]')!.firstChild!)?.id).toBe('a1');
  });
});

describe('row and turnOf', () => {
  it('the wrapper of exactly one user turn, else the element', () => {
    load('chatgpt-approx.html');
    expect(chatgptSite.turns().map((t) => t.row.getAttribute('data-transcript-key'))).toEqual(['user-message-0', null, 'user-message-1']);
    const u = '<div data-testid="user-message">a</div>';
    page(`<div data-testid="transcript-row">${u}${u}</div><div data-testid="transcript-row">${u}<div data-testid="assistant-message"><div>r</div></div></div>`);
    expect(claudeSite.turns().every((t) => t.row === t.el)).toBe(true);
  });
  it('turnOf finds the turn from a node in its row, else null', () => {
    load('chatgpt-approx.html');
    expect(chatgptSite.turnOf(document.querySelector('[data-transcript-key="user-message-1"] h4')!)?.id).toBe('u2');
    expect(chatgptSite.turnOf(document.querySelector('form')!)).toBeNull();
  });
});

describe('conversation and transcript', () => {
  it('matches path plus query and the id must end cleanly', () => {
    const at = (site: typeof chatgptSite, path: string) => (history.pushState({}, '', path), site.conversationId());
    expect(at(chatgptSite, '/g/g-1/c/abc-123?model=x')).toBe('abc-123');
    expect(at(chatgptSite, '/c/abc/')).toBe('abc');
    expect(at(chatgptSite, '/c/abc.def')).toBeNull();
    expect(at(claudeSite, '/chat/xyz%20')).toBeNull();
    expect(at(claudeSite, '/new')).toBeNull();
    expect(at(fixtureSite, '/?c=t1')).toBe('t1');
    expect(at(fixtureSite, '/?c=t1&seed=%5B%5D')).toBe('t1');
    expect(at(chatgptSite, '/c/abc&x')).toBeNull();
  });
  it('transcript is main, else null', () => {
    load('claude-approx.html');
    expect(claudeSite.transcript()?.tagName).toBe('MAIN');
    page('<div></div>');
    expect(chatgptSite.transcript()).toBeNull();
    page('<div id="log"></div>');
    expect(fixtureSite.transcript()?.id).toBe('log');
  });
});

describe('text and prose', () => {
  const html = '<p>One</p><p>two<br>\nthree</p><ul><li>four</li></ul><blockquote>quoted</blockquote><pre><code>code</code></pre><p>a <code>x</code> b :tada:</p><h3 class="sr-only">said</h3><div data-slopchat-note>note</div>';
  it('breaks between blocks, without screen-reader repeats or our elements, on a clone', () => {
    page(`<div class="msg assistant" data-id="a1">${html}</div>`);
    const t = fixtureSite.turns()[0]!;
    const before = t.el.innerHTML;
    expect(fixtureSite.text(t)).toBe('One\ntwo\nthree\nfour\nquoted\ncode\na x b :tada:');
    expect(fixtureSite.prose(t)).toBe('One\ntwo\nthree\nfour\na  b :tada:');
    expect(t.el.innerHTML).toBe(before);
  });
});

describe('composer', () => {
  it('uses the site selectors', () => {
    page('<form id="box"><textarea id="composer"></textarea><span class="attachment"></span><button id="send" disabled></button></form>');
    const r = fixtureSite.composer();
    expect(r.ok && [r.composer.root.id, r.composer.block(), r.composer.control().count]).toEqual(['box', 'pending', 1]);
    load('claude-approx.html');
    const c = claudeSite.composer();
    expect(c.ok && c.composer.root.tagName).toBe('FIELDSET');
  });
  it('an editor inside a message is an edit box, not the composer', () => {
    page('<div data-user-message-bubble><div data-composer-markdown contenteditable="true"></div></div>');
    expect(chatgptSite.composer()).toEqual({ ok: false, block: 'missing' });
  });
  it('an IME composition under way blocks', () => {
    load('chatgpt-approx.html');
    const c = chatgptSite.composer();
    document.querySelector('[data-composer-markdown] p')!.dispatchEvent(new Event('compositionstart', { bubbles: true }));
    expect(c.ok && c.composer.block()).toBe('composing');
    document.dispatchEvent(new Event('compositionend'));
  });
});
