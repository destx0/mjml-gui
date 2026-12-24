# UX runner

Builds emails in the real app with a real mouse in a hidden Chromium, from JSON
steps, and keeps a diary: what each step took, what it changed, where the
element or property was in its panel, and what went wrong. It never writes code
or sets a value behind the app's back; the one exception is the list of a
native select, which a hidden browser can't open.

    npm run ux -- run tools/ux/goals/icon-card      # every way of a goal, then compared
    npm run ux -- live                              # step by step, over HTTP

It uses the app on `http://127.0.0.1:24817` in a throwaway profile (`--app` for
another copy), at the size of a 13-inch screen. `CHROME` sets the browser.

A goal is a folder: `goal.json` (what counts as done) and one file per way of
building it. Results go to `docs/ux/<goal>/`.

| Step | Does |
|---|---|
| `drop` | `block` (from Elements) or `from` (in the email; `selected`: by its handle), `target`, `at`: before, after, on, left, right, next to; `pick`: one of the offers |
| `select` `text` | a block of the email; new words for it |
| `mark` | `target`, `words`: marks them in a text, for the text toolbar |
| `click` `fill` | any `button` in sight; any `input` in sight and its `value` |
| `set` | `field` by its label in Design, `value`, `part` when it has several, `section` |
| `space` | `side`, `kind`, `value`: a spacing number on the canvas |
| `menu` | `target`, `item`: right-click, `A > B` for a submenu |
| `choose` `key` `undo` | an offer after a drop; a shortcut; Ctrl+Z |
| `blocked` | `wanted`: something the app has no way for |

`live` is for a person or an agent that decides as it goes: `step '{…}'`, `see`,
`elements`, `shot <file>`, `whole <file>`, `measure <file>` and `end` talk to it.
They never show the email's code. `measure` writes the size and the space above of
every text and picture on Desktop, Tablet and Mobile. Devices are switched as a
person does: `click` Tablet or Mobile.

Blocks are named by their first words, or kind and number: `image`, `box 2`,
`last text`. When the preview of a drag shows another place than was meant, the
mouse goes on to where the block is now, up to 3 times: a correction.
Effort = clicks + 2 × drags + keys + scrolls + corrections.
