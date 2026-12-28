import { makeSite, type SiteSelectors } from './site';

// chatgpt.com. Read from the live DOM on 2026-12-23, except `stop`. Correct here first when a live check fails.
export const CHATGPT: SiteSelectors = {
  transcript: 'main', // guess
  composerRoot: 'form', // guess
  pending: 'img, video, [data-testid*="attachment"], [data-testid*="file"], [aria-label^="Remove"]', // guess
  assistant: '[data-chatgpt-selection-message-id]', // reply content only, without the "ChatGPT said" heading
  user: '[data-user-message-bubble]',
  turn: '[data-transcript-key^="user-message"]', // the human half only: [data-turn-key] also holds the reply
  messageId: 'data-chatgpt-search-message-ids',
  editor: '[data-composer-markdown][contenteditable="true"]',
  send: '[data-composer-primary-action][type="submit"]', // becomes this only once the editor has text
  stop: '[data-composer-primary-action][aria-label^="Stop"]', // guess: not yet seen while a reply streams
  convPath: /\/c\/([\w-]+)/, // also matches /g/<gpt>/c/<id>
};

export const chatgptSite = makeSite('chatgpt', CHATGPT);
