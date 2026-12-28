import { makeSite, type SiteSelectors } from './site';

// claude.ai. `assistant`, `user`, `messageId`, `editor` and `send` read from the live DOM on 2026-12-23; the rest is guessed.
export const CLAUDE: SiteSelectors = {
  transcript: 'main', // guess
  composerRoot: 'fieldset, form', // guess
  pending: 'img, video, [data-testid*="attachment"], [data-testid*="file"], [data-testid*="thumbnail"], [aria-label^="Remove"]', // guess
  assistant: '[data-testid="assistant-message"] > div:not(.cds-message-actions-outset)', // body only: no heading, time or buttons
  user: '[data-testid="user-message"]',
  turn: '[data-testid="transcript-row"]', // one message per row; hiding less leaves an empty bubble and a gap
  messageId: 'data-turn-key', // a reply's key is its prompt's plus "-reply"; positions shift in long chats
  editor: '[data-testid="chat-input"], div.ProseMirror[contenteditable="true"]', 
  send: 'button[aria-label="Send message"]',
  stop: 'button[aria-label="Stop response"]', // guess: present only while streaming
  convPath: /\/chat\/([\w-]+)/, // guess
};

export const claudeSite = makeSite('claude', CLAUDE);
