import { makeSite } from './site';

// Only the browser-test build uses this; marked pure so the shipped bundle drops it.
export const fixtureSite = /* @__PURE__ */ makeSite('fixture', {
  assistant: '.msg.assistant',
  user: '.msg.user',
  turn: '',
  messageId: 'data-id',
  editor: '#composer',
  composerRoot: 'form#box',
  send: '#send',
  stop: '[data-streaming="true"]',
  pending: '.attachment',
  convPath: /[?&]c=([\w-]+)/,
  transcript: '#log',
});
