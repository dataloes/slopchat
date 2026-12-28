<p><picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/assets/advanced-still-dark.webp">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/advanced-still-light.webp">
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/advanced-dark.webp">
  <img src="docs/assets/advanced-light.webp" width="100%" alt="Slopchat, written in balloons. A laughing, a surprised, a starry-eyed and a cool round face land on the letters one after the other, then a heart. A pink and a lilac cushion watch from both ends.">
</picture></p>

<p align="center"><a href="README.md">← Back to the short version</a></p>

<h1 align="center">One click, one message, or nothing.</h1>

<p align="center">
  <b>Slopchat</b> is a browser extension with one permission, no server and no network call of its own.<br>
  This page is everything that happens between your click and the badge.
</p>

<p align="center">
  <a href="#install-from-source"><b>Install</b></a> ·
  <a href="#where-it-works">Where it works</a> ·
  <a href="#documents">Documents</a>
</p>

## Pick a mood

<table align="center">
  <tr>
    <td align="center"><a href="#you-react"><img src="docs/assets/face-love.webp" width="110" alt="You react"></a></td>
    <td><a href="#you-react"><b>You react</b></a><br>How one emoji becomes one message, and what the badge promises.</td>
  </tr>
  <tr>
    <td align="center"><a href="#it-says-no"><img src="docs/assets/face-wow.webp" width="110" alt="It says no"></a></td>
    <td><a href="#it-says-no"><b>It says no</b></a><br>Your draft, your file and your other tab come first.</td>
  </tr>
  <tr>
    <td align="center"><a href="#it-reacts-back"><img src="docs/assets/face-laugh.webp" width="110" alt="It reacts back"></a></td>
    <td><a href="#it-reacts-back"><b>It reacts back</b></a><br>Teach the assistant one line.</td>
  </tr>
  <tr>
    <td align="center"><a href="#you-type"><img src="docs/assets/face-stars.webp" width="110" alt="You type"></a></td>
    <td><a href="#you-type"><b>You type</b></a><br>Shortcodes, and emoji of your own.</td>
  </tr>
  <tr>
    <td align="center"><a href="#what-stays-and-what-travels"><img src="docs/assets/face-cool.webp" width="110" alt="What stays, and what travels"></a></td>
    <td><a href="#what-stays-and-what-travels"><b>What stays, and what travels</b></a><br>The drawer on your device, and the message that leaves it.</td>
  </tr>
  <tr>
    <td align="center"><a href="#what-it-cannot-do"><img src="docs/assets/face-sad.webp" width="110" alt="What it cannot do"></a></td>
    <td><a href="#what-it-cannot-do"><b>What it cannot do</b></a><br>Phones, mostly.</td>
  </tr>
</table>

## You react

<p align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/send-dark.webp">
  <img src="docs/assets/send-light.webp" width="700" alt="A smiling pink cushion beside a letterbox with a Send button. A speech bubble holding one laughing face stands on the lid. Three more faces wait their turn.">
</picture></p>

Click or tap **React** (or Tab to it and press Enter or Space), pick an emoji, get a badge. The reaction is one ordinary chat
message, typed into the site’s message box and sent with the site’s own Send button:

```text
⟦slopchat:<reaction>:#<8 random characters>⟧
Reacting with 👍 to your last message.
```

Slopchat then tucks that message away on this device and shows the badge instead. A control beside it shows the text again.

A click is not a delivery receipt, so the badge says how far it got:

| Badge | What happened |
|---|---|
| sending | Stored, then Send was clicked once. |
| sent | The message was seen in the chat. |
| not confirmed | It was not seen within 10 seconds, or the tab closed after the click. You can say it was not sent. |

There is never a second click and never an automatic retry. A message that turns up late still becomes *sent*.

## It says no

<p align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/refuse-dark.webp">
  <img src="docs/assets/refuse-light.webp" width="700" alt="The letterbox has a striped barrier across its slot. A half-written note stands on the lid and a bubble with three dots hovers beside it. The cushion looks surprised, and a round face waits outside.">
</picture></p>

A pick is refused, and nothing is sent, when:

- your own draft, a file, an upload or a quote is waiting in the message box,
- the assistant is still writing, or the chat changed a moment ago,
- the page has more than one message box, or you are in the middle of composing a character,
- another tab is already sending in the same conversation.

If something changes while it waits for the Send button, it gives up, and takes its text back out only if the box still holds
exactly that. Your words are not touched.

## It reacts back

<p align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/assistant-dark.webp">
  <img src="docs/assets/assistant-light.webp" width="700" alt="A pink and a lilac cushion in conversation. The pink one laughs, and a starry-eyed face has landed on its speech bubble.">
</picture></p>

[Teach the assistant](docs/skill/slopchat-reactions.md) by pasting that file into a chat or your custom instructions. It
learns to write one line on its own:

```text
[slopchat-react: 👍 🎉 | to: last]
[slopchat-react: 👀 | to: "first words of that message"]
```

Slopchat turns the line into a badge on your message. Emoji only, at most five in a reply. If it cannot tell which message is
meant, no badge changes and the line stays visible. The assistant’s reactions never send anything.

## You type

<p align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/flow-dark.png">
  <img alt="A chat with the assistant’s 😂 on your message, your 🎉 on its reply, and the emoji picker open after a click on React" src="docs/assets/flow-light.png" width="700">
</picture></p>

<p align="center"><sub>The real extension on a local stand-in page with a made-up chat. The insert button is at the bottom right.</sub></p>

- **Drop an emoji into your draft:** <kbd>Ctrl</kbd>+<kbd>;</kbd> (<kbd>⌘</kbd>+<kbd>;</kbd> on Mac) or the button by the message box. It goes in at the cursor. Nothing is sent.
- **Shortcodes:** `:tada:` in a message is drawn as 🎉. Without Slopchat it reads as typed.
- **Bring your own emoji in the settings:** PNG, JPEG, GIF or WebP, up to 256 KB and 2048 pixels on a side. Slopchat keeps a small still copy. In a chat it travels by name, like `:party:`, never as a picture.

## What stays, and what travels

<p align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/drawer-dark.webp">
  <img src="docs/assets/drawer-light.webp" width="700" alt="A chest of drawers with three round faces in the open top drawer. Above it a written message leaves on a small cloud. The cushion wears sunglasses.">
</picture></p>

| In the drawer | On the cloud |
|---|---|
| Kept in the extension’s storage in this browser profile: which emoji on which message, and when; your favourites and recents; your own emoji. | One chat message per reaction: a short marker and the emoji (for a custom one, its name). |
| No message text. | Only for an earlier reply: up to 60 characters of its opening words. |
| The settings page clears each part. Uninstalling removes it all. | The provider treats it like any message: kept under their rules, read and answered by the assistant, visible in history, shared chats and exports. |

> [!IMPORTANT]
> **Removing a badge or clearing data here does not delete the message there.** And the chat page can see that Slopchat is
> installed: what it draws, including your recent and favourite emoji while the picker is open, is readable by the page’s own
> scripts.

Slopchat has no server, no account and no telemetry. It asks for one permission, `storage`, and runs only on
`https://chatgpt.com/*` and `https://claude.ai/*`. [Everything read, stored and sent](docs/PRIVACY.md), with the test behind
each claim.

You are responsible for how you use it with your account. The providers’ own rules are here:
[OpenAI](https://openai.com/policies/terms-of-use/) · [Anthropic](https://www.anthropic.com/legal/consumer-terms).

## Where it works

| | On the real site | Automated tests |
|---|---|---|
| ChatGPT | Tested, works | Pass on a local stand-in page |
| Claude | Tested, works | Pass on a local stand-in page |

The automated tests never touch the real sites; the maker tried those by hand. The tests run the extension in Chromium, and a shorter round trip in Firefox, against pages
made to look and misbehave like the two chats. A few of the details Slopchat looks for on the real pages are
marked as guesses [in the code](src/adapters/claude.ts).

| Browser | Build |
|---|---|
| Chrome, Edge, Brave and friends | `npm run build` |
| Firefox | `npm run build:firefox` |

## What it cannot do

<p align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/phone-dark.webp">
  <img src="docs/assets/phone-light.webp" width="700" alt="The cushion cries under a small rain cloud. Beside it a phone sleeps with a dark, empty screen.">
</picture></p>

- A redesign of ChatGPT or Claude can break it.
- Phones get nothing: there is no phone version.
- The assistant answers a reaction like any other message. It can’t help itself.
- Right after a page loads or changes, a pick is refused as “still being written”. Give it a second.
- Firefox forgets a temporary add-on when it closes.

## Install from source

You need Git and Node.js 22.12 or later.

```bash
git clone https://github.com/dataloes/slopchat.git
cd slopchat
npm ci
npm run build            # Chrome, Edge, Brave and friends
npm run build:firefox    # Firefox
```

- **Chrome family:** `chrome://extensions` → Developer mode → Load unpacked → `.output/chrome-mv3`
- **Firefox:** `about:debugging#/runtime/this-firefox` → Load Temporary Add-on → `.output/firefox-mv3/manifest.json`

Rather not take our word for it? [Have your own agent audit it](AUDIT.md) before you install anything.

<details>
<summary>Develop</summary>

```bash
npm ci
npm run typecheck
npm test
npm run e2e              # Chromium (npx playwright install chromium), needs xvfb-run
npm run e2e:firefox      # needs /usr/bin/firefox and xvfb-run
```

What Slopchat knows about each site lives in one file per site, [chatgpt.ts](src/adapters/chatgpt.ts) and
[claude.ts](src/adapters/claude.ts). When a redesign breaks something, start there.

</details>

## Documents

| To | Read |
|---|---|
| know everything it reads, stores and sends | [Privacy](docs/PRIVACY.md) |
| understand how it works and why | [Design](docs/DESIGN.md) |
| teach the assistant to react | [The skill](docs/skill/slopchat-reactions.md) |
| have your own agent check the code | [Audit](AUDIT.md) |
| see whose emoji data is inside | [Licences](docs/LICENCES.md) · [Third-party notices](THIRD-PARTY-NOTICES) |

<p align="center"><img src="docs/assets/face-laugh.webp" width="96" alt=""></p>

<p align="center">
  <a href="README.md"><b>← Back to the short version</b></a><br>
  <a href="LICENSE">MIT</a> · <a href="https://datalos.dk/">Dataløs Studios</a>
</p>
