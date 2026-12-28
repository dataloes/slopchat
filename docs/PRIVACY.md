# Privacy

What the code does, with the test behind each claim. The chat page is ChatGPT or Claude; the tests run on local stand-in pages, never on the real sites (see "Not covered").

Slopchat has no server, no account, no telemetry and no network call of its own.

## What travels when you react

One ordinary chat message, typed into the site's message box and sent with the site's own Send button. The extension makes one click; the site does the sending.

```
⟦slopchat:<reaction>:#<8 random characters>⟧
Reacting with 👍 to your last message.
```

- The marker: the reaction's name and a random token made for this one message.
- The emoji. For a custom emoji, its **name** (`:party:`), never the picture.
- Only when you react to an earlier reply: its opening words, at most 60 characters, taken from the reply without code blocks and quotes (`Reacting with 👍 to your message beginning "…".`). A reply with no such text is called `an earlier message of yours`.

The site's message ids do not travel.

The provider treats it like any message: it is kept under their rules, the assistant reads and answers it, and it shows in your history, in shared chats and in exports, on your other devices too. Slopchat only tucks it away on this device. **Removing a badge or clearing data here does not delete it there.**

Tests: `src/core/protocol.test.ts`, `src/core/send.test.ts`, `e2e/react.e2e.ts`.

Nothing is sent without your own click or key press on an emoji (scripted clicks are ignored: `src/ui/picker.test.ts`, `e2e/react.e2e.ts`). Reactions written by the assistant and emoji you insert into a draft send nothing.

## Read, stored, hidden, drawn

### Read on a supported page

| What | Why | Tests |
|---|---|---|
| Text of your messages and the assistant's | Find your own reaction messages, the assistant's reaction lines and `:name:` shortcodes; the opening words for a reaction and for button labels | `src/core/session.test.ts`, `src/adapters/site.test.ts` |
| Message ids (a page attribute) and the conversation id (from the address) | Keep a badge on its own message. No id means no reaction there; position is never used | `src/adapters/site.test.ts`, `e2e/sites.e2e.ts` |
| Message box: its text, attachments and uploads, the Send and Stop buttons, character composition | Refuse to send over a draft, a waiting file or a reply still being written | `src/adapters/compose.test.ts`, `src/core/send.test.ts`, `e2e/sites.e2e.ts` |
| Changes to the page | Notice new and changed messages in the transcript and the message box. The rest of the page is watched for elements coming and going (to notice navigation), and for theme attributes. While one reaction is being sent, the whole page body is watched until the click or the cancel | `src/core/track.test.ts`, `src/core/send.test.ts` |
| Text colour, positions and sizes | Light or dark look, and where to put the picker, glyphs and buttons | `src/ui/host.test.ts` |
| Keys and pointer | One keydown listener on the message box acts only on Ctrl+; (⌘+; on Mac). While the picker is open, document listeners act on Escape, clicks, pointer movement, focus and scrolling to close it. Composition and, during a send, input events are noticed. No key or text from these is kept | `src/core/chord.test.ts`, `src/ui/picker.test.ts`, `e2e/insert.e2e.ts` |

### Stored, in the extension's local storage in this browser profile

| Key | Content |
|---|---|
| `<site>:<conversation id>:<message id>` | Per reaction: emoji or custom name, time, state, the random token, the id of the sent message, whether you removed the badge; for the assistant's reactions also the ids of its reply and of your message before it |
| `slopchat-prefs` | Recent and favourite emoji |
| `slopchat-custom` | Your imported emoji: name and a redrawn PNG of at most 64 pixels |

No message text is stored. Records have no expiry: the settings page clears reactions, favourites and recents, and custom emoji, and uninstalling removes the storage. Tests: `src/core/ledger.test.ts`, `src/core/prefs.test.ts`, `src/core/custom.test.ts`, `e2e/options.e2e.ts`.

### Hidden

- Your own reaction message, only when it matches a stored record. It stays visible if it shares its row with a picture, a video, a file or anything else that looks like an attachment (recognised by guessed names, so a site's file chip can slip through).
- The assistant's reaction lines, only where an element holds nothing but such lines, and only after the reaction was stored. A line sharing a paragraph with other words stays visible.

Both have a show control. Hiding is one attribute, `data-slopchat-hidden`, on the site's element. Tests: `src/core/session.test.ts`, `src/core/modelReact.test.ts`, `e2e/react.e2e.ts`.

### Drawn and written

- Our own elements beside the site's: the React button, badges, show control, notes, picker, insert button, messages, and shortcode glyphs placed over the text. The site's message text is not edited. Tests: `src/core/glyphs.test.ts`, `src/ui/badges.test.ts`, `e2e/react.e2e.ts`.
- The message box is written only for a reaction (the message above, and taken back if the send is cancelled, or if Send did nothing and the message has not shown up after 10 seconds, in both cases only while the box still holds just our text) and when you pick an emoji to insert (at the cursor, never over your draft, never sent). Tests: `src/core/send.test.ts`, `src/adapters/caret.test.ts`, `e2e/insert.e2e.ts`, `e2e/sites.e2e.ts`.

## What the page can see

The chat page can tell Slopchat is there, and its scripts can read what we put on it:

- The build tool's runtime (WXT) announces the content script with a window message and a DOM event when it starts.
- Our elements carry `data-slopchat-*` attributes and open shadow roots. So badges, labels, and whatever the picker is showing are readable, **including your recent and favourite emoji and your custom emoji pictures**; a custom emoji drawn in a chat is readable there too.
- The shortcode highlight is registered in the page's highlight list.

No test covers this section; it follows from the code.

## Permissions

- `storage`, nothing else. No background script, no optional or host permissions.
- Runs on `https://chatgpt.com/*` and `https://claude.ai/*`. Only the browser-test build, kept in a separate `.output-e2e/`, adds a local test page.
- Firefox also declares the data category `websiteContent`: a reaction to an earlier reply carries that reply's opening words, which are content of the website, to the chat provider. Nothing goes anywhere else.
- No remote code. The source and the Chrome build are scanned for network and code-execution calls and outside addresses (`src/privacy.test.ts`; a text scan cannot see code assembled at run time). On the test page every request goes to that page or to the extension itself (`e2e/privacy.e2e.ts`).

## Not covered

- The real chatgpt.com and claude.ai: no automated test touches them. Its maker has tested Slopchat by hand on both. Some selectors are marked as guesses (in `src/adapters/chatgpt.ts` and `claude.ts`); a redesign can break them.
- What the chat provider does with a message, what a browser store does with a package, and what other extensions can read from the page.
- Firefox behaviour is exercised by `e2e/firefox.mjs`: reactions, reload, insert and two tabs.
