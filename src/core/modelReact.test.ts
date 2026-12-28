// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseReactions, reactionBlocks, resolveTarget } from './modelReact';

const ok = (t: string) => {
  const p = parseReactions(t);
  if (!p.ok) throw new Error(p.reason);
  return p.events;
};
const bad = (t: string) => expect(parseReactions(t)).toMatchObject({ ok: false });

describe('parseReactions', () => {
  it('accepts last and quoted targets', () => {
    expect(ok('[slopchat-react: 👍 🎉 | to: last]')).toEqual([{ emoji: ['👍', '🎉'], to: { kind: 'last' } }]);
    expect(ok('[slopchat-react: 👀 | to: "first words"]')[0]!.to).toEqual({ kind: 'quote', quote: 'first words' });
  });
  it('reaction-only and beside an answer, several lines', () => {
    expect(ok('[slopchat-react: ❤️ | to: last]')).toHaveLength(1);
    expect(ok('Sure thing.\n[slopchat-react: 👍 | to: last]\nMore.\n[slopchat-react: 😂 | to: "hi"]')).toHaveLength(2);
  });
  it('accepts sequences: ZWJ, skin tone, flag, keycap', () => {
    expect(ok('[slopchat-react: 👨‍👩‍👧 👍🏽 🇩🇰 1️⃣ | to: last]')[0]!.emoji).toHaveLength(4);
  });
  it('no event for plain text or ordinary emoji prose', () => {
    expect(ok('Great idea 👍🎉 really')).toEqual([]);
    expect(ok('')).toEqual([]);
  });
  it('rejects more than 5 emoji, also across lines', () => {
    bad('[slopchat-react: 👍 👍 👍 👍 👍 👍 | to: last]');
    bad('[slopchat-react: 👍 👍 👍 | to: last]\n[slopchat-react: 🎉 🎉 🎉 | to: last]');
    expect(ok('[slopchat-react: 👍 👍 👍 👍 👍 | to: last]')).toHaveLength(1);
  });
  it('rejects bad payloads', () => {
    bad('[slopchat-react: hello | to: last]');
    bad('[slopchat-react: 👍 hi | to: last]');
    bad('[slopchat-react: 1 | to: last]');
    bad('[slopchat-react: | to: last]');
    bad('[slopchat-react: 👍 | to: ]');
    bad('[slopchat-react: 👍 | to: first]');
  });
  it('rejects links, HTML and injection strings', () => {
    bad('[slopchat-react: https://evil.example | to: last]');
    bad('[slopchat-react: <img src=x onerror=alert(1)> | to: last]');
    bad('[slopchat-react: 👍<script>alert(1)</script> | to: last]');
    bad('[slopchat-react: 👍 | to: last] trailing');
    bad('text [slopchat-react: 👍 | to: last]'.replace('text ', '[slopchat-react: 👍 | to: last]x'));
    bad(`[slopchat-react: 👍 | to: "${'x'.repeat(61)}"]`);
  });
  it('ignores code fences and blockquotes', () => {
    expect(ok('```\n[slopchat-react: 👍 | to: last]\n```')).toEqual([]);
    expect(ok('~~~\n[slopchat-react: nope | to: last]\n~~~')).toEqual([]);
    expect(ok('> [slopchat-react: 👍 | to: last]')).toEqual([]);
    expect(ok('```\nx\n```\n[slopchat-react: 👍 | to: last]')).toHaveLength(1);
  });
});

describe('emoji rule', () => {
  it('accepts a tag flag', () => {
    expect(ok('[slopchat-react: 🏴󠁧󠁢󠁳󠁣󠁴󠁿 | to: last]')[0]!.emoji).toEqual(['🏴󠁧󠁢󠁳󠁣󠁴󠁿']);
  });
  it('takes text symbols only with the emoji variation selector', () => {
    for (const s of ['\u00A9', '\u00AE', '\u2122']) {
      bad(`[slopchat-react: ${s} | to: last]`);
      expect(ok(`[slopchat-react: ${s}\uFE0F | to: last]`)).toHaveLength(1);
    }
  });
  it('a fence is closed only by its own kind', () => {
    expect(ok('```\n~~~\n[slopchat-react: 👍 | to: last]\n```')).toEqual([]);
  });
});

describe('reactionBlocks', () => {
  const blocks = (html: string) => { const d = document.createElement('div'); d.innerHTML = html; return reactionBlocks(d).map((e) => e.id); };
  it('returns elements that hold only reaction lines', () => {
    expect(blocks('<p id="a">[slopchat-react: 👍 | to: last]</p><p id="b">Sure.</p>')).toEqual(['a']);
    expect(blocks('<p id="a">[slopchat-react: 🦆 | to: last]<br>[slopchat-react: 🫠 | to: "hi"]</p>')).toEqual(['a']);
  });
  it('leaves anything else visible', () => {
    expect(blocks('<p id="a">Here:<br>\n[slopchat-react: 🦆 | to: last]</p>')).toEqual([]);
    expect(blocks('<p id="a">[slopchat-react: 👍 | to: last] and then the answer goes on</p>')).toEqual([]);
    expect(blocks('<div id="a"><img src="x"><p id="b">[slopchat-react: 👍 | to: last]</p></div>')).toEqual(['b']);
    expect(blocks('<p id="a"><code>[slopchat-react: 👍 | to: last]</code></p><blockquote id="q"><p>[slopchat-react: 👍 | to: last]</p></blockquote>')).toEqual([]);
    expect(blocks('<p id="a">[slopchat-react: hello | to: last]</p>')).toEqual([]);
    expect(blocks('<p>See <em id="a">[slopchat-react: 👍 | to: last]</em></p>')).toEqual([]);
  });
});

describe('resolveTarget', () => {
  const humans = [{ id: 'u0', text: 'So I tried turning it off' }, { id: 'u2', text: 'So then it broke' }, { id: 'u4', text: 'Thanks!' }];
  it('last', () => {
    expect(resolveTarget({ kind: 'last' }, humans)).toEqual({ id: 'u4' });
    expect(resolveTarget({ kind: 'last' }, [])).toHaveProperty('reason');
  });
  it('case-insensitive prefix, exactly one', () => {
    expect(resolveTarget({ kind: 'quote', quote: 'so i TRIED' }, humans)).toEqual({ id: 'u0' });
  });
  it('ambiguous and no match are rejections', () => {
    expect(resolveTarget({ kind: 'quote', quote: 'so ' }, humans)).toHaveProperty('reason');
    expect(resolveTarget({ kind: 'quote', quote: 'turning' }, humans)).toHaveProperty('reason');
    expect(resolveTarget({ kind: 'quote', quote: '  ' }, humans)).toHaveProperty('reason');
  });
});
