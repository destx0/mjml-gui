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
