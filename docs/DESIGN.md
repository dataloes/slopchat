# slopchat design note

WXT, TypeScript, Manifest V3. One content script, permission `storage`, no background script, no network code.
`src/adapters/` knows the sites' DOM (selectors in `chatgpt.ts` and `claude.ts`, the guesses marked), `src/core/` sends,
stores and reads, `src/ui/` draws our own elements in shadow roots.

## Sending

One click on an emoji, one message, or nothing. Only trusted events count. The reply is pinned when the picker opens.

1. Refuse if the pinned reply moved or changed, or the transcript changed in the last 800 ms.
2. Take the conversation's lock (other tabs are refused), then check the stored record and write a `queued` one.
3. Refuse unless there is exactly one message box, empty, with nothing waiting in it, no reply streaming and no
   composition running.
4. Write the message, wait up to 5 s for the one Send button to be ready, check everything again, click once.

A replaced or second Send button, other text in the box, navigation or a changed reply cancels: our text is removed only
if the box still holds exactly that, and the record is dropped. Never a second click, never an automatic retry.

A Send that was clicked and did nothing: after 10 s without the message, the state turns `unknown` and our text is taken
out of the box, again only if the box still holds exactly that.

Message: marker `⟦slopchat:<reaction>:#<token>⟧`, then `Reacting with <emoji> to your last message.`, or for an earlier
reply `… to your message beginning "<at most 60 characters>".` or `… to an earlier message of yours.`
The older `⟦slopchat:<reaction>:<message id>⟧` form is still recognised.

## States

A click is not a delivery receipt.

| State | Meaning | Badge |
|---|---|---|
| `queued` | stored, not clicked | sending |
| `attempted` | Send clicked once | sending |
| `observed` | the message was seen in the chat | sent |
| `unknown` | not seen within 10 s, or the tab closed after the click | not confirmed; you can say it was not sent |

A late message still becomes `observed`. A `queued` record left by a closed tab is dropped. Removing a badge only marks the
record, so picking the same emoji brings the badge back without sending.

## Hiding

Your message is hidden only when it parses as a whole reaction message and matches a record by token (old form: target and
reaction); of several copies only the bound one, else none. It is not hidden when its row holds a picture, video or file
(chips recognised by guessed class and test-id names). Assistant lines are hidden only as whole elements holding nothing
else, after storage succeeded; a line inside a paragraph with other words stays visible. Everything hidden has a show
control, and stopping the extension shows it all again.

## Identity

A turn's id comes from the site's own attribute, the conversation's from the address. No position, no text hash. A missing
or duplicated id means no reaction on that turn. A sent message whose id changes is found again by its token.

## Storage

`storage.local`, key `<site>:<conversation>:<message>`:
`[{reactionId, ts, status, token?, turnId?, removed?, from?, assistantId?, after?}]`, written under a Web Lock. Also
`slopchat-prefs` and `slopchat-custom`. No message text. Older records: `acked` reads as `observed`; `sent`, `failed` and a
token-less `queued` read as `unknown`.

## Assistant reactions

```
[slopchat-react: 👍 🎉 | to: last]
[slopchat-react: 👀 | to: "first words of that message"]
```

A line of its own in an assistant reply, read when the reply has settled; code blocks and quotes are ignored. `last` is the
person's message before that reply; a quote (at most 60 characters) is a case-insensitive prefix of exactly one. Emoji only,
at most five per reply; one bad line rejects all of them, with a note saying why. A target that cannot be proved (a quote
matching no message or several) changes none of that reply's badges and leaves its lines visible. Otherwise the stored set
follows what the reply says now; a removed badge stays removed. Never triggers a send.
Skill for the model: `docs/skill/slopchat-reactions.md`.

## Shortcodes, custom emoji, insert

- `:name:` in a message is drawn over the text with the CSS Custom Highlight API; where that fails it stays as typed.
- Custom emoji: PNG, JPEG, GIF or WebP up to 256 KB and 2048 px a side, redrawn to a PNG of at most 64 px.
- Ctrl+; (⌘+; on Mac) or the button by the message box inserts `:name:` or the emoji at the cursor. Nothing is sent.

## Tests

`npm test` (vitest, jsdom), `npm run e2e` (Chromium, virtual display, throwaway profile, local pages) and
`npm run e2e:firefox`. `e2e/sites.e2e.ts` runs the ChatGPT and Claude adapters against look-alike pages;
`e2e/firefox.mjs` is the Firefox round trip on the same pages. No test touches the real sites. Its maker has tested it
by hand on both.
