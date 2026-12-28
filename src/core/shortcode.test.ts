import { describe, expect, it } from 'vitest';
import emoji from './shortcodes.json';
import { makeResolver, tokenize } from './shortcode';

const png = 'data:image/png;base64,AAAA';
const resolve = makeResolver(emoji, { blob: png, tada: png });
const codes = (t: string) => tokenize(t, resolve).filter((p) => typeof p !== 'string').map((p) => (p as { code: string }).code);

describe('tokenize', () => {
  it('resolves bundled and custom names; custom wins', () => {
    expect(emoji.facepalm).toBe('🤦');
    expect(tokenize('a :facepalm: b', resolve)).toEqual(['a ', { code: ':facepalm:', r: { kind: 'emoji', emoji: '🤦' } }, ' b']);
    expect(codes(':blob:')).toEqual([':blob:']);
    expect(tokenize(':tada:', resolve)).toEqual([{ code: ':tada:', r: { kind: 'custom', url: png } }]);
  });
  it('leaves unknown, escaped and time-like text literal', () => {
    expect(tokenize('x :nosuchthing: y', resolve)).toEqual(['x :nosuchthing: y']);
    expect(codes('\\:facepalm: ok')).toEqual([]);
    expect(codes('at 12:30:45 or 1:facepalm:2 or a:facepalm:b')).toEqual([]);
    expect(codes('Constructor :toString: :__proto__:')).toEqual([]);
  });
  it('handles adjacent, punctuated and +1 style names', () => {
    expect(codes(':facepalm::blob:')).toEqual([':facepalm:', ':blob:']);
    expect(codes('(:facepalm:), :+1:! "…:blob:"')).toEqual([':facepalm:', ':+1:', ':blob:']);
    expect(codes(':unknown:facepalm:')).toEqual([]);
  });
});
