<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.webp">
  <img width="100%" src="docs/assets/hero-light.webp" alt="Dataløs Studios · Slopchat: emoji reactions for AI chat. A smiling pink cushion on a ruff of balloons, among hearts, stars and small round faces.">
</picture>

<h3 align="center">Emoji reactions for ChatGPT and Claude, because sometimes a whole sentence is more than the reply deserves.</h3>

<p align="center">
  <a href="#install-from-source">Install</a> &nbsp; · &nbsp;
  <a href="#what-is-sent">What is sent</a> &nbsp; · &nbsp;
  <a href="#where-it-works">Where it works</a> &nbsp; · &nbsp;
  <a href="ADVANCED.md"><b>Advanced: the whole conversation →</b></a>
</p>

<p><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/trio-dark.webp">
  <img width="100%" src="docs/assets/trio-light.webp" alt="Three things to do: react, get reacted to, and drop one in your draft.">
</picture></p>

- **React to a reply:** click or tap **React** (or Tab to it and press Enter or Space), pick an emoji, get a badge.
- **Get reacted to:** [teach the assistant](docs/skill/slopchat-reactions.md) by pasting that file into a chat or your custom instructions.
- **Drop an emoji into your draft:** Ctrl+; (⌘+; on Mac) or the button by the message box. Bring your own emoji in the settings.

<p align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/flow-dark.png">
  <img alt="A chat with the assistant’s 😂 on your message, your 🎉 on its reply, and the emoji picker open after a click on React" src="docs/assets/flow-light.png" width="700">
</picture></p>

<p align="center"><sub>The real extension on a local stand-in page with a made-up chat.</sub></p>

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

## What is sent

A reaction is one ordinary chat message, typed into the site’s message box and sent with the site’s own Send button. It holds
a short marker and the emoji (for a custom one, its name), plus, only for an earlier reply, up to 60 characters of its
opening words. [Everything read, stored and sent](docs/PRIVACY.md).

## Where it works

| | On the real site | Automated tests |
| --- | --- | --- |
| ChatGPT | Tested, works | Pass on a local stand-in page |
| Claude | Tested, works | Pass on a local stand-in page |

No phones. A redesign of ChatGPT or Claude can break it. [All the limits](ADVANCED.md#what-it-cannot-do)

## Read on

<p align="center"><a href="ADVANCED.md"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/assistant-dark.webp">
  <img src="docs/assets/assistant-light.webp" width="560" alt="Two cushions in conversation. One laughs, and a starry-eyed face has landed on its speech bubble.">
</picture></a></p>

<p align="center"><a href="ADVANCED.md"><b>Advanced Slopchat, the whole conversation →</b></a><br>How a reaction travels, when it is refused, what is stored, what it cannot do, and how it is tested.</p>

---

<p align="center"><img src="docs/assets/face-love.webp" width="64" alt=""></p>
<p align="center"><strong>Slopchat</strong> &nbsp;·&nbsp; <a href="https://datalos.dk/">Dataløs Studios</a> &nbsp;·&nbsp; <a href="LICENSE">MIT</a> &nbsp;·&nbsp; <a href="https://slopchat.datalos.dk/">Website</a></p>
