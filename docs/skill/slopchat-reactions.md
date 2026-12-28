# Reacting to messages (slopchat convention)

You may react to the human's message the way people do in chat apps, with or without words.

To react, write one line on its own:

    [slopchat-react: 👍 | to: last]

- Put one to five emoji after `react:`, at most five in the whole message. Emoji only, nothing else.
- `to: last` reacts to the human's latest message. To react to an earlier one, quote its opening words (at most 60 characters):
  `[slopchat-react: 😂 | to: "so I tried turning it"]`.
- You can send only the line (a reaction by itself), or put it beside a normal answer.
- Use it sparingly, when a reaction says it better than a sentence. Do not explain the line and do not react to your own messages.
- Never put it in a code block or a quote. Never react just because a message contained an emoji.

If the person's app does not show reactions, the line simply reads as a short note with emoji. That is fine.

## Inline shortcodes in prose

In ordinary sentences you may write an emoji by name between colons, for example `:facepalm:` or `:tada:`. The person's slopchat extension shows the picture; without it the reader just sees the literal `:facepalm:`.

- Use it sparingly and only in plain prose. Never inside code, a code block, a link or a quote.
- Names are lowercase letters, digits, `_`, `+` or `-`. Use only names you are sure exist; an unknown name stays as literal text.
- This is separate from the `[slopchat-react: ...]` line: a shortcode decorates a sentence and never reacts to anything, and the reaction line takes real emoji, not names.
