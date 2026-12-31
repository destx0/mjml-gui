# Autonomous runs — progress & decisions

Scope (agreed 2026-10-07): make `mj-icon-text` fully editable from the UI, and a
consistent SVG icon set for the editor UI (block thumbnails, categories).

## Done
- [x] `mj-icon-text`: grouped traits with section icons, Asset Manager image
      picker, inline canvas editing, layout/typography/card/link options,
      MJML round-trip via a meta comment.
- [x] Editor UI icons: a consistent two-tone 48px SVG thumbnail set for every
      block (`src/blockIcons.ts`), blocks grouped into categories (Layout,
      Content, Cards, Navigation & social, Interactive, Advanced), and two card
      presets: *Icon text (right)* and *Feature card* (icon on top, tinted
      rounded card).

## Decisions (review these)
- **Round-trip format**: export is `<!-- mj-icon-text {json} -->` followed by
  the standard `<mj-section>`. The comment also ends up in compiled HTML
  (MJML keeps comments). Alternative would be a `css-class` marker, but that
  leaks into HTML classes and can't carry the settings.
- **No empty-string attribute values** on `mj-icon-text`: the core mirrors
  attributes into an inline style string that drops empty values, and that
  mismatch made `addAttributes` re-apply stale values (edits silently lost).
  The component drops empty values in `setAttributes` (absent == empty).
- **Icon position "top"**: image is `display:inline-block` with fixed px width
  so `align` on the cell centers it (Outlook-safe; no `margin:auto`).
- **Shape** select offers Square / Rounded (8px) / Circle (50%); any other value
  can still be set via code.
- **Font list**: web-safe stacks only (Arial, Helvetica, Verdana, Tahoma,
  Trebuchet, Georgia, Times, Courier).
- **Inline editing is plain text** (no bold/links inside), because the values
  live in attributes. Whitespace is collapsed; Enter commits.
- **Categories**: blocks are added sorted by category because the block panel
  ignores category `order` and creates sections in insertion order. A
  non-empty `grapesjs-mjml.category` translation still forces the old single
  flat list (back-compat). *Advanced* (Raw) starts collapsed.
- **Presets are blocks, not new components**: *Icon text (right)* and
  *Feature card* drop an `mj-icon-text` with preset attributes, so everything
  stays editable with the same settings.
- Only `en` has labels for the new categories/presets; other locales fall back
  to English.
- Demo `index.html` now seeds the Asset Manager with a few placeholder images.

## Known / pre-existing
- `npm run lint` fails on every `.ts` file (ESLint has no TypeScript parser
  configured). Not changed.


---

# Run 2 (2026-10-08): composable icon card + top bar

Agreed: replace the opaque `mj-icon-text` with a card made of real components
(title/description are `mj-text`, icon is `mj-image`, more can be dropped in),
remove `mj-icon-text` entirely, then redesign the top bar device switcher and
make it the only device switch.

## Done
- [x] `mj-icon-card` (section with `css-class="icon-card"`): card layout traits
      (icon left/right/top, size, gap, align, stack on mobile) that restructure
      the real children; blocks *Icon card*, *Icon card (right)*, *Feature card*.
- [x] `mj-icon-text` removed (component, blocks, tests, locale keys, demo).
- [x] Top bar redesign (`src/deviceBar.ts`): segmented Mobile/Tablet/Desktop
      control with sliding highlight + override dots, width chip (type, ↑/↓,
      presets menu), breakpoints popover; it's now the only device switch (the
      right panel keeps a slim "editing tier" banner). New stroke icon set for
      every top-bar/panel button with one shared hover/active style.

## Decisions (review these)
- ~~Percent column widths~~ → **fixed icon size per breakpoint** (user
  feedback 2026-10-08: the icon must not scale). px MJML columns overflow
  between MJML's breakpoint and the body width, so the columns keep a `%`
  width (rounded *up*, matching the Mobile size) as the no-`<style>` fallback,
  and generated rules (`.icon-card--M-T-D .icon-card-icon { width: Npx }`,
  body `calc(100% - Npx)`) pin the icon column per breakpoint. Verified in the
  exported HTML at 360/700/900px: 40px/40px/60px icon, text fills the rest.
  Depends on `calc()` + head `<style>` support (Apple Mail, Gmail, Outlook.com,
  …); Outlook desktop shows the Mobile layout (mobile-first, like all
  responsive styles).
- **Icon sizes live on the icon image** (its width + Tablet/Desktop width
  overrides), so changing the image's width per breakpoint in the Style
  Manager and the card's *Icon size* fields stay in sync.
- New responsive hook: `ctrl.addCssProvider()` lets components add per-tier
  rules (Mobile = no media query) to the export `<mj-style>` and the canvas
  preview.
- **Layout is derived, not stored**: the icon column is the narrowest column;
  "top" = a single column whose first child is an `mj-image`. Hand-written
  MJML with the marker class is recognised.
- The marker `icon-card` class appears in the HTML (harmless; MJML can't carry
  custom attributes).
- **Core fix — `padding` shorthand vs default longhands**: components merged
  their type's default `padding-*` longhands into the attributes, and since
  MJML lets longhands win, `<mj-image padding="0">` previewed with 25px sides
  (and mj-text was indented). Defaults are no longer merged when the source
  sets `padding`. Affects every MJML component's canvas preview (export was
  already right).
- **Core fix — stale `style` on `addAttributes`**: `addAttributes` merges in a
  `style` string serialized from the previous values and the core parsed it
  back, reverting the update in some flows. MJML components now drop the
  `style` key in `setAttributes` (generalises run 1's local fix).
- **Device bar highlight follows the canvas width**, not the last clicked
  button: a custom width (typed, preset, dragged) lights up the tier it falls
  in. The separate "Custom" device button is gone (the width chip covers it);
  the `set-device-*` commands still exist for programmatic use.
- **Presets**: 320 / 375 / 414 / 600 (email width) / 768 / 1024 / 1280.
- **Responsive top bar**: labels hide below 1180px window width, chip icon and
  unit below 820px.
- Core panel buttons (outline, preview, fullscreen, style, settings, layers,
  blocks) are re-skinned; their `fa` classes are cleared or both icons show.
- Old `panels.buttons.desktop/tablet/mobile/custom` locale strings are now
  unused (left in place in all locales).
- Removed the now-unused `mj-image-picker` trait (mj-image already opens the
  Asset Manager on double-click) and unused UI icons.

---

# Run 3 (2026-12-06): local-first workspace

Agreed: projects on disk without a server, a component library, presets and
git versioning; Chromium only; "Open in VS Code" in the header.

## Done
- [x] Workspace folder (File System Access) or browser storage (OPFS); one git
      repo per project (isomorphic-git), plus `_library` (its own repo) for
      shared components and presets.
- [x] Projects screen (thumbnails, rename/duplicate/delete, settings), left
      panel Emails/Components, top bar branch menu + Save version (⌘S) + Open
      in VS Code, right panel Design | History (preview, compare visual/code,
      restore, discard).
- [x] Branches: create, switch, merge (per-file Keep mine / Take theirs),
      delete.
- [x] Linked components (`<mj-component ref>`): create from the selection
      (⌥⌘K), edit main component (double-click or Design), detach, Insert
      categories Components / Library, Add to library.
- [x] Presets (`mj-class`): apply, save element style as preset, detach,
      manage; Library presets are copied into the project on use.
- [x] Project images in `assets/`, uploaded through the asset manager.
- [x] Picks up edits made outside (VS Code, git CLI) when the window regains
      focus.

## Decisions (review these)
- **Versions are manual only.** Edits autosave to the folder (600 ms); a
  version is a commit made with Save version. No auto or safety commits.
- **Restore leaves changes uncommitted.** Restoring writes that version's files
  and shows them as unsaved changes; Save version keeps it. Nothing is lost.
- **Branch switch/merge need a clean folder**: you're asked to Save version or
  Discard first.
- **Merge conflicts are per file**, not per line: both-sides-changed files get
  Keep mine / Take theirs; everything else merges normally (diff3).
- **Library is copy-on-use.** Dropping a Library component or applying a
  Library preset copies it into the project, so each project folder stands on
  its own (and builds without the library). Add to library copies the other
  way and overwrites after confirmation.
- **Component file format**: a normal MJML document per component in
  `components/<Name>.mjml`. Content-level components (inside a column) are
  wrapped in `<mj-section css-class="mjcmp-content">`; section-level ones are
  the body's sections. References are `<mj-component ref="Name">`, expanded
  before MJML compiles (canvas and export).
- **Presets** live in `presets.mjml` as `<mj-class>` and are injected first in
  `<mj-attributes>` on every compile, so an element's own attributes win.
  Saving a preset moves the element's style into it (the element then uses
  the preset).
- **Open in VS Code** uses `vscode://file/<path>`. Browsers don't expose a
  picked folder's real path, so the app asks for it once per workspace (stored
  in IndexedDB, editable in Settings). Not available for browser storage.
- **No remotes in the app.** Push and pull with the git CLI; the app notices
  file changes on focus.
- The workspace is a separate plugin (`src/workspace`, id
  `grapesjs-mjml-workspace`); the editor plugin works without it and only shows
  preset/component controls when the workspace provides library actions.

## Known
- ~~The Design panel's fields show an element's own values only~~ — fixed in
  Run 6: preset / text style values show as inherited ("From “name”").
- The code diff in Compare loads Monaco from the CDN (needs network once).
- `tests/specs/table-raw.test.ts` reads a fixture from `/tmp` that isn't in the
  repo (pre-existing).

---

# Run 4 (2026-12-06/07): Velocity / Marketo templating

Agreed: Velocity can appear anywhere (text, attributes, and directives around
sections and rows); the canvas shows directives as markers and has a "Preview
with data" toggle; the emails run on Marketo; languages are pluggable.

## Done
- [x] `src/templating`: `TemplateLanguage` interface + registry; Velocity
      (lexer, describe, render via velocityjs, variables, snippets) with
      Marketo `{{ns.Field:default=x}}` tokens. Option `templateLanguage`
      (default `'velocity'`, `false` turns it off).
- [x] Import/export without loss: directives between elements become
      `mj-tpl` markers; export restores them and un-escapes template code.
- [x] Canvas markers (colored by block, block outline on select), Design
      panel editing, "Show only if… / Repeat for each…", Logic blocks.
- [x] Inline `$vars` / `{{tokens}}` / directives tinted on the canvas and in
      the MJML code view.
- [x] Preview with data (live, JSON beside it, saved as
      `emails/<Name>.data.json`).

## Decisions (review these)
- **Directives between elements are stored as `<mj-raw>`**:
  `<mj-raw>#if($x)</mj-raw>` before a section. MJML drops bare text between
  elements, so this is also what makes the compiled HTML carry the directive
  at that spot. Bare directives in imported files are converted on load; the
  saved file then uses `<mj-raw>`.
- **Code before `<mjml>`** (e.g. `#set` at the top of a .vm file) becomes
  `<mj-raw position="file-start">` directly under `<mjml>` (MJML prints it
  before the doctype). In the editor it shows at the top of the body.
- **Escaping**: GrapesJS HTML-escapes text and attributes; inside template
  constructs only, `&amp; &lt; &gt; &quot;` are turned back. Inside an
  attribute value a `"` in template code becomes `'` (Velocity accepts
  both) so the attribute stays valid.
- **What counts as Velocity**: `#if/#elseif/#else/#end/#foreach/#set/
  #macro/#parse/#include/#evaluate/#define/#stop/#break`, `#name(…)` macro
  calls, `##`/`#* *#` comments, `#[[ ]]#`, `$ref`/`${ref}`/`$!ref` with
  properties, methods and indexes. `#fff`, `href="#top"`, `$5` stay text.
  Identifiers don't include `-` (Velocity 2 rule) so "$name-based" reads
  `$name`.
- **Preview renders the compiled HTML** (like Marketo, which runs Velocity
  on the email's HTML), then Marketo tokens. `{{system.*}}` tokens get
  placeholder links unless the data sets them.
- **Sample data is a file next to the email** and is versioned with it.
  It's generated from the template's variables until you edit it.
- **Not supported**: directives *inside a tag* (`<mj-section #if(...)
  css-class="a" #end>`) — the HTML parser can't keep them. Template code in
  attribute values and text is fine.

## Known
- Design fields that hold template code (e.g. `width="$w"`) show the raw
  value; the canvas can't lay out an unknown width.
- The canvas compiles per element, so `#if` markers don't hide anything on
  the canvas; use Preview with data to see a branch.

# Run 5 (2026-12-07): UX audit fixes, mahMail
Audit of the editor for "Marketo emails with Velocity" (17 findings), then
fixed. Branch `fix/ux-audit`.

## Done
- [x] Velocity tokens readable on dark sections; quieter canvas markers
      (keyword chip + hairline, "end if" labels, unmatched `#if`/`#end`
      flagged), nesting indent in Layers. No colored left stripes anywhere
      (user found them ugly): overrides show in the value's color instead.
- [x] Inbox settings with nothing selected: title, preview text (with
      length hint), default font. `mj-title`/`mj-preview` no longer render
      on the canvas. Canvas loads the email's fonts and `mj-attributes`.
- [x] Renamed to **mahMail**; plain wordmark in the top bar (goes to all
      projects). Labelled Save, "Test data" button, a More menu (outlines,
      fullscreen, theme, import) so the bar fits at 1280px.
- [x] Insert: Layout / Content / Cards / Navigation / Logic / Advanced
      (group, menu link, social icon, accordion, carousel; the last two
      note limited client support).
- [x] Export: checks first (unmatched directives, Marketo tokens without a
      default, links to nowhere, images without alt, no preview text),
      Copy HTML, project images as `cid:`, `.eml` embeds them.
- [x] Import adds a new email (file, paste, drag onto Emails); never
      replaces the open one. Plugin-only import asks before replacing.
- [x] Esc closes modals; Insert token in the text toolbar; Layers show a
      content summary; Design panel drops Id/Title and other noise.
- [x] Test data scenarios (tabs over the JSON), saved in the same
      `.data.json`.

## Decisions (review these)
- **Mobile-first kept**, with a guardrail: overrides show a warning that
  Outlook desktop ignores them, plus "Edit base styles" / "Clear
  overrides". **Still opens on base styles (320px), not 600px**: 600px is
  in the Tablet tier, so first edits would become overrides Outlook drops.
- **Images export as `cid:`** in HTML (checks say to upload and replace for
  pasting elsewhere); the `.eml` is multipart/related with the images.
- **Import never overwrites**: it always creates a new email, named from
  the file or `<mj-title>`.
- **Marketo specifics left alone** (no `mktoName` editable regions, no
  module mapping): export stays faithful to the MJML.
- **Brand is a text wordmark**, no icon (user preference).
- **Scenarios storage**: one scenario saves as a plain object (old files
  load as "Default"); several save as `{ "$active", "$scenarios" }`.
- Tokens inserted from the picker for lead fields always carry
  `:default=` (empty default for fields without an obvious one).

## Known
- **Help text lives in tooltips** (user request): panels carry no
  explanatory paragraphs. One app tooltip (`src/ui/tooltip.ts`) styles
  every `title` (shows after 450ms, instantly when moving between controls,
  also on keyboard focus). Tier strip is two lines; empty Presets and
  Components say nothing; export checks are short facts with the reason on
  hover; dialog hints and toasts cut to one short line.
- **CodeMirror removed**: the Monaco code dock is the only code view
  (Code and Export MJML open it); Import is a plain themed text box.
- **Whole-UI polish**: light theme is Everforest Light (tokens, tooltip,
  Monaco `mjml-light`); themed focus rings, selection and caret; canvas
  frame inset 20px; traits match Design fields; layers root stays open;
  preview mode keeps the top bar, hides template markers and highlights,
  Esc exits; dirty Save is accent-tinted; projects empty state is a
  "New project" tile.
- **Architecture audit (2026-12-07)**: fixed the verified data-loss,
  security and correctness bugs (3 commits), plus the follow-up items:
  - Fork SCSS (`libs/grapesjs-core/src/styles/scss/main.scss`) is compiled
    via `tools/scss-loader.js` and injected by `dev/styles.ts`; the unpkg
    CDN stylesheet link is gone from `index.html`.
  - Standalone production app build (`npm run build:app` → `dist-app/`) via
    `tools/build-app.js` sharing aliases/SCSS loader with `webpack.config.js`.
  - ESLint now parses and checks TypeScript (`@typescript-eslint/parser` +
    `eslint --ext .ts,.tsx,.js src dev`).
  - Editor state (`library/context`, `templating`, `exportFiles`,
    `inspector/template`) moved from module globals to per-editor `WeakMap`
    state (with backwards-compatible fallback for standalone calls).
  - Home thumbnails and History previews pass an explicit `library` option
    to `mjml-code-to-html`, so they no longer pick up the open project's
    presets or document attributes.
  - Template syntax pre-check (`hasSyntax` / `VELOCITY_SYNTAX_RE` +
    `gapMarkers`) ignores hex colors, anchors, HTML entities and prices.
  Left as decisions, not bugs: mobile-first tiers (user choice, Outlook
  guardrails), `cid:` in HTML exports (user choice), ⌘S scoped by focus
  (dock applies, else Save version), `&quot;`→`'` in template attributes.


---

# Run 6 (2026-12-07): text styles + self-hosted fonts
Asked: a shared style system, typography first — named classes with font,
size, weight, line height, letter spacing, color, with Mobile / Tablet /
Desktop values; install Hurme and Mulish (as used on nestpensions.org.uk).

## Done
- [x] **Text styles** = presets with `kind: text`. Mobile values are the
      `mj-class` attributes (inlined, Outlook sees them); Tablet/Desktop
      values are `min-width` media queries on a `mah-<name>` class (the
      `mj-class` carries `css-class="mah-<name>"`). Stored in
      `presets.mjml`; kinds + tier values in a JSON comment in its
      `<mj-style>` (`mahmail:presets`).
- [x] Design panel: **Text style** picker at the top of Typography (project
      + Library styles, edit, "New text style from this…"); fields show the
      style's values as inherited. Nothing selected: **Text styles** list
      (previews in their font; Library ones add to the project on click).
      Editor dialog with Mobile/Tablet/Desktop tabs and a live preview.
- [x] Generic Preset section no longer lists text styles (no duplicates).
- [x] **Starter set** in the shared Library: heading-1/2/3 (Hurme bold,
      Nest navy #28465f), body/small (Mulish, #3c3c3c), button. Seeded when
      the Library is created, or once for a Library whose presets file has
      no meta block yet.
- [x] **Web fonts** (`webFonts` plugin option, `src/webFonts.ts`): files in
      `fonts/`, listed first in font pickers, loaded in the UI and canvas,
      and **embedded in exported HTML as `data:` URLs** — only families
      that come first in a stack, only the weights used (+ bold when the
      email has bold text), wrapped in `<!--[if !mso]>`.
- [x] Fixed: concurrent first use of the Library could create it twice
      and fail (session now shares one open promise).

## Decisions (review these)
- **Own value beats style on every device.** A style's Tablet/Desktop rule
  would beat an element's own inline value, so the element gets derived
  overrides (own value repeated per tier). They're CSS only, not saved as
  the element's overrides.
- **Applying a text style clears the element's own typography** for what
  the style sets (Figma-like); editing afterwards overrides it there.
- **Names are fixed** once created (elements refer to them by name);
  deleting removes the name from the open email only.
- Shared rules are emitted before per-element overrides (same specificity,
  so element overrides win).
- **Fonts are subset to Latin** (≈10 KB Mulish, ≈21 KB Hurme per weight).
  Mulish is instanced from the variable font at 400/700.
- **Hurme is commercial** (Nest's web licence): `fonts/hurme/` is git-ignored
  (the repo is public); `npm run build:app` copies it into `dist-app/`.
  Check the licence covers email before sending widely.

## Known
- Gmail (web) drops `@font-face` and clips messages over 102 KB; Outlook
  desktop never uses web fonts. Both fall back to the stack (Mulish/Arial).
- Embedded fonts count toward message size (~30 KB per weight in base64).

# Run 7 (2026-12-07): email client compatibility (caniemail)
Asked: show in code (hover + diagnostics) what HTML / CSS doesn't work in
which inbox; a searchable caniemail-like page; filters such as "breaks in
Outlook / Yahoo / Gmail" and a way to hide everything.

## Done
- [x] **Data**: caniemail.com's 308 features (MIT), bundled as a separate
      chunk (`src/compat/caniemail-data.json`, 59 KB gzipped, loaded on
      first use). Rebuild: `node tools/build-compat-data.js [data dir]`
      (defaults to `../caniemail/caniemail/data`).
- [x] **Verdicts** for the chosen inboxes (default Apple Mail, Gmail,
      Outlook, Yahoo, Samsung on their main platforms): Safe, Check notes,
      Needs Outlook fallback, Progressive, Avoid.
- [x] **Analyzer** (`src/compat/analyze.ts`): CSS in `<mj-style>`, `<style>`
      and `style=""` (properties, values, units, functions, at-rules, media
      features, selectors), HTML tags and attributes in text and raw blocks,
      image formats, MJML attributes (border-radius, local anchors, web
      fonts). Skips comments, `<!--[if mso]>` blocks and the editor's own
      responsive and text-style CSS.
- [x] **Code view**: squiggles (Avoid = error; Progressive and Outlook
      fallback = warning; on an MJML attribute one step quieter) and a
      hover on every detected feature, including safe ones: verdict, failing
      and partial clients, notes, what to use instead, links to the guide
      and caniemail. The status bar shows the counts; click it for
      **"Warn when it breaks in"** client chips (pick only Outlook to see what
      breaks in Outlook), **Show All / Errors / Off** (Off hides every marker)
      and the file's issues (click to jump).
- [x] **Email support guide** (More menu, hover link, Design panel, export):
      search by property, tag or unit; filters for your clients, **Breaks in**
      Outlook / Gmail / Yahoo / Apple Mail / Samsung, verdict and type.
      Detail shows the verdict, use-instead, est. support, the support grid
      per client and platform (with notes and history in tooltips), notes and
      links. The **This email** tab lists what the current email uses.
- [x] Design panel: **Email support** section (selected element, or the whole
      email with nothing selected) when something breaks. Export: a check
      when the email uses features that fail.

## Decisions (review these)
- Media queries and web fonts are never errors: classic Outlook ignores
  media queries (desktop needs none), and web fonts fall back to their stack.
  On MJML attributes they show on hover only.
- "Breaks in" filters in the code view change which clients count (one
  setting, shared with the guide's "Your clients"); the guide's own
  "Breaks in" chips only narrow the list.
- Settings are per browser (localStorage), not per project.

## Known
- Pattern matching, not a full CSS/HTML parser: rare false positives or misses.
- Pre-existing: an inline `style=""` on HTML inside `mj-text` (e.g. an
  imported `<span style>`) is moved into an `#id` CSS rule by GrapesJS and
  **dropped from the exported MJML/HTML**. Not fixed here.

# Run 8 (2026-12-07): layout — file dropdown, panel tabs
Asked: emails/components in a dropdown next to the header; Code and Layers
as tabs; Insert renamed Elements and moved to the right panel.

## Done
- [x] **File switcher**: the file name in the top bar ("✉ Welcome ▾") opens a
      dropdown with the project menu, Emails and Components (add, import,
      rename, duplicate, delete, drop files). It closes when another file opens.
- [x] **Left panel: Layers | Code.** The code view is the Code tab: the panel
      widens to its own remembered width (default 520 px) and goes back to the
      Layers width on Layers or ✕. `</>` and Ctrl/⌘+` switch to it. The last
      tab is remembered.
- [x] **Right panel: Design | Elements | History.** Insert is now Elements.
      Selecting on the canvas (or dropping an element) returns to Design.

## Decisions (review these)
- Without the app shell (embedded plugin, tests) the code view is still the
  old side dock.

# Run 9 (2026-12-07): "Can I email" redesign, one-row code header, fullscreen
Asked: rename Email support to "Can I email", make it simple and minimal;
merge the two Code header rows into one; add a fullscreen button for code.

## Done
- [x] **Renamed** to "Can I email" everywhere (More menu, status bar, hovers,
      markers, inspector section, guide).
- [x] **Status-bar popover**: title + All / Errors / Off, "Check for" client
      checkboxes, the issues in this file (dot · name · count), "Open the guide".
- [x] **Guide**: one header (title · search · "Main inboxes ▾" · close);
      All features / This email; three native selects (Breaks in · Verdict ·
      Type) instead of chip rows; plain list rows with a dot verdict.
      Detail: verdict line, Fails in / Partly in / Instead facts, the
      occurrences in this email, a support grid for your clients ("N more
      clients" expands the rest), notes and links. Phone width: list ↔ detail.
- [x] **Code header in one row**: Layers | Code tabs, a divider, then
      MJML | HTML and the code actions in the same bar.
- [x] **Fullscreen code** button (next to ✕): the code view covers the
      editor below the top bar; the same button (or ✕) exits.

## Decisions (review these)
- Color only on small dots; no tinted boxes or pills.
- Fullscreen is not remembered across reloads.

# Run 10 (2026-12-07): URL routing

## Done
- [x] **Addresses** (`src/workspace/router.ts`, History API): `/` Projects,
      `/projects/<id>/emails/<name>`, `/projects/<id>/components/<name>`,
      `/library[/components/<name>]`, `/can-i-email[/<feature>]`,
      `/can-i-email/this-email[/<feature>]`, guide search in `?q=`.
- [x] Opening a project or another file adds a history entry; Back/Forward
      follow it; reload stays put. Renaming the open file replaces the entry.
- [x] Can I email sits over the editor: opening it pushes, picking a feature or
      searching replaces, Esc/✕ or browser Back returns to the email.
- [x] Unknown project → Projects with a toast (an address never creates a
      folder); unknown email → the project's first file with a toast.
- [x] Tab title follows the place (`Welcome · Acme news · mahMail`).
- [x] Serving: `<base href="/">` in index.html (assets + fonts from root on
      nested paths); dev server `historyApiFallback`; `mahmail-serve` (outside
      the repo, ~/.local/bin) returns index.html for app routes.

## Decisions (review these)
- A fresh visit to a bare `/` still reopens the last project (old behaviour);
  a reload or Back to `/` stays on Projects.
- Auto-selected first feature in the guide isn't put in the address; only one
  you pick.
- No separate templates page yet: "home" is Projects.

# Run 11 (2026-12-07): VM comments (Velocity as MSO-style tags)

## Done
- [x] **Format** (user's pick, option A of four): a directive between elements
      is `<!--[vm #if($lead.Tier == "Gold")]-->` in files and the code view —
      `#else`, `#end`, `#foreach`, `#set`, `## notes` alike. File-start code
      (`#set` before the email) sits right under `<mjml>`.
- [x] **Import**: VM comments, bare `#if` between elements and old
      `<mj-raw>#if</mj-raw>` all become canvas markers; saving writes VM comments.
- [x] **Compile/export** (`vmCommentsToMjml` in `mjmlConvert`): VM comments go
      back to plain directives (`<mj-raw>#if(…)</mj-raw>`, file-start before
      `<html>`, bare code inside text/tables), so the HTML/EML/send output and
      Marketo see plain Velocity. Directives inside text stay raw VTL.
- [x] **Demo email** uses VM comments (incl. `#foreach` between `<tr>`s in
      `<mj-table>`, where a comment survives the HTML parser).
- [x] **Code view** (`codeEditor/vmBlocks.ts`, `vmHighlight.ts`): VTL colors
      inside VM comments (keywords, #set, variables, strings, numbers,
      operators), faint line tint + scrollbar marks, the #if/#else/#end chain
      lights up under the cursor, `#end` of a long block says what it closes,
      errors for an unclosed #if / stray #end, hover explains the directive and
      its block lines, folding for VM blocks (and tags), `vm-if`, `vm-ifelse`,
      `vm-foreach`, `vm-set`… snippets.

## Decisions (review these)
- Backwards compatibility wasn't required, but old forms still load (free).
- Directives inside `mj-text` stay inline VTL, not VM comments.
- A provider now drives folding: tags fold by tag pairs (not indentation).

# Run 12 (2026-12-07): Data tab as an editable tree

## Done
- [x] **Tree editor** (`templating/dataTree.ts`, user's pick C of four):
      the sample data's real shape, devtools-style. Values edit inline (text,
      number, on/off switch), Enter jumps to the next value; keys rename on
      double-click / F2; type badges (abc · 123 · on · null · img · url ·
      {n} · [n]) change the type; ⋮ or right-click: add key / item, rename,
      duplicate, move up/down, type, delete. `+ key` / `+ item` (a new item
      copies the last one's shape). Image URLs show a thumbnail.
- [x] Keys the email doesn't use are dimmed; a footer lists variables the
      email reads that the data lacks ("2 not set: … Add"). Method calls
      (`$orders.size()`) don't count as missing.
- [x] `{ }` switches to the JSON text and back (remembered per browser);
      invalid JSON keeps you in JSON mode with the error.
- [x] Values line up at every depth; group keys use their full width.

## Decisions (review these)
- A new list item is a copy of the last one (edit its values) rather than blank.
- Folding: top-level groups and lists start open; list items folded with a
  summary (their first text value).

# Run 13 (2026-12-07): Cleanup audit

## Done
- [x] Dead code removed (knip + manual check): `src/traits.ts` (its traits were
      never shown; the inspector has its own fields), the legacy icon-card
      migration, legacy canvas badge cleanup, the library text-styles upgrade,
      and unused helpers (`TOPBAR_HEIGHT`, `presetTierEntries`, `webFontsReady`,
      `basename`, `VIEWS_TAB_KEY`, `resetMonacoLoaderCache`, `cardAttrsFromTag`).
- [x] Tests for removed migrations dropped; test files now lint clean.
- [x] Repo: untracked the `.claude/worktrees/ui-fixes` gitlink (`/.claude/` is
      ignored now), removed the upstream npm-publish workflow, issue templates
      and `tests/test_utils.js`; CI build runs on `main` with Node 20.

## Decisions (review these)
- Kept dependencies knip calls unused (backbone, underscore) because the vendored GrapesJS core uses them; kept `ajv`
  and `@babel/cli` (from the fork, low value to remove, some risk).
- Exports only used inside their own module keep their `export` keyword.
- The README is still upstream grapesjs-mjml's; rewriting it is a follow-up.

# Run 14 (2026-12-09): "Can I email" → Compatibility, redesigned page and editor warnings
Asked: rename Can I email to Compatibility everywhere; redesign the page so it's
clear what works where (chosen from HTML mocks: A2·4 "type only"); clean up the
code-view warnings (chosen: L1 line message, H1 hover, without caniemail in the hover).

## Done
- [x] **Renamed** to Compatibility: More menu, status bar, popover, Design panel,
      hover, page title, browser tab, README. Route is `/compatibility[/…]`;
      old `/can-i-email/…` links still open the page (rewritten to the new path).
- [x] **One mark set everywhere** (`MARK_SVG` in `src/compat/ui.ts`): check works,
      half partly, cross fails, triangle "needs care" verdicts.
- [x] **Page (A2·4)**: verdict + bar + counts on one line; "Instead" under it;
      each client a row of platform words (fails red and struck through, partly
      amber with the note right under it, works dim); other clients with a
      problem shown, the rest folded; Notes lists only notes not shown inline.
      List rows carry one lettered mark per chosen inbox (A G O Y S); filters
      are "Fails in …" chips plus verdict / type selects.
- [x] **Line message (L1)**: "Fails in Outlook Windows, Yahoo" — no tool prefix,
      no partial list, never cut off.
- [x] **Hover (H1)**: feature + verdict, one line per outcome (fails / partly with
      the note / works dim), "Instead", "Open in Compatibility". Safe features:
      one line. Monaco's duplicate marker row and its "View Problem / No quick
      fixes" bar are hidden in the code view (CSS `:has()` on the marker's
      command link).
- [x] **Status bar (S1)**: "Compatibility ✕ 1 ⚠ 2" with marks; "Compatibility ✓" when clean.

## Decisions (review these)
- Hover colors and icons are baked in at hover time (Monaco's markdown keeps
  only hex colors and data-URI images), read from the current theme tokens.
- Counts on the page cover every platform of your inboxes (16 by default), not
  only the key targets the verdict uses (14), so they match the rows shown.
- Hiding the "View Problem" bar applies to MJML/CSS markers too.
- The page keeps the caniemail.com link and credit (MIT attribution); only the
  hover dropped it.

# Run 15 (2026-12-10): bad-bps parity — Nest retirement email built visually

Target: `/home/omu/Downloads/bad-bps.html` (Nest "Are you ready to start taking
your money?"), rebuilt with mahMail components only. One commit per milestone.

## M1 — Velocity parity & marker nesting
- [x] **Java string methods** in previews/exports (velocityjs
      `customMethodHandlers`): `equalsIgnoreCase`, `equals`, `isEmpty`,
      `isBlank`, `trim`, `contains`, `startsWith`, `endsWith`, `toLowerCase`,
      `toUpperCase`, `length`, `substring`, `replace`, `indexOf`, … on strings,
      numbers and booleans; `isEmpty` / `contains` / `containsKey` on lists/maps.
- [x] `variables()` stops at method calls (`$ifX.equalsIgnoreCase(…)` → `ifX`);
      sample data gives `if*` / `is*` / `has*` / `can*` flags `true`.
- [x] **Markers inside `mj-icon-card` and `mah-row`** (editor parents, compile
      `RAW_PARENTS`, card/row droppable). The row compiler now keeps raw
      children in place between cells instead of dropping them; on the canvas
      a row marker is a slim upright chip that takes no column.
- [x] **Condition UX**: `+ #elseif` / `+ #else` on `#if`/`#elseif` markers;
      "Show only if…" wraps the whole multi-selection (siblings) in one block.
- [x] **Built-in placeholder images** (`src/placeholder.ts`): local SVG data
      URIs, labelled `W×H`, seeded pastel colors. Replaces placehold.co in
      blocks, quick insert and the icon card's "Add icon".
- [x] **Demo email**: the Nest retirement email at 808px, Nest palette, Arial,
      four scenarios (Registered + FAD, Registered + Standard, Unregistered +
      Standard, Unregistered + Zero Pot), conditions inside an icon card and a
      row (tax total). Footer is a linked component, `Nest footer`.

## Decisions (review these)
- **Placeholder colors are seeded, not random per render**: the seed is the
  image's `cid:` name, so re-exports never change the source.
- **Four scenarios, not three**: "Unregistered + Standard" is the only path
  that shows the light-blue "Why set up your online account?" box.
- **Text styles renamed** to the production class names (`fs-32`, `fs-24`,
  `fs-20`, `fs-20-25`, `fs-18`, `fs-12`, `cta`) in Arial, so the demo never
  picks up an older library's `heading-1`. Existing libraries keep theirs.
- **`fs-12` desktop = 14/20**, not the production file's 18/28 (which makes the
  legal text as large as body copy).
- **Row gaps travel with the cell after them**, so `#if` around a middle or
  last slot hides its gap too (a hidden first slot still leaves one gap).
- ~~Known gap (M2): links edited in the canvas lose their inline `style`.~~ Fixed in M2.

## M2 — Rich text fidelity
- [x] **Inline styles inside `mj-text` survive**: `<a style>`, `<span style>`
      etc. are exported with their style (GrapesJS strips `style` into CSS
      rules); generated ids (`i3k9`) no longer leak, real ids stay.
- [x] **RTE toolbar**: bulleted / numbered list, superscript, subscript, text
      color (swatches + picker), and a link popover (URL, color, bold,
      underline, new tab, remove). Links get email-safe inline styles.
- [x] **Email default link style** (Email settings → Links: color, B, U):
      stored as `<mj-style inline="inline">` with a `mahmail:links` meta, so
      every client gets it inlined; a link's own style still wins. The canvas
      shows the same rule.
- [x] New `mj-head` created by settings/link style gets its `mj-head` tag
      (it printed as `<div>` before).
- [x] **Demo**: "You need to:" bullet list, risks list with 16px item spacing,
      `105<sup>th</sup>`, gov.uk / Pension Wise / citizensadvice links via the
      default link style (Nest blue, bold, underline), white footer link.

### Decisions
- **Default link style is inlined CSS, not per-link attributes**: one place to
  change it, works in Gmail/Outlook (juice inlines at compile), own styles win.
- **Lists use `margin:0;padding:0 0 0 24px`** inline on `ul`/`ol`; Outlook's
  default list indent is unpredictable otherwise.
- The default `link` and `wrap` RTE actions are replaced (link needed styles).

## M3 — Nested rounded containers
- [x] **mj-wrapper is stylable** (padding, background, border, radius) and
      renders in the canvas at the body's width (it used MJML's 600px default);
      its sections render inside it, at the wrapper's inner width, and
      re-render when the wrapper's padding/border change. Body width changes
      re-render wrappers too.
- [x] **Corner radius field**: one value, or four corners (TL TR / BL BR) for
      sections, wrappers, columns, buttons, images, icon cards and rows.
      Mixed corners open in four-corner mode.
- [x] **Column inner fill / stroke / radius** (`inner-background-color`,
      `inner-border`, `inner-border-radius`) in Fill and Border. Hidden on a
      row's columns, which are cells.
- [x] Rounded icon cards, rows and row cells clip their content
      (`overflow:hidden`), in export and canvas.
- [x] **Demo**: option cards are a column's inner fill (padding outside = the
      gap, fill inside = the card, like the production markup); the "Get help
      from independent experts" Pension Wise card is a rounded wrapper around
      three rows (text, logo, advice); the forecasts footnote's second paragraph.
- [x] Design panel stops pending renders once destroyed.

### Decisions
- **Light-blue box stays a rounded column** (section padding 0 0 24px → column
  with fill, radius 12, padding 24px 16px): that is exactly the production
  structure. The wrapper is for boxes that span several rows (Pension Wise).
- A wrapper can't have space outside its fill, so the row after the Pension
  Wise card carries the 24px (`padding-top`).
- Four-corner values are written as one `border-radius` shorthand; the
  `border-*-radius` longhands are not MJML attributes.

## M4 — Desktop-first responsive mode
- [x] **Two modes** (`mode` in the responsive meta, Email settings → Base):
      **desktop-first** (default) inlines Desktop values — what Outlook
      desktop shows — and writes Tablet/Mobile as `max-width` overrides
      (Mobile inherits Tablet); **mobile-first** is the previous behaviour
      (`min-width`). Breakpoints default to 768/992 desktop-first, 480/768
      mobile-first; MJML's own 480px column breakpoint is unchanged.
- [x] Every tier helper is mode-aware (base tier, override tiers, cascade,
      media query, range labels); device bar, tier strip, breakpoint ruler,
      Style Manager, image handles, text style editor follow the mode.
- [x] **Switching mode converts** every element: the new base is what the
      old one showed on that tier, overrides keep only the differences.
- [x] **Text styles carry their mode**; an email of the other mode converts
      them when it compiles (inlined `mj-class` values and the `mah-` media
      rules), so existing mobile-first libraries keep working. The style
      editor edits and saves in the open email's mode.
- [x] **More per-tier targets**: `mj-wrapper` (padding, background, radius),
      `mj-column` width (beats `mj-column-per-*`), `mj-icon-card` and
      `mah-row` (background, radius, inner padding), `mj-social` icon size.
      Button width overrides also make the link fill the button
      (`td > a { width:100%; box-sizing:border-box }`).
- [x] **Demo / starter styles desktop-first**: `fs-*` sizes are Desktop with
      Tablet/Mobile overrides; logo 120 → 90 → 72, logo row and hero
      paddings per tier, pie 104 → 71, Pension Wise logo 200×91 → 170×54.

### Decisions
- **Emails that don't say are desktop-first; a meta without `mode` is
  mobile-first.** A meta is only written when something is per-tier, so old
  emails with tier styles keep their mode, and old emails without any look
  the same in every modern client (only Outlook now gets Desktop sizes).
- A value only some tiers have becomes `initial` (presets) or the element's
  MJML default (mode switch) on the tiers without it.
- `readIconSizes()` now returns `{ base, … }` instead of `{ mobile, … }`.
- Other locales keep their tier tooltip wording (`{px}` is the edge); only
  English says "below 992px" for desktop-first.
- Legacy suites run pinned to mobile-first (`tests/helpers/mobileFirst.ts`),
  which keeps that path covered; desktop-first has its own suite.
- Known gap: the canvas row (`mah-row`) isn't a table, so its per-tier
  background/radius/padding preview only in the export (M5 reworks rows).

## M5 — Layout: wide sections, gutters, per-tier rows and icon positions

- [x] **Section max width** (`mj-section max-width="1280px"`): the section
      can be wider than the email in clients that read CSS; Outlook's fixed
      table keeps the body width. Inspector Layout → Max width, per tier.
- [x] **Body gutter**: `mj-body padding` (per tier) on the article `<div>`,
      which also carries the body's `css-class` (Gmail drops `<body>`). The
      canvas paints the tier's gutter.
- [x] **Row layout per tier** (`mah-row layout="row|stack"`): a stacked base
      is one `<tr>` per column (Outlook stacks too); tier overrides make the
      row write its own media CSS from the meta with its real column widths
      and gap (stack → 50/50 cells, row → blocks, and back again on a later
      tier). Inspector Row layout → Layout (side by side / stacked) per tier;
      the canvas follows the tier being edited.
- [x] **Row justification** (`align`): when no column fills the row, the
      layout table hugs its columns and sits left / center / right.
- [x] **Icon card `icon-position="bottom"`** and **per-tier icon position**:
      any of left/right/top/bottom on any tier, done with CSS table display
      (header/footer groups, cells, direction) so the base markup stays
      bulletproof. Canvas and inspector are tier-aware.
- [x] **Image per tier**: `align` (table margins) and `max-width` (caps a
      fluid `100%` width), both per tier.
- [x] **Element class + text style**: an element's own `css-class` now adds
      to its `mj-class` one (it replaced it, so a styled text lost its
      text-style class once it had a tier override).
- [x] **Demo**: 1280px hero card, stacked and centered on Desktop (Outlook)
      and text | image from Tablet down (248px image right with 18px inset on
      Tablet, fluid up to 212px on Mobile), 32px → 8px outer gutter, badges
      centered. Verified at 1400/1000/820/375 in Chromium.

### Decisions
- Layout and icon position have no generic CSS target (`[]`): the component
  knows its cells and writes the CSS itself from the meta in `<mj-style>`.
  The responsive meta is now written whenever an element has overrides,
  even ones that produce no editor CSS.
- Responsive CSS targets can map an attribute value to a CSS value
  (`map`), used for image `align` → margins.
- Body gutter: Desktop `0 32px` = production's 8px outer cell + 24px banner
  padding, folded into one value.

## M6 — Outlook-safe primitives: VML buttons, social, dots, tax legend

- [x] **VML buttons** (`mj-button vml="true"`, inspector Border → "Outlook
      shape"): Outlook desktop gets a `v:roundrect` (rounded, exact size, all
      of it clickable; height from line height + padding + stroke, arcsize
      from the radius, width from `width` or estimated from the text); every
      other client gets the normal button inside `<!--[if !mso]>`.
- [x] **100% buttons**: a percentage width makes the link fill the button
      (`width:100%; box-sizing:border-box`), base or per tier.
- [x] **Social**: the icon opens the Asset Manager (Icon section, like
      images), `icon-padding` on the group and each icon, "No fill" on an
      icon's background sets `transparent` (empty = the network's color).
- [x] **Dot / badge** (`<mah-dot>`): a filled circle (VML oval in Outlook)
      or, with text, a round badge. Blocks "Legend item" (icon card with a
      dot key) and "Badge". A dot can be an icon card's icon; the card panel
      then shows its color and size.
- [x] **Tax pie legend** in the demo: two dot keys (primary / orange) with
      the amount under each label, conditions kept inside the cards.
- [x] **Fix**: in a row, a fixed-width column next to a filling one kept
      collapsing to its content (and the gap to 0) — fixed cells and gaps
      now carry `min-width`, reset when the row stacks.

### Decisions
- VML is opt-in per button (existing emails compile unchanged); the demo
  turns it on for its three CTAs.
- Values equal to a component's defaults aren't written out, so a dot with
  the default size/color exports as `<mah-dot …>` without them; the
  compiler has the same defaults.

## M7 — Export polish: cid modes, preheader, brand colors, instances

- [x] **Image link modes** (Export dialog → Images, per browser): `cid:logo`
      (file name, `-2` on clashes), `cid:…@mahmail` (RFC 2392, default,
      unchanged) or keep `assets/…` paths. HTML, .eml parts and test sends
      use the same Content-IDs.
- [x] **Canvas resolves `cid:`**: an imported email's `cid:logo` /
      `cid:img=2Fa.png@mahmail` shows the project image (`assets/logo.*`).
- [x] **Preheader**: `mso-hide:all` (Outlook) and 100 `&nbsp;&zwnj;` pairs
      after the text, so the inbox preview doesn't run into the email body.
- [x] **`<meta name="x-apple-disable-message-reformatting">`** in every
      export (Apple Mail keeps the layout).
- [x] **Brand colors**: a palette button on every color field (hover) opens
      the project's swatches; "+" adds the field's color, Alt-click / right
      click removes one. Stored in `presets.mjml`
      (`/* mahmail:brand-colors [...] */`, kept when presets are rewritten).
      The demo project gets the Nest palette.
- [x] **Linked component instances**: the instance's own attributes
      (Design panel: width, background, padding) override the component's
      top-level elements on expansion (`css-class` adds; `width` is a
      section's max width), on the canvas too. Section-level instances now
      compile at the email's body width on the canvas (were 600px).

### Decisions
- RFC Content-IDs stay the default, so existing exports don't change; the
  clean mode is what the Nest pipeline (`cid:Banner`) uses.
- The preheader padding is always on (it only affects the hidden preview
  text).

## M8 — Benchmark and final report

- [x] **`tests/specs/benchmark-bps.test.ts`**: the demo is built from
      components only (no `mj-raw`, text holds inline formatting only);
      Outlook gets 808px tables, 3 VML buttons and the legend's VML dots,
      sized `<img>`s; desktop-first tiers (32/40 → 28/36 → 24/36, hero
      stacked → text | image, 32px → 8px gutter); preheader + Apple meta;
      every scenario renders with no directive left; clean `cid:` naming;
      export round-trips. With `MAHMAIL_BENCHMARK_HTML=<production html>`
      it also checks each scenario's visible text against production
      (≥ 99% of words in order; the file stays out of the repository).
- [x] **Demo copy aligned with production** (sentences that were missing or
      shortened: Post Retirement Date Fund risk, `condn7` → 105th birthday
      date, Guided Retirement Fund details, 105th birthday consequences,
      fund switch, "pick an option", forecast footnote, full disclaimer).
      Text parity per scenario: 99.5–99.7% (the rest is the `<title>`).

### Commits (M1–M8)
- 0cb0c95 feat(templating) — M1 Velocity parity
- 808cc2a feat(rich-text) — M2
- 527966a feat(containers) — M3 nested rounded containers
- 79e22a7 feat(responsive) — M4 desktop-first
- 4fdd3c0 feat(layout) — M5
- aedefe7 feat(primitives) — M6
- c8ebe84 feat(export) — M7
- (this commit) feat(benchmark) — M8

### Caveats
- Not verified in real Outlook / Gmail / Apple Mail: Outlook output is
  checked structurally (VML, mso tables, widths) and modern rendering in
  headless Chromium at 1400/1000/820/375.
- Per-tier layout, icon position and image align/max-width rely on media
  queries (clients that ignore `<style>` show the Desktop layout, which is
  the Outlook-safe one by design).
- A badge (`mah-dot` with text) has square corners in Outlook; a dot is a
  VML oval.
- The VML button width without a `width` is estimated from the text.
- The canvas row (`mah-row`) still doesn't preview per-tier background /
  radius / padding (export only); other locales keep their tier tooltips.
- Pre-existing lint error in `src/emlParse.ts` (irregular whitespace) and
  `prefer-const` in `tests/specs/mahRow.test.ts` left untouched.

# Run 16 (2026-12-22): 14 missing features + search in every right panel (v1.23.0)

Asked for: the first 14 of the prioritised gaps against react-email,
Templatical and Unlayer, then a search in each right-side panel.

## Done
- [x] **Code**: autocomplete for tags, attributes, values, components, props,
      classes, CSS and `$variables` (`src/codeEditor/completions.ts`, `src/mah/schema.ts`).
- [x] **Checks**: `mah check` runs all of the app's; contrast, sizes, headings
      and the rest show on their line, in Studio too; dead links and images
      (`tools/url-check-api.js`, Export → *Links and images*, `mah check --urls`).
- [x] **Outlook**: rounded buttons without a width (measured text → VML);
      "Text on image" height and position.
- [x] **Email-wide**: `phone-text`, `link-underline`, `link-hover`, on the canvas too.
- [x] **Design panel**: named conditions, looks for new blocks, list props
      (`<each>`), recent colors, several blocks → one component.
- [x] **Text toolbar**: highlight, alignment; two rows; picking a color no
      longer ends editing. Colors are saved as hex.
- [x] **Search**: Design (any CSS property, with a field under "More CSS" when
      the panel has none), Elements (by purpose and tag), History, Data.
- [x] Fixed on the way: element icons were invisible (no size).

## Decisions (review these)
- Only *named* conditions get a badge: the canvas prints the others' code already.
- The link check leaves out unsubscribe / confirm links (opening one could act)
  and links with template code; 401/403/429… are a note, not an error.
- It answers from the server, so it refuses private addresses on every hop.

## Caveats
- Not rendered in real Classic Outlook this time (no Office under Wine here):
  the VML is checked by structure.

## UX pass for a 13-inch laptop (2026-12-23, v1.37.0)
Every panel reviewed at 1280×552 (13-inch 1080p at 150%), then changed:
- The code starts closed; opening it below 1400px takes the Design panel's room. Every status-bar control stays.
- Canvas | Code | Preview; Send opens on the preview; people new to the app land on Projects.
- Plain names (`src/mah/editor/names.ts`), common rows first with the rest under *More*, a toolbar that covers nothing.
- Clients by brand icon, in the editor, on the clients page and in Studio (a bar over the preview).
- Export: Copy HTML first, one row a file, the rest under *Options*.
- A new project starts with `examples/little-wren` (pictures and sample data included). Ready-made components still come from `examples/nest-retirement`.
- `/library` shows the shared components as pictures; one opens in the editor.
- Settings: seven pages (sections of one `group` share a page; section ids and addresses unchanged).
- Not done: an interface-size setting (the browser's zoom does it), one Send page for the editor and Studio.

## Small pictures while dragging, compressed class names (2026-12-23, v1.38.0)
- A new Image block has no width: the picture chosen for it brings its own (at most the room there), in one undo step.
- A dragged picture shows at most 160×120, under the pointer and in the preview; dropped, it has its real size.
- Studio → Tools → *Compress class names* (`src/htmlTools/classNames.ts`), off by default. DevTools edits run on the source's names.

## A right-click menu everywhere (2026-12-23, v1.39.0)
- One menu for the whole app (`src/contextMenu/`, drawn by `src/workspace/ui/menu.ts`):
  the elements and text on the canvas, the empty canvas, code, files, Layers,
  Search, Changes, Graph, design values, project cards, Studio (tree, preview,
  clients), PNG fixer, Settings, Compatibility, Send and /install.
- What is right-clicked decides: its own items first, then those of the panel
  or page. Links, images, selected text and fields always get copy / paste.
- A new surface gives its items with `setContext(el, …)` or `{@attach context(…)}`
  (`src/core/contextMenu.ts`); whole panels and pages list palette commands in
  `places.ts`, so names, shortcuts and what is possible now stay the same.
- Shift+right-click opens the browser's own menu (spelling, inspect).
  Shift+F10 or the menu key opens ours from the keyboard.
- The Send preview frame is now `sandbox="allow-same-origin"`, like the other
  previews: still no scripts, but the menu can see what is under the pointer.

## Space+Tab in Studio (2026-12-23, v1.40.0)
- The same switch as in the editor (`code.full`): a quick press flips between the code and the canvas on the whole page;
  *Side by side* is the third tile. Remembered on this computer (`codeFull` in Studio's prefs).
- Under the full-page code the preview keeps its size and scroll, so nothing is drawn again. Asking for something in it (Clients, findings, DevTools) brings it back.

## Help while writing .mah (2026-12-25, v1.61.0)
- Hover a tag, attribute or component: what it does, what is set, and links that add or change it (`src/codeEditor/tagHelp.ts`, drawn by `tagHover.ts`). Pictures show small, variables their value in the test data in use.
- One source for hovers and completions: `src/mah/schema.ts` (`default`, `note`, `example`, `writes`, `variants`, `units`, `unless`, `needs`). A component's text is the note its file starts with.
- Completions: Velocity after `#`, row / section / btn variants, `16` → `16px`, the project's own values first, CSS that inboxes don't take last.
- After `<row>`, `<box>` or `<section>`, Shift+Tab goes back into the tag; Alt+Enter lists what the tag at the cursor takes.
- Ctrl+. on a tag: add a column, fluid, order, wrap in `<box>` or `#if`, add the props it needs. A name one or two letters off is a problem with its fix (`tagActions.ts`).
- *Rename both tags at once* works in .mah and is on by default (a saved setting stays as it was).
- Not done: inlay hints (their part of Monaco is left out of the build).

## Format indents Velocity (2026-12-25, v1.61.1)
- In .mah source, what `#if` / `#elseif` / `#else` / `#foreach` / `#macro` / `#define` / `#@macro` (and `#{if}`…) hold is one step in, up to `#end` (`src/mah/velocityLines.ts`, used by `format.ts`). One without its partner moves nothing.
- A macro call, `$name` or `#[[…]]#` on its own line no longer leaves the whole email unformatted. `#[[…]]#`, `<pre>`, comments and prose stay as written.
- Saving from the canvas writes the same. Compiled HTML / .vm stays flat between blocks.
- Typing or picking `#end` / `#else` puts it under its `#if`.

## Gaps found in an audit, closed (2026-12-30, v1.89.2)
- GitHub's build failed since v1.30.0 on two type errors nobody saw here: `svelte-check` blanks the `*.svelte` declaration in `node_modules/svelte/types` and leaves it so. `tools/check-svelte.js` puts the file back; `mountComponent` takes both types.
- `npm audit`: 0. css-select 7 and css-what 8 directly; axios, koa, qs, uuid and @cypress/request through `overrides` (chii and chobitsu pin old ones; none of their server code runs in the app).
- `#parse` / `#include`: `src/templating/includes.ts` (which file is meant: folder root, then beside the email, then the only path ending so); `velocity.render(html, data, files)`. In Studio `studio/includes.ts`. Not found: shown as code.
- `$date`, `$esc`, `$display` are there only where a template calls one of their methods, because `$date` is often a value.
- Accessibility rules `lang`, `dir`, `layout-role`, `empty-link`, `image-link` (`src/compat/quality.ts`); `.mah` output always has `dir`.
- CLI: `mah check` on `.vm` / `.html`, `mah cases` (`src/mah/cliEmails.ts`).

## Email forensics and review pages (2026-12-30, v1.91.0)
- `/forensics` (`src/forensics/`): `analyze.ts` reads a `.eml` or `.msg` (own reader, `msg.ts`: compound file, packed RTF, code pages) into one report. `headers.ts` (SPF, DKIM, DMARC, ARC, hops), `trackers.ts`, `stack.ts`, `clone.ts`. The page and readers load on first use.
- Signatures are not checked again (that needs the sender's DNS): results are the receiving server's, and only the DKIM hash of the body is worked out here.
- The preview (`marked.ts`) puts a policy before anything else in the email, so nothing loads; Load images allows pictures, never pixels. Checked with a server that logs requests.
- Dropping `.eml` / `.msg` anywhere opens it (a listener in `page.ts`), but in Send, which takes them itself.
- Review page (`src/review/`): `snapshot.ts` draws each test case in each inbox, files inside; `build.ts` packs it (each page and picture once, gzip) around `viewer/` (plain JS, only that script may run). The client models' code and fonts are not in it, so an inbox is a picture of what it draws, with the reader's own fonts.
- Coming back: `*.review.json`, checked in `types.ts` (it comes from outside), kept in localStorage (`inbox.ts`). A comment finds its place by its words (`words.ts`, `show.ts`), so changed test data doesn't matter.
- A picture from a server that doesn't let pages read it stays on the web, and the page is told so.
- GitHub's build: the hidden browser of the X-ray test needs `CHROME=/usr/bin/google-chrome` there (Ubuntu's Chromium can't start its sandbox).

## Svelte: the last hand-made windows (2026-12-30, from v1.91.1)
- One file a release. Export (v1.91.1): `commands/exportChecks.ts` (what to fix), `exportOutput.ts` (the files and their commands) and `view/` (the window, loaded when it opens). Its style sheet is gone: it is the kit's.
- GitHub's build went red on a test that had passed: `showField` kept looking for its field after the editor was gone. It stops now.
- Device bar (v1.91.2): `src/deviceBar/` (`viewport.ts` reads the canvas, `view/` draws). The floating dock it had for an editor without a status bar is gone: there is always one. New in the kit: `Menu.svelte` and `MenuRow.svelte`. The right-click menu finds the controls by `data-viewport`.
- Theme window (v1.91.3): `src/ui/themePicker/`, in the shared dialog (new: `tall`, its middle scrolls). Its three pictures (Look, pack, palette) are Settings' too. `themeSettingsField` had no user left and is gone.
- Inbox previews (v1.91.4): `src/clientPreview/drawing.svelte.ts` draws one inbox for both the canvas and the full screen (each had its own copy); `view/` shows it. Studio's findings are the same `Findings.svelte`. Start a draw from `onMount`, never `$effect`: it changes what it reads and would draw for ever (`clientDrawing.test.ts`).
- GrapesJS cut down (v1.92.0): what the app never used is gone (list in `libs/grapesjs-core/FORK.md`), 59,600 lines to 38,000, main script 1,509 to 1,240 KB. Kept on purpose: link, image, table, comment, svg, iframe, label and script types (rich text passes through the HTML parser), symbols, `component-style-clear`, panels, modal, keymaps. Checked by editing in a real browser before and after: the canvas' HTML is the same at each step.
- `underscore` gone (v1.92.1): `libs/grapesjs-core/src/utils/helpers.ts` has the dozen functions in use. Before it left, both were given the same random values, clocks and lists: same answers. `addSymbol` tested with underscore's `isSymbol`, so its guard never worked; it does now.
- Widescreen inboxes (v1.93.0): `gmail.wide`, `outlook-com.wide`, `yahoo.wide`, `aol.wide` in `clientPreview/clients.ts`, the same models at 1440 px; everything that lists clients (canvas, Studio, reviews, `/mcp`) has them. Studio's zoom holds a size of its own for them. Studio's inboxes are docked by default (`PREFS_VERSION` 2: an older saved 'float' was only the default). The app menu opens pages in the header's tabs; Projects goes through the router, as closing pages one by one steps back to the page under them.
- X-ray in Studio (v1.94.0): `src/htmlTools/studio/xray/`. `overlay.ts` (switches, when to draw), `measure.ts` (the agents' `src/xray/facts.ts` and `gaps.ts` on the frame on screen), `label.ts` (words, and where labels stand), `draw.ts`. Measuring and drawing load when it is first on. It is drawn inside the slot, not over the window, so it scrolls with the email. Labels stand at the right when the email stays at 45% or more beside them; else one comes up by pointing. That size is held apart, so turning it off gives the old one back.
