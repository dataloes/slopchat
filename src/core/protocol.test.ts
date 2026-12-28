import { describe, expect, it } from 'vitest';
import { compose, excerpt, newToken, parseSent } from './protocol';

const g = (id: string) => ({ thumbsup: '👍' })[id] ?? (id.startsWith('custom:') ? `:${id.slice(7)}:` : id);

describe('protocol', () => {
  it('round-trips the three forms', () => {
    for (const about of [{ kind: 'last' }, { kind: 'earlier', text: 'Hello "world"\nmore' }, { kind: 'earlier', text: '' }] as const)
      expect(parseSent(compose('thumbsup', '👍', 'k3f9x2ab', about), g)).toEqual({ reactionId: 'thumbsup', token: 'k3f9x2ab', targetId: null });
  });
  it('writes the earlier forms', () => {
    expect(compose('thumbsup', '👍', 'k3f9x2ab', { kind: 'earlier', text: 'Here is a haiku' })).toContain('\nReacting with 👍 to your message beginning "Here is a haiku".');
    expect(compose('thumbsup', '👍', 'k3f9x2ab', { kind: 'earlier', text: ' ' })).toContain('\nReacting with 👍 to an earlier message of yours.');
  });
  it('sends no excerpt for the last message', () =>
    expect(compose('🚀', '🚀', 'k3f9x2ab', { kind: 'last' })).toBe('⟦slopchat:🚀:#k3f9x2ab⟧\nReacting with 🚀 to your last message.'));
  it('parses when the site joined the lines', () =>
    expect(parseSent('⟦slopchat:thumbsup:#k3f9x2ab⟧Reacting with 👍 to your last message.', g)).not.toBeNull());
  it('parses a custom reaction', () =>
    expect(parseSent(compose('custom:blob', ':blob:', 'k3f9x2ab', { kind: 'last' }), g)?.reactionId).toBe('custom:blob'));
  it('parses the old form', () =>
    expect(parseSent('⟦slopchat:thumbsup:conv1-a0⟧\nReacting with 👍 to your message beginning "Answer".', g)).toEqual({ reactionId: 'thumbsup', token: null, targetId: 'conv1-a0' }));
  it.each([
    '⟦slopchat:thumbsup:#k3f9x2ab⟧ What is this, and should I worry?',
    'Look: ⟦slopchat:thumbsup:#k3f9x2ab⟧\nReacting with 👍 to your last message.',
    '⟦slopchat:thumbsup:#k3f9x2ab⟧\nReacting with 👍 to your last message. And one more thing',
    '⟦slopchat:thumbsup:#k3f9x2ab⟧\nReacting with 🎉 to your last message.', // glyph does not belong to the id
    '⟦slopchat:thumbsup:#k3f9x2ab⟧',
    '⟦slopchat:broken',
    'hello',
  ])('ordinary text is not ours: %s', (t) => expect(parseSent(t, g)).toBeNull());
  it('excerpt never breaks an emoji and never carries protocol lines', () => {
    expect(excerpt('x'.repeat(59) + '👩‍🚀 end')).toBe('x'.repeat(59));
    expect(excerpt('[slopchat-react: 👍 | to: last]\nToast "it"')).toBe("Toast 'it'");
    expect(excerpt('a'.repeat(200)).length).toBeLessThanOrEqual(60);
  });
  it('makes 8-character tokens', () => {
    expect(newToken()).toMatch(/^[a-z0-9]{8}$/);
    expect(newToken()).not.toBe(newToken());
  });
});
