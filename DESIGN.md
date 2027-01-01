# mahMail's design system

One vocabulary for the whole app: the editor and its docks (TypeScript, `src/ui/`) and the pages (Svelte, `src/ui/kit/`), in eight Looks, dark and light. Dark is the default. Everything works offline: fonts and icons are in the build, and nothing is fetched at runtime.

**Where things are**

| What | File |
| --- | --- |
| Tokens, roles, focus | `src/ui/designSystem.ts` (`DS_TOKENS`, `DS_LOOKS`, `dsTokens()`, `DS_CSS`) |
| Colours (`--mj-*`) of each theme | `src/ui/theme.ts`, `src/ui/themesData.ts` |
| The Looks: names, words, `--mj-*` sizes | `src/ui/looks.ts` (`LOOKS`) |
| The top bar | `src/ui/headerCss.ts`, `src/ui/kit/AppHeader.svelte` |
| Pages: utilities and components | `src/ui/kit/kit.css`, `src/ui/kit/*.svelte`, `src/lib/components/ui/*` |
| Icons | `src/icons/` |
| Artwork at the foot of Studio (scenes in the theme's colours; painted ones, downloaded) | `src/ui/footArt/`, `artwork/`, `tools/foot-art/` |

## Three layers

1. **Theme**: colours only (`--mj-bg`, `--mj-fg`, `--mj-accent`…). Every theme works with every Look.
2. **Look**: shape, depth, letters and density. It sets `--ds-*` and never names a colour of its own; it mixes the theme's.
3. **Component**: layout only (size, padding, order). It gets its paint from a role.

The role's CSS stands outside Tailwind's layers, so it wins over utilities. That is on purpose: a `bg-…` or `shadow-…` on a control does nothing. To paint one instance differently, set the token on it:

```svelte
<Button variant="primary" class={done && '[--ds-main:var(--mj-success)]'} />
```

## Surfaces

| Surface | Colour | Used for |
| --- | --- | --- |
| Chrome | `--mj-bg` (`bg-chrome`) | Top bar, rails, docks, status bar |
| Ground | `bg-ground` | What a page's work lies on |
| Canvas | `--mj-canvas` | Under an email or an image |
| Raised | `--mj-bg-2`, `--mj-bg-3` | Buttons, chips, key caps |
| Floating | `--ds-pop` | Menus, popovers, dialogs |

Parts are told apart by a hairline (`--mj-line`, `--mj-line-2`) or by space, not by boxes. Text is `--mj-fg`, `--mj-fg-2` (second lines, labels) or `--mj-fg-3` (hints, units). Readable text has a contrast of 4.5:1 or more; in a chosen row `--mj-fg-3` steps up to `--mj-fg-2` by itself.

Colour has a meaning: the accent is what is chosen, focused or the main action; danger, warn and success are states; `--mj-k-*` are kinds of things (an email, a component). It is never decoration.

## Type

| Size | Class | For |
| --- | --- | --- |
| 11 | `text-3xs` | Badges, key caps, section labels in Swiss Editorial |
| 12 | `text-2xs` | Docks, menus, second lines |
| 13 | `text-xs` | Pages, dialogs, controls |
| 14 | `text-md` | Reading text, dialog titles |
| 16 | `text-lg` | A part of a page, an empty state |
| 19 | `text-xl` | A page's title (`PageTitle`) |
| 24 | `text-2xl` | The Release log's chapters, Welcome |
| 40, 56 | `text-3xl`, `text-4xl` | The name of a major version in the Release log (narrow, wide) |

Nothing in between, and no `text-[…px]`. Weights are 400, 500 and 600; 700 only in Swiss Editorial. The Look's heading letters (`--ds-h-font`) are for h1 to h3 of a page. Labels and the top bar keep the interface's letters. Mono is for code, sizes and file names. Numbers that change or line up are `tabular`.

Bundled: Inter, IBM Plex Mono, Space Grotesk 700, Literata 600.

## The eight Looks

| Look | id | Character | Chosen, one of a few | Headings |
| --- | --- | --- | --- | --- |
| Classic | `classic` | Balanced, crisp hairlines | A filled key | Inter 600 |
| Studio Glass | `glass` | Translucent, a lit edge, blurred popovers | A lighter pane | Inter 600 |
| Tactile Studio | `tactile` | Raised keys, sunken fields | A raised key in a well | Inter 600 |
| Swiss Editorial | `swiss` | 0 px corners, 1.5 px lines, no fill | An accent underline | Space Grotesk 700 |
| Terminal Mono | `terminal` | Dense, all mono, outlines | An accent frame, accent text | IBM Plex Mono 600 |
| Blender Studio | `blender` | Tiled rounded areas, recessed resize seams, lit keys, dark value wells, joined bars | The accent, filled | Inter 600 |
| Linear Minimal | `linear` | Quiet hairlines, steps of a few percent | A faint fill | Inter 600 |
| Warm Paper | `paper` | Roomy, soft corners, warm shadows | A slip of paper | Literata 600 |

The last three are called Blender, Linear and Paper in the app.

### Sizes and corners (px)

| Token | Classic | Glass | Tactile | Swiss | Terminal | Blender | Linear | Paper |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `--ds-ctl` (a control) | 28 | 28 | 28 | 28 | 24 | 24 | 28 | 30 |
| `--ds-ctl-sm` | 24 | 24 | 24 | 24 | 24 | 24 | 24 | 26 |
| `--ds-ctl-lg` | 32 | 32 | 32 | 32 | 28 | 28 | 32 | 34 |
| `--ds-field-h` | 26 | 28 | 28 | 26 | 24 | 24 | 28 | 28 |
| `--ds-row` | 28 | 30 | 30 | 28 | 24 | 26 | 30 | 32 |
| `--ds-r-ctl` (controls, rows) | 5 | 9 | 7 | 0 | 1 | 4 | 6 | 8 |
| `--ds-r-in` (inside a control) | 3 | 6 | 5 | 0 | 1 | 3 | 4 | 6 |
| `--ds-r-pop` (menus) | 8 | 12 | 9 | 0 | 2 | 5 | 8 | 10 |
| `--ds-r-dialog` | 12 | 16 | 12 | 0 | 2 | 6 | 12 | 14 |
| `--ds-round` (chips, switches, swatches) | full | full | full | 0 | 1 | 4 | full | full |

### Paint

What each token is by default; `DS_LOOKS` has what a Look says differently.

| Group | Tokens |
| --- | --- |
| Button | `--ds-sheen`, `--ds-btn`, `--ds-btn-hover`, `--ds-btn-shadow`, `--ds-btn-press` |
| Main button | `--ds-main`, `--ds-main-hover`, `--ds-main-shadow` |
| Field | `--ds-field`, `--ds-field-hover`, `--ds-field-shadow`, `--ds-hint` |
| One of a few | `--ds-seg`, `--ds-seg-shadow`, `--ds-seg-pad`, `--ds-seg-gap`, `--ds-seg-r`, `--ds-seg-rule`, `--ds-seg-on`, `--ds-seg-on-ink`, `--ds-seg-on-shadow` |
| Row | `--ds-row-hover`, `--ds-row-on`, `--ds-row-on-ink`, `--ds-row-on-shadow` |
| Icon rail | `--ds-rail-on`, `--ds-rail-on-ink`, `--ds-rail-on-shadow` |
| Floating | `--ds-pop`, `--ds-pop-shadow`, `--ds-pop-filter`, `--ds-tip`, `--ds-tip-shadow` |
| Switch | `--ds-sw`, `--ds-sw-on`, `--ds-sw-shadow`, `--ds-sw-thumb`, `--ds-sw-thumb-on` |
| Heading | `--ds-h-font`, `--ds-h-weight`, `--ds-h-track` |
| Label | `--ds-label-size`, `--ds-label-case`, `--ds-label-track`, `--ds-label-weight` |
| Line, focus | `--ds-line-w`, `--ds-focus`, `--ds-focus-off` |
| Motion | `--ds-fast`, `--ds-mid`, `--ds-slow` |

Some of these are `none` in a Look, so write `[box-shadow:var(--ds-…)]`, not `shadow-(--ds-…)`.

## Roles

A new control says what it is; the Look does the rest.

| `data-ds` | On |
| --- | --- |
| `field` | The wrapper of a field with parts (an icon, a unit, chips). What is in it is bare |
| `seg` | A strip to choose one of a few in |
| `row` | A row to pick. Chosen: `aria-current`, `aria-selected`, `aria-checked` or `data-selected` |
| `option` | A card to pick |
| `label` | The name of a section |
| `pop`, `dialog` | What floats |
| `switch` | On or off |
| `clip` | A scroller that would cut a focus outline: outlines go inside |
| `bare` | The only field of its window |

The shadcn components have theirs from `data-slot` and `data-variant`.

## Pages

Every page is `AppHeader`, then `flex min-h-0` with a rail and a body.

| Component | What it settles |
| --- | --- |
| `AppHeader` | Left to right: wordmark, tabs or title, what the page says of itself, search (220), actions, close. The first tab is at the same place as in the editor. With tabs open the title is for screen readers only; `tabless` pages (Settings, Projects) keep it |
| `PageRail` | 240 for names (`nav`), 288 for controls (`tools`), 360 or 300 for lists (`list`) |
| `PageBody` | Scrolls; 32 above, 40 at the sides, 64 below |
| `PageTitle` | 19/600, h1 or h2 |
| `NavRow` | A place to go to; never wraps |
| `OptionCard` | A Look, an icon pack, a theme |
| `EmptyState` | A drawing, what it is, one line, one button |
| `Segmented`, `Select`, `SearchField`, `TextInput`, `Button`, `IconButton`, `Kbd` | The controls |

One main button a page. Explanations are tooltips (`title`), not paragraphs in panels.

## Focus

An outline and nothing else: `--ds-focus`, 2 px of the accent, on `:focus-visible`. No rings, no focus shadows: a Look's own shadow would hide them. A field with parts has it on the wrapper. In a scroller it goes inside (`data-ds="clip"`).

## Motion

150 ms for hover and state (`--ds-fast`), 180 for what opens (`--ds-mid`), 240 for what moves (`--ds-slow`). Ease out, no bounce. Nothing moves that didn't change. With `prefers-reduced-motion` all three are 0.

- **A button** goes down a little while it is pressed (`designSystem.ts`), in 40 ms. Not one that opens a menu: the menu hangs on it.
- **What opens by hand** unfolds (`mj-unfold`); what opens because something else was chosen is just there.
- **What is drawn for the first time** (a preview, an email) fades in with `mj-drawn`. Drawn again, it changes in place.

## Loading

Nothing blinks: what was on screen stays until the next thing is there, or its outline is.

- **A page** is opened through `coverPage(kind)` (`ui/pageCover.ts`): its real header at once, its outline if it takes longer. It is fetched before the click where one can tell (`canWarm`, `warm` in `core/warm.ts`): when the menu opens, or the pointer is on its tab or card.
- **The app itself** has its header in `index.html` (`ui/firstPaint.ts` keeps its colours and height for the next start).
- **An outline** is `.mj-bone` in `.mj-bones`: nothing for the first moment, then breathing slowly. As large as what comes. A spinner only inside the control that was pressed.
- **An empty screen** is for when it is known to be empty, never for while it is being looked up.

## Narrow windows

| Width | What changes |
| --- | --- |
| under 900 | Studio shows the code or the preview, not both |
| to 800 | The editor's bar is two rows; the status bars swipe sideways |
| under 760 | The PNG fixer's panes stand under each other |
| to 640 | In a header: the open tab and a button for the others; a page's search, and its actions if there are many (`actionsRow`), take a row each. A rail of places (`PageRail as="nav"`) is a row to swipe |
| under 600 | The editor's docks and Studio's files lie over the work, one at a time, and only once asked for |

What is opened there isn't kept: in a wider window everything is as it was left.

## Icons

Ten packs (`src/icons/packs.ts`). Each one draws every `UiIconName`, on a 24 grid, from the build.

| Pack | id | Character | Colour |
| --- | --- | --- | --- |
| Duotone | `duotone` | Strokes over a soft tint | The text's |
| Line | `line` | 1.5 px outlines | The text's |
| Solid | `solid` | Filled, with cutouts | The text's |
| Sharp | `sharp` | Square corners and ends | The text's |
| Colorful | `colorful` | Vivid shapes, as in iOS | Its own |
| Pastel Soft | `pastel` | A fine outline over a wash | Its own |
| Warm Pigment | `warm` | Earth colours under an ink line | Its own |
| App Squircle | `squircle` | White glyphs on coloured tiles; what only steers is a plain line | Its own |
| Studio Jewel | `jewel` | Cut stones, lit from the upper left | Its own |
| Cute (the default) | `cute` | Chunky candy shapes, some with a face; each plays a short scene when its control is pointed at | Its own |

The last six take their colours from `src/icons/colors.ts`, one set for dark and one for light. On a ground that is the accent (a main button, what is chosen in Blender) and in a disabled control they are drawn in the control's own ink; a new control with such a ground goes into `ON_ACCENT` there.

A pack is changed in place, without a reload, so an icon is always asked for by name: `<Icon name="folder" />` in Svelte, `uiIcon('folder')` elsewhere. Never paste an SVG into a component.

**A new icon** goes into every pack: `duotone.ts` first (it is the list of names), then `line.ts`, `solid.ts`, `sharp.ts`, `colorful.ts`, and once into `scenes.ts`, which Pastel, Warm, Squircle and Jewel draw with their own pens. If it is a thing or a tool, also into `TILES` of `squircle.ts`. For Cute it gets a scene in `cute/things.ts` or `cute/signs.ts`, on a 64 grid (`cute/pen.ts` says how): at least one part does what the thing does, and it ends as it began.

## Never

- A coloured bar down the left edge to show a state. Show it in the value, the row or the text.
- A box in a box. A field has one frame, a list has hairlines.
- A corner, shadow or size by hand: no `rounded-[…]`, `shadow-[…]`, `text-[…px]`.
- `focus-visible:ring-*`, or `outline: none` without the role that draws it on the wrapper.
- A colour in a component (`#fff`, `rgb(…)`), except to show the user a colour.
- `border-radius: 9999px` or `50%`. Round is `rounded-full` (`--ds-round`), and that is square in Swiss Editorial.
- A hairline and a shadow around the same thing.
- Serif or display letters under 14 px.
- A font, icon or script from another server.

## Adding a control

1. Look in `src/ui/kit/` first; most are there.
2. Use the native element and its ARIA state. The role reads that state, so don't add a class for it.
3. Give it its `data-ds`, and a height from `--ds-ctl`, `--ds-field-h` or `--ds-row`. Everything else is layout.
4. Write plain sizes (`height: 36px`, `px-3`). Settings → Appearance → Spacing scales them: `spaced()` around a stylesheet put in by script, the build for Svelte and Tailwind (`src/ui/spacing/scale.ts`). A row with two lines gets `min-height`, not `height`, so it can shrink without cutting its words.
4. If it needs paint no role has, add a token to `DS_TOKENS` with Classic's value, then say what each Look makes of it. Don't write `[data-mah-look="…"]` in a component.
5. Look at it in Swiss Editorial, Blender Studio and Warm Paper, dark and light, at 1280 × 552. Those three break the most.

## Adding a Look

1. `src/ui/looks.ts`: its id in `LookId`, an entry in `LOOKS`, and its `--mj-*` sizes and lines.
2. `src/ui/designSystem.ts`: only what differs from Classic in `DS_LOOKS`, and `light` where the light side needs something else. Mix the theme's colours; don't bring your own.
3. The top bar in `src/ui/headerCss.ts`, if its tabs are drawn differently.
4. `src/ui/themePicker/LookPicture.svelte`: `data-look-preview="<id>"` already draws the card from its tokens; add only what tokens can't say.
5. A new font: a woff2 in `fonts/` with its licence, under a family name of its own.
6. The tables above, then `npx vitest run tests/specs/kitSurfaces.test.ts`.

Settings, the theme window and the palette list `LOOKS` and `ICON_PACKS` themselves.
