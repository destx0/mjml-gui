# What the first runs show

Two goals: an [icon card](icon-card/README.md) in four ways, and a long
production letter with 33 conditions, built once by a beginner who saw only
pictures and plain words.

**Fixed in v1.42.0:** everything below, except what "Still open" lists. The
icon card, before and after (steps / effort; every check of the card passes now):

| | Expert | Knows some | Beginner | Wrong turn |
|---|---|---|---|---|
| Before | 11 / 30 | 14 / 33 | 14 / 39 | 27 / 67 |
| v1.42.0 | 9 / 27 | 10 / 29 | 13 / 39 | 22 / 60 |
| v1.43.0 | 9 / 26 | 10 / 28 | 11 / 34 | 18 / 50 |

The steps left out are ones the new defaults make needless. The letter was not
built again.

**Fixed in v1.43.0**, what was left:

- A new text in a card like Feature card lines up with what is in it. (Not Detach's fault: the card's space at the sides came from a class only its own example texts had.) And a drop on its head offers "Into the card".
- A new box dropped on a text beside a picture goes around the whole row; elsewhere that is one of the choices.
- A section's, box's or column's Align also places the buttons and narrower boxes and rows in it.
- While the pointer travels the email stands as it was; the preview comes when it slows down.

The letter took **1,024 steps**: 157 drags, 1,397 clicks, 516 keys. 163
properties set, 30 undos, 25 deletes, 132 corrections while dragging, 22 drops
that ended somewhere else than meant. About 300 steps were spent on conditions.
About 90 steps were the test tool's own trouble, not the editor's. It is one
run: counts of rare things are hints, not proof.

## Bugs (seen again in a fresh email)

1. **"2 cols" isn't equal** (3 and 4 are made the same way, not measured). Without a width each, the longest text takes the room: 548 / 52 instead of 300 / 300, in the export too.
2. **Padding shows 0 / 0 while a class draws 24.** Setting only the sides then writes `0px 16px`: the space above and below is gone.
3. **A new button says "Center" and stands left.** Clicking Center does nothing; Right, then Center does.
4. **Colours set on the email or a section don't reach its texts and links**: the stylesheet's own colour wins, and nothing says so.
5. **Four values in Corners become 0.** Typing `0 0 8px 8px` looks accepted.
6. **After Ctrl+D the original is selected, not the copy.** It is then edited by mistake, and copies come out in reverse order.

## Defaults people undo

| Added by itself | Times removed or changed | Suggested |
|---|---|---|
| Example text: conditions 13, columns, sections and boxes 6, starter email 3 | 22 | Conditions: **empty since v1.41.1**. The same for sections, boxes and columns |
| 16 or 24px below every text, also the last one in a box or column | 14 in the letter, 7 in the icon card | None below the last text of a box or column |
| Outer spacing has no field in Design, only a number on the canvas | 21 times needed | A Margin row, under Padding |
| Box padding 24 | 3 of 4 boxes | 16 |
| A new picture has no size | Nearly every picture, 11 times | Keep, but put Size right under Source |

## Conditions

- "is truthy", `==`, `&&` are programmer words. Plain: is true, is false, and, or. A first line starts as "is truthy", an added one as `==` and empty.
- Nesting can't be seen: flat grey bars, and several `#end` in a row that look the same. Wanted: a frame with an indent, and ends that say what they end.
- A dropped If sometimes goes around what is near instead of above it. That was the most expensive mistake.
- Conditions with a name ("Show when") are far quicker, 2 steps instead of 7 to 20, but were found at step 632: they are at the bottom of the panel, and not offered by If.

## Dragging

- The empty space next to a small picture never means "beside it".
- The preview pushes the target away before the pointer gets there: 132 corrections.
- An offer after a drop can lie over the next block one wants to click.
- Further than one screen: often the wrong place. (Partly the tool: check by hand.)
- "Into the last card" and "below the last card" are too close together.

## Order, from use

| Panel | Now | Suggested | Why |
|---|---|---|---|
| Elements, Content | Heading, Text, Button, Image | Text, Heading, Image, Button | Used 17, 13, 10, 3 times |
| Elements | Code comes after Layout | If and If / else before the column presets | 23 times, more than all column presets and boxes together |
| Image | Source, Alt text, Link, Size, Align | Source, Size, Align, Alt text, Link | Size came right after Source 12 times |
| Any block | Show when at the bottom, up to 580px below the edge | Right under the block's own section | Needed on many blocks, found late |
| Text | For new (under More) | Shown, as "Make new ones look like this" | Found by luck, then used for everything |
| Row | Gap only when the row is selected | Also on its columns | A click selects the column, never the row |

## Sections from basic elements, three rounds (v1.44 to v1.47)

A beginner (Sonnet, sees only pictures and a brief) builds one section of the letter at a time: banner, cards, footer. Only basic elements: no ready-made components. After each round the findings are fixed, then someone new builds the same. Effort = clicks + 2 × drags + keys + scrolls + corrections.

| Section | | Round 1 | Round 2 | Round 3 |
|---|---|---|---|---|
| Banner | steps / effort | 59 / 150 | 62 / 149 | 94 / 186 |
| Cards | steps / effort | 160 / 361 | 147 / 249 | 75 / 174 |
| Footer | steps / effort | 247 / 550 | 113 / 316 | 96 / 286 |
| All | steps / effort | 466 / 1061 | 322 / 714 | 265 / 646 |

All nine were finished; nobody was blocked for good. One person per cell, so small differences mean nothing. The runner got better between rounds too (it waits for scrolling, picks from lists), which is part of the gain. The banner's round 3 lost some 35 steps to guessing what the runner calls the corners button; it now says what the buttons are called. Built once more with everything fixed: 51 / 118.

| Found | Fixed in |
|---|---|
| Icons side by side spread over the whole row; no way to a row's margin, corners, border | 1.45 |
| Line height 1.5 became 1.5px; spacing numbers counted centring as margin | 1.45 |
| A new If came with `$condition` filled in, in a field without a name (70 steps) | 1.46 |
| "Show only if…" on a condition put a second one around it | 1.46 |
| A picture's size in Mobile changed Desktop | 1.46 |
| New links were blue on dark, their underline split into four properties | 1.46 |
| Corners at the bottom only: not found | 1.46 (a menu) |
| Preview stayed wide after Mobile was pressed | 1.47 |
| A picture wider than its column: full size on the canvas, shrunk in the email | 1.47 (the column gets as wide) |
| A column's width in Mobile changed Desktop | 1.47 |
| Space under the last text of an If when there is an Else | 1.47 |
| Line height stayed 24px at any text size | 1.47 (follows, unless set by hand) |
| Example content in a new email: deleted first by everyone (4 to 8 steps) | 1.48 (starts empty) |
| "Show when" offered only named conditions | 1.47 (also what the email already asks, and its opposite) |

Left open:

- A drop on the middle of a section goes to the block there, not to the end.
- Side by side on a phone, a picture of a fixed width takes most of the line: its phone size has to be set by hand (its column follows, since 1.47).
- Text style for the whole email (size, colour) isn't found; each kind of text is set once, then copied.
- A click on a row selects a column; the row is one step up.
- Which test case the preview shows is chosen in Data, looked for on the condition's label.
- The counts in the status bar aren't understood.

## The whole letter from basic elements, per device, three rounds (v1.49)

A new beginner (Sonnet) each time builds the whole letter: every text and condition, and its sizes and gaps for desktop, tablet and phone. Basic elements only. Found, fixed, next one. Sizes: every text the letter has a size for, measured on the canvas.

| | Round 1 (v1.48) | Round 2 (v1.49.0) | Round 3 (v1.49.1) |
|---|---|---|---|
| Steps | 1500 | 1627 | 1095 |
| Effort | 3466 | 3587 | 3217 |
| Text sizes right, desktop / tablet / phone | 97 / 97 / 97 of 102 | 98 / 97 / 98 of 98 | 98 / 98 / 98 of 98 |
| "Oops" in the diary | 36 | 28 | 28 |
| Steps with nothing to show | 66 | 49 | 45 |
| Not possible | banner on tablet | – | – |

One person per round, and the runner got better too (before round 3: false "wrong place" reports, long drags), so part of the gain is the tool's. Effort fell less than steps: the third dragged far more (186 drags, against 69 and 87).

| Found | Fixed in |
|---|---|
| Size and gaps per device were set text by text | 1.49.0 (Text styles, "All others", Side space) |
| Double click never opened a button's text | 1.49.0 |
| Nothing could differ on tablets only ("Hide on") | 1.49.0 |
| Paste did nothing once the original was deleted; no Cut | 1.49.0 |
| A box in a box jumped to the top with Alt+Down; bullets left their list | 1.49.0 |
| A coloured word was a block of its own: clicks, paste went to it | 1.49.1 |
| Dropped after the last `#end`: landed in the condition (the page scrolled at its end) | 1.49.2 |
| Space below of Text styles went under every bullet too | 1.49.2 |
| Stacked on desktop, side by side on tablets: only as two versions | 1.50 (a row's "Stack on", or dragging beside while on Tablet or Mobile) |
| A picture dropped at the right of a wide heading went under it | 1.50 |

Left open:

- Several blocks at once: no size, gap or colour for all of them. (Since v1.60: size, colour, spacing. Since v2.24: width and gap for different kinds together.)
- Conditions with "and" and "or" have no brackets. Building a long one took three tries (partly the runner: it can't tell several "and" or "is true" apart).
- Space below labels and values in cards and rows is still removed by hand.

## Conditions as code (v1.51)

The people who use mahMail know if and else: conditions are written as code everywhere (`#if`, `&&`, `!$x`), not in words as the beginner tests suggested. On the canvas they are brackets beside the email; their lines take no room in it.

Since v1.51.1: the preview reads `&&` before `||` as Java does (`javaOrder` in `velocity.ts`), and `#if($flag)` on a flag that is text in the data gets a warning with a fix (`textFlags.ts`). The letter of the last loop, conditions fixed that way, gives the same text as the original in Java for 224 of 224 members.

## Dragging in v2.24.0 (`npm run bench:drag`, 2027-01-02)

The 26 drags below were still right 122 of 156 times (78%) in v2.23.0, as in v1.51.1. The benchmark is a tool in the repo now (`tools/drag-bench/`), with 51 drags: also quick ones without a pause, from above and below, on a tablet and a phone, in nested cards, with auto-scroll, two blocks, a copy, and Escape. Six times each, 306 drags, a real mouse at 1280×552.

| | v2.23.0 | v2.24.0 | v2.24.0, aim points not used while fixing (`--seed 2500`) |
|---|---|---|---|
| Right on the first try | 73.9% | 99.7% | 97.7% |
| Combined by mistake | 6.2% | 0% | 0% |
| Target moved on the way, on average | 8.5px | 10.9px | 14.5px |
| Drop differs from what was shown | 0 | 0 | 0 |
| Undo isn't one step back | 0 | 0 | 0 |

What was wrong:

- A quick drop was lost when the button went up before the next frame: nothing had been shown yet. The old benchmark always paused, so it never saw this one.
- One line of text (18px) combined on all but the outer 5px. Above, on and below it are a third each now.
- The preview pushes a block away from under the pointer, and the place it was then meant nothing. It means that block now.
- Just under an `#end`, also where the section ends with it, was before it or outside the section.

- After auto-scroll the block's old place is out of sight, and putting it back while the pointer moved fast made all that shows jump.

Still wrong now and then, in quick drops mostly: a new box right between two sections, right after a long email scrolled to its end, and just under an `#end` above its section's padding. The target moves a little more than before: an answer changes after 3px of pointer now, not 6.

The number differs by a percent or two from run to run, and more on a busy computer. Scripted drags, not people, and small test emails.

## Dragging, before and after (benchmark, 2026-12-24)

v1.40.2 (just before the work on dragging) against v1.51.1: 26 drags, six times each with other aim points and pauses, the same ones for both. A real mouse at 1280×552, small test emails, 156 drags per version. Scored by the structure of the email only.

| | v1.40.2 | v1.51.1 |
|---|---|---|
| Right on the first try | 66 of 156 (42%) | 122 of 156 (78%) |
| Corrections per drag | 1.14 | 0.47 |
| The target moved while dragging, on average | 34px | 9px |
| Drags where it moved more than 8px | 118 | 45 |

Right on the first try, of 6:

| | Drag | v1.40.2 | v1.51.1 |
|---|---|---|---|
| **Lists** | all | **18 of 36 (50%)** | **27 of 36 (75%)** |
| | New text under a text | 4 | 4 |
| | New picture above a title | 0 | 5 |
| | New button under the last text of a section | 0 | 4 |
| | Move a text up two places | 5 | 5 |
| | Move a text down two places | 4 | 4 |
| | Move a text to another section | 5 | 5 |
| **Side by side** | all | **5 of 30 (17%)** | **28 of 30 (93%)** |
| | New text beside a small picture | 0 | 6 |
| | New picture right of a title | 0 | 6 |
| | New picture left of a text | 4 | 6 |
| | Move a picture right of a text | 0 | 6 |
| | New icon beside a picture | 1 | 4 |
| **Cards and columns** | all | **22 of 42 (52%)** | **33 of 42 (79%)** |
| | New text into a card, under its texts | 0 | 5 |
| | New text into a card, on top | 6 | 6 |
| | New text below a card, not in it | 0 | 6 |
| | Move a picture into a card | 4 | 4 |
| | Move a text out of a card | 4 | 4 |
| | New text into the second column | 4 | 4 |
| | New text below the columns | 4 | 4 |
| **Conditions** | all | **15 of 42 (36%)** | **28 of 42 (67%)** |
| | New text into the `#if` | 0 | 5 |
| | New text into the `#else` | 0 | 5 |
| | New text after `#end` | 0 | 4 |
| | New text after an `#end` at the very end | 1 | 1 |
| | Move the whole `#if … #end` up | 6 | 5 |
| | Move the whole `#if … #end` down | 3 | 3 |
| | Move a text into the `#if` | 5 | 5 |
| **Sections** | all | **6 of 6 (100%)** | **6 of 6 (100%)** |
| | New section between two sections | 6 | 6 |

Of the drags that differ, 58 are right only now and 2 were only before.

Still wrong in v1.51.1 (34):

- 24: resting on the lower or upper part of a text combines (a card, one text) instead of placing below or above.
- 5: below an `#end` at the very end of a section lands outside the section (v1.40.2: also 5 of 6).
- 3: moving a whole `#if` down does nothing.
- 2: an icon beside a picture lands on its other side or above it at first.

Scripted drags, not people. How often it came right after correcting isn't given: once two texts had become one, the script had nothing left to aim at, so corrections are a little too low for both.
