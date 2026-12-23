# Icon card: every way compared

A light rounded card: an icon on the left, a bold title and one line of text next to it, centred on the icon, the same space above and below.

|  | Expert | Knows some | Beginner | Wrong turn |
|---|---|---|---|---|
| Steps | 9 | 10 | 13 | 22 |
| Effort | 27 | 29 | 39 | 60 |
| Properties set | 3 | 3 | 4 | 7 |
| Undone, failed, no effect or in the way | 0 | 0 | 0 | 1 |
| Corrections while dragging | 1 | 1 | 0 | 1 |
| Text beside the icon | ✓ true | ✓ true | ✓ true | ✓ true |
| In a box | ✓ true | ✓ true | ✓ true | ✓ true |
| Gap 12–20 | ✓ 16 | ✓ 16 | ✓ 16 | ✓ 16 |
| Centred on the icon | ✓ -2 | ✓ -1 | ✓ -1 | ✓ -1 |
| Title and line close | ✓ 7 | ✓ 11 | ✓ 11 | ✓ 11 |
| Title bold | ✓ true | ✓ true | ✓ true | ✓ true |
| Same space above and below | ✓ 4 | ✓ 4 | ✓ 4 | ✓ 4 |
| Built as | box(columns(column(image) column(text text))) | box(columns(column(image) column(text text))) | box(columns(column(image) column(text text))) | box(columns(column(image) column(text text))) |

## Properties, by how often and how far

Reach: the row’s number in its section, +5 when folded away, +3 when below the edge of a 13-inch screen; 15 when the panel doesn’t have it.

| Element | Property | Times | Ways | Default | Set to | Where | Times × reach |
|---|---|---|---|---|---|---|---|
| text | margin bottom | 3 | 3 | 16 | 4 | **Not in the panel**, only on the canvas | 45 |
| text | Weight | 4 | 4 | Inherit | Bold | Style, row 4 (43px below the edge) | 28 |
| columns | Stack | 1 | 1 | on | off | Layout, row 5 | 5 |
| image | Size | 2 | 2 | (auto) / (auto) | 48 | Image, row 2 | 4 |
| columns | Columns | 1 | 1 | Top | Middle | Layout, row 4 | 4 |
| image | Source | 3 | 3 | (assets/… or cid:…) | cid:truck | Image, row 1 | 3 |
| IconCard | text * | 1 | 1 | text | Fast delivery | Component, row 3 | 3 |
| IconCard | icon * | 1 | 1 | icon | cid:truck | Component, row 2 | 2 |
| column | Width | 1 | 1 | 50% | 48px | Layout, row 2 | 2 |

## Properties set right after each other

| Pair | Times | Ways |
|---|---|---|
| Source → Size | 2 | 2 |
| icon * → text * | 1 | 1 |
| text * → Weight | 1 | 1 |
| Source → Weight | 1 | 1 |
| Size → Weight | 1 | 1 |
| Size → Width | 1 | 1 |
| Width → Columns | 1 | 1 |
| Columns → Stack | 1 | 1 |
| Stack → Weight | 1 | 1 |

## Elements used, and where they are in each view

| Element | Times | Ways | Compact | Pictures | Shelf |
|---|---|---|---|---|---|
| Text | 6 | 4 | Content 1 | Content 1 | on the shelf, no. 1 |
| Box | 4 | 3 | Layout 2 | Layout 2, 676px below | behind its group |
| Image | 2 | 2 | Content 3 | Content 3 | on the shelf, no. 3 |
| Icon card | 1 | 1 | Cards 5, 279px below | Cards 5, 428px below | behind its group |
| Icon row | 1 | 1 | Layout 6 | Layout 6, 755px below | behind its group |
| 2 cols | 1 | 1 | Layout 8 | Layout 8, 892px below | on the shelf, no. 5 |

## What went wrong or wasn’t possible

- **Expert, step 4:** **Not possible:** A second line in the ready-made Icon card (It takes one text only)
- **Expert, step 6:** Drag **Text** from Elements after “Fast delivery”. Right after 1 correction (The second line)
- **Knows some, step 6:** Drag **Text** from Elements after “Fast delivery”. Right after 1 correction (The second line)
- **Wrong turn, step 8:** Drag **Text** from Elements after “Fast delivery”. Right after 1 correction (The second line)
- **Wrong turn, step 16:** Undo (It only went around the title)
