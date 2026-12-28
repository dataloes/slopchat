import type { Cancel, Refusal } from '../core/types';

// A line break splits what happened from what to do.
export const COPY: { refused: Record<Refusal, string>; cancelled: Record<Cancel, string>; taken: string; left: string; sent: string; noMessages: string; updated: string; storage: string } = {
  refused: {
    missing: 'The message box was not found.\nOpen a chat where you can write, then pick again.',
    ambiguous: 'There is more than one message box on this page.\nClose the extra one, then pick again.',
    busy: 'The reply is still being written.\nWait until it is done, then pick again.',
    draft: 'There is a draft in the message box.\nSend it or clear it, then pick again.',
    pending: 'A file or something else is waiting in the message box.\nSend it or remove it, then pick again.',
    composing: 'You are still composing a character in the message box.\nFinish it and clear the box, then pick again.',
    detached: 'The page replaced its message box.\nPick again.',
    changing: 'This reply changed while you were choosing.\nRead it again, then pick.',
    moved: 'That reply is no longer here.\nOpen the reply you want, then pick again.',
    'no-id': 'The chat does not say which message this is.\nReload the page, or react to another reply.',
    duplicate: 'You already reacted with this emoji.\nPick a different one if you want to add to it.',
    restored: 'Your badge is back.\nThe reaction was already in this chat, so it was not sent again.',
    unresolved: 'An earlier try with this emoji is not confirmed.\nPress its badge under the reply. There you can say it was not sent.',
    elsewhere: 'Another tab is sending a reaction in this chat.\nWait for it to finish, then pick again.',
  },
  cancelled: {
    moved: 'Not sent: the chat or the reply changed.',
    composer: 'Not sent: the page replaced its message box.',
    control: 'Not sent: the page changed its Send button.',
    edited: 'Not sent: the text in the message box changed.',
    pending: 'Not sent: something else came into the message box.',
    timeout: 'Not sent: the Send button never got ready.',
  },
  taken: 'Slopchat’s text is out of the message box. You can pick again.',
  left: 'Slopchat’s text is still in the message box. Delete it, then pick again.',
  sent: 'Reaction sent.',
  noMessages: 'Slopchat found no messages on this page.\nReload the page. If this stays, the site has changed and Slopchat needs an update.',
  updated: 'Slopchat was updated or turned off.\nReload this page to use it here again.',
  storage: 'Your browser would not save this.\nFree some space, then try again.',
};
