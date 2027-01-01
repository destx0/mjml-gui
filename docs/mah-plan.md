# .mah: plan and decisions

> Since v1.101 stylesheets are plain CSS: `@import` of project files and
> `var(--name)` from `:root` are written out when an email compiles
> (`src/mah/styles.ts`). Where this plan says SCSS or Dart Sass, it describes
> how it was before; `src/mah/fromSass.ts` converts such a project.

The case for the change is at `/why` (`why/index.html`). This document is the
engineering plan: what `.mah` is, every decision taken so far, how each phase
is built, and how we know a phase is done.

Status: **phases 1–4 implemented** (2026-12-13). **2026-12-14: MJML is gone.**
`libs/mjml/`, the MJML editor components, the MJML → `.mah` importer and
every `.mjml` code path were removed; the app reads and writes `.mah` only.
Older MJML projects are no longer converted on open. The sections below keep
the history of how we got here. Phase 1
measurements are in
`examples/nest-retirement/RESULTS.md`; how to build and read them is in
`examples/nest-retirement/README.md`.

---

## 1. Goals and non-goals

Goals

- One source format that designers edit visually and engineers edit as code,
  with edits in either place flowing back to the other.
- Exported HTML that a person can read and fix: indented, far fewer tables, no
  generated hash classes, no JSON in comments.
- Plain HTML, CSS/SCSS and Velocity wherever possible. New syntax is limited to
  a handful of layout tags and component props.
- The team can add components and layouts for years without touching the
  compiler.

Non-goals (for now)

- MJML compatibility at the source level. MJML templates come in once, through
  a one-way importer (phase 4).
- A general HTML-to-email converter. `.mah` lowers its own layout tags; other
  HTML passes through and is the author's responsibility (the compatibility
  panel warns).

---

## 2. Decisions

Each line is settled unless marked *open*.

### Format

| # | Decision | Why |
|---|---|---|
| F1 | File extension `.mah`. | Chosen by the product owner. |
| F2 | Source is HTML: standard tags, attributes and entities. | Engineers and designers already know it. |
| F3 | Four layout tags: `<box>`, `<row>`, `<col>`, `<btn>`. The standard `<section>` tag is lowered like a full-width `<box>`. | The only places email needs tables or VML. Everything else is ordinary HTML. |
| F4 | Composition: components used by name (`<IconCard icon="…" />` finds `components/IconCard.mah`; `<include src>` still works) and `<content>`. | Reusable components without code. |
| F5 | Velocity is written directly: `#if`, `#elseif`, `#else`, `#end`, `#foreach`, `#set`, `##`, `$var`, `${var}`. | No comment tunnelling, no wrapper tags. |
| F6 | A Velocity directive that starts a line is its own node. Directives mid-line stay part of the text. | Gives the editor and formatter a structure to work with, without restricting where Velocity can be written. |
| F7 | Component props use `{{name}}` and `{{name \| default}}`. | Never collides with Velocity's `${}`; a prop value may itself contain Velocity. |
| F8 | Content areas: `<content />` (default) and `<content name="x" />`; callers target named areas with `into="x"` on a child element. `<content>` may hold fallback children. | Replaces the rejected name `slot`. |
| F9 | Styles live in separate files: `<link rel="stylesheet" href="…scss">` in `<head>`, plus optional `<style>` blocks. `.scss` and `.css` are both accepted. | The owner prefers separate stylesheets; SCSS gives tokens and nesting. |
| F10 | Brand tokens in `styles/tokens.scss`, shared components and utilities in `styles/system.scss`. | A brand refresh is one file. |
| F11 | Responsive behaviour is ordinary `@media` CSS. The compiler adds `!important` to every declaration inside `@media`, because desktop styles are inlined. | Authors write normal CSS and it works in email. |
| F12 | `<row stack-at="767px">` stacks columns below a width; `no-stack` keeps them side by side. Default stack width comes from `<body stack-at>`, else 600px. | Stacking is the one responsive behaviour every email needs. |
| F13 | `<body>` carries email-level settings: `width` (content width, default 600) and `stack-at`. Its `class` and `style` go to the email's root element. | No new wrapper tag. |
| F14 | Raw escape hatches: conditional comments (`<!--[if mso]>…<![endif]-->`) and `<raw>…</raw>` are passed through untouched, in the body and in `<head>` (head directives too). In the head, remote stylesheets (web fonts) stay as `<link>`s, `<link>`/`<style>` with a narrowing `media` stay inside that query, the author's metas replace the compiler's defaults, and `<script>` is dropped with a warning. | Nothing is impossible, only less tidy; a pasted production head compiles as written. |
| F15 | Unknown tags pass through with a warning. | Forward compatible; the author sees it. |
| F16 | **The deliverable is a Velocity template (`.vm`).** `.mah` compiles to email HTML with every Velocity directive and reference kept; Java (the current pipeline) merges each recipient's data. The editor's Export offers "Velocity template · .vm" for every email, and the compiler runs headless for CI builds. | The sending pipeline renders `.vm` in Java today and stays that way. Directives sit on their own lines, so Java Velocity and the editor's preview read the same template. |

### Formatting (source)

| # | Decision |
|---|---|
| S1 | One canonical formatter. Every save goes through it, so untouched blocks stay byte-identical and Git diffs stay small. |
| S2 | Two-space indentation. Block elements one per line. An element containing text or inline elements (`a`, `b`, `img`, `span`…) keeps its content exactly as written. |
| S3 | Attributes stay in author order. A tag longer than 100 characters puts one attribute per line. |
| S4 | One blank line is kept where the author left one or more; no other blank lines. |
| S5 | `<style>`, `<script>`, `<raw>`, `<title>` and comments are kept verbatim. |
| S6 | Guarantee: `format(format(x)) === format(x)` and `parse(format(x))` is structurally equal to `parse(x)`. Tested on every example. |

### Compiler output

| # | Decision | Why |
|---|---|---|
| C1 | `<section>` and `<box>` become one table each: `table > tr > td`. The author's `class` and `style` go on the `td`. A `margin` becomes the padding of a wrapper cell around it (auto sides centre it). Backgrounds also become a hex `bgcolor`. | Outlook-safe padding, borders and fills; Word ignores margins on tables (changed 2026-12-21, see C14). |
| C2 | `<row>` becomes one table with one `td` per `<col>`. Gap is padding on all but the first cell. Stacking uses generated classes (`mah-s767`, `mah-g24`) and one shared media rule per breakpoint and gap. No `tbody`. | About 50 tables per email instead of 187; Outlook keeps desktop columns. |
| C3 | `dir="rtl"` on `<row>` swaps the visual column order (classic `dir` technique); stacking follows source order. | Image-left on desktop, text-first on mobile. |
| C4 | `<btn>` becomes a one-cell table with the link inside. Background, border and radius sit on the cell (`bgcolor`, `mso-padding-alt`), typography and padding on the link; margins become a wrapper cell's padding. With a px `width` and a radius it also gets a VML `v:roundrect` for Outlook. | Bulletproof buttons; rounded in Outlook when sized. |
| C5 | CSS rules without pseudo-classes are inlined onto matching elements and removed from `<style>`. `@media`, `@font-face`, `:hover` and the like stay in `<style>`. Class names stay on elements. | Gmail-safe, readable, media queries still apply. |
| C6 | Cascade when inlining: matched rules by specificity then source order, then compiler-generated declarations, then the element's own `style`, then `!important` declarations. | Same result as a browser. |
| C7 | Output is pretty-printed with the same formatter rules, Velocity directives on their own lines. Never minified by default. | Engineers can read and hotfix it. |
| C8 | Images get `border="0"` and `display:block;border:0` unless the author set display. A `width="212px"` attribute becomes `width="212"`. | Standard email hygiene. |
| C9 | Outlook wrapper: one ghost table at the email width around the content. No per-section ghost tables. | 2 MSO blocks instead of 38 for layout. |
| C10 | Preheader from `<meta name="preheader" content="…">`, emitted as a hidden div. | Plain HTML in the source. |
| C11 | SCSS is compiled with Dart Sass (`sass`). Imports resolve through the project host, so the same code runs in Node and, in phase 2, the browser (lazy-loaded). | One stylesheet pipeline everywhere. |
| C12 | Ordinary HTML comments are author notes: kept in the source, dropped from the output. Conditional comments are kept. | Component docs don't bloat every email. |
| C13 | `<section max-width="1280px">` breaks out of the email width (full-bleed heroes). Content is split into column segments: each run of normal blocks shares one `max-width` div, each wide section gets its own, and each segment has one Outlook ghost table. | Added during phase 1: the Nest hero is wider than the 600px body in today's export. Costs one MSO pair per segment (10 blocks in the Nest email, down from 38). |

| C14 | Spacing is padding: margins on boxes, buttons, lists and rules become the padding of a wrapper `td` (and `@media` margins follow as padding). | Word ignores margins on tables and links. Closes O2. |
| C15 | Lists (`ul`, `ol`) become `role="list"` tables, one row per item with the marker in its own cell as wide as the indent. `<hr>` becomes a table with a top border on a zero-height cell. A numbered list with Velocity lines inside stays HTML (warning `mah/list-velocity`: write the whole list in each branch). A list without padding of its own is indented 40px, like a browser's. | Word indents and spaces lists its own way and draws `<hr>` as a grey rule. |
| C16 | Text styles that cross a table are repeated for Word through classes in an Outlook-only `<!--[if mso]><style>` block (`mah-o0`, …); unitless line heights also get `mso-line-height-alt`. Other clients and their `@media` rules are untouched. | Word doesn't inherit font, size, colour or line height into tables. |
| C17 | Layout pass: each cell's width as Word computes it. Images wider than their place are scaled (warning `mah/img-too-wide`); a cell's `width` attribute includes its padding. Colours in `bgcolor` are always `#rrggbb`. | Word widens columns for wide images and ignores non-hex `bgcolor`. |
| C18 | A `td` with a `background-image` gets a VML `v:rect` + `v:fill` + `v:textbox` (frame for `cover`, tile otherwise); its padding moves to an inner Outlook-only cell. | Word shows no CSS or `background` images. |
| C19 | New tags: `<grid cols gap row-gap>`, `<menu separator item-padding layout>`, `<social size gap>` (`<a icon title>` items), `<video src poster>` (a linked poster image; YouTube thumbnails found from the URL). New attributes: `hide-on="mobile|desktop"` (with `hide-at`), `<row fluid>` (fluid-hybrid: inline-block columns plus Outlook ghost cells; closes O1 per row), `<section full-bleed>`. In the editor these are locked previews edited from the inspector. | Parity with Hyper Elements' primitives, built Outlook-first. |
| C20 | Inline `url()` is written unquoted; the preheader is `aria-hidden` with 30 fillers; the head gets `X-UA-Compatible` and `<o:AllowPNG/>`; generated tables reset `font-size`/`line-height` to `inherit` in `<style>` (quirks mode resets them). `<svg>` and `.svg` images warn (`mah/svg`, `mah/img-svg`). | Gmail and Outlook.com drop a whole `style` with a quoted `url()`; no SVG in Outlook or Gmail. |
| C21 | Neighbouring vertical margins share the larger one (`gaps.ts`), also where one is padding on a cell around a block; phone margins and `hide-on` are followed per screen, Velocity branches by what every one leaves. Margins of rows, grids, menus and data tables from a class become that padding too. | On the canvas margins merge; paddings in the email added up, so gaps came out double. Word drops a table's margins. |

### Open questions (decide at the phase 1 review)

- O1: Is `display:table-cell` stacking (C2) enough, or do we also need the
  fluid-hybrid pattern for Gmail apps that ignore `<style>`? Built as an
  option (`<row fluid>`, C19); the default stays C2 until real test sends.
- O2 (closed 2026-12-21 by C14: spacing is wrapper padding). Was: `margin` on tables for vertical spacing (C1): confirm in Outlook desktop.
  Can I email lists margin as supported in Outlook for Windows, except that
  a background on the same element paints into it; a box puts its margin
  on the table and its background on the cell (tested). `@media` margins on
  a box's class follow the margin to the table through a generated class.
- O3: Should the inspector write classes or inline `style` by default?
  (Recommendation: classes from `system.scss` for anything reusable,
  inline `style` for one-offs.)

---

## 3. Architecture

```
src/mah/
  ast.ts        node types shared by every stage
  parse.ts      .mah source → AST (+ diagnostics with line/column)
  format.ts     AST → canonical source text; also pretty-prints output HTML
  include.ts    <include>/<content>/{{props}} expansion
  css.ts        CSS parser, specificity, inliner (css-select over the AST)
  styles.ts     stylesheet loading: <link>, <style>, SCSS via Dart Sass
  lower.ts      layout tags → email HTML tree
  post.ts       after-inline passes: bgcolor, buttons and VML, images
  compile.ts    the pipeline; returns html, diagnostics and stats
  index.ts      public API
```

Pipeline: `parse → expand includes → lower → load styles → inline → post-passes → print`.

The host interface (`readFile(path)`) is the only I/O. Node tests use the file
system; the editor will use the open project's in-memory files.

Kept from today and reused later: Velocity preview (`src/templating/velocity.ts`),
compatibility audit (`src/compat/htmlAudit.ts`), Outlook preview, send panel.

---

## 4. Phases

### Phase 1: prove the format (no editor changes)

Build

1. `src/mah/` as above, with unit tests for each stage.
2. `examples/nest-retirement/`: the Nest retirement email rebuilt in `.mah`
   (`emails/Retirement.mah`), its components (`components/*.mah`), styles
   (`styles/tokens.scss`, `styles/system.scss`) and sample data.
3. A benchmark test that compiles it, renders every data scenario with
   Velocity, compiles today's MJML demo the same way, and writes
   `examples/nest-retirement/out/` plus `RESULTS.md`.

Done when

- Every example file is canonical (`format(src) === src`).
- Each scenario's visible text matches today's export (word-level, ≥ 99%).
- The compiled file is under 102 KB pretty-printed and has fewer than half
  of today's 187 tables.
- No `error`-level findings from the compatibility audit.

Review: source and compiled HTML side by side, plus `RESULTS.md`. If the
numbers don't hold, stop here.

Result (2026-12-12): all four criteria met. Template 99.6 → 71.5 KB,
tables 187 → 50, longest line 9,205 → 1,430 chars, Outlook blocks 38 → 10,
100% identical visible text in all four scenarios, no audit findings.
Recipients get 35–47 KB instead of 53–70 KB. Visual check: headless
Chromium at 1000px and 390px, side by side with today's export.

### Phase 2: move the editor onto .mah

Built in steps; `.mjml` files keep working on the old path throughout.

**2a (built 2026-12-12): .mah files open in the editor.**

- `.mah` emails and components sit next to `.mjml` ones (`emails/Retirement.mah`);
  stylesheets live in `styles/`. Files ▸ + ▸ ".mah demo email" adds the Nest
  example (generated into `src/mah/editor/demoFiles.ts` by `tools/gen-mah-demo.js`).
- GrapesJS types for `box`/`section`, `row`, `col`, `btn`, `include`, Velocity
  lines and author comments (`src/mah/editor/`). Rows and columns render the
  compiler's own table cells (shared `rowInfo`/`colCell`), so stacking matches
  the export; the canvas loads the compiled SCSS.
- Save: canvas → AST → formatter. Opening and saving without edits is byte
  identical (tested on every example file).
- `cmdGetMjml` / `cmdGetMjmlToHtml` defer to `.mah` while a `.mah` file is
  open, so export, test sending, data preview and the audit use `compileMah`.
- Export: "Velocity template · .vm" (all emails) and ".mah" source.
- Code dock: `.mah` source with its formatter and diagnostics (warnings never
  block Apply). Dart Sass loads on demand as its own chunk.

**2b (built 2026-12-12): editing parity.**

- Code ⇄ canvas selection sync: `parseMah(src, { positions: true })` records
  each node's range (`nodePositions`); a component's child-index path finds
  its node and back (`src/mah/editor/sourceMap.ts`).
- Elements shows `.mah` blocks only while a `.mah` file is open (`mahb-…`):
  section, box, 2/3 columns, icon + text, heading, text, button, image,
  divider, spacer, `#if` / `#if-#else` / `#foreach` / `#set`, and one
  `<include>` block per project component.
- Design panel for `.mah` (`src/mah/editor/inspector.ts`): per-tag layout
  fields (section/box width and align; row gap, valign, stacking, order,
  + Column; col width; btn href/width/align/full-at; img; links), author
  classes with project suggestions, inline style fields, every attribute,
  include props, and a code field for Velocity lines and comments. With
  nothing selected: title, preview text, body width / stack-at / class.
  Edits go through `mahAttrs` and are undoable.
- Rich text works on `.mah` text and buttons; Velocity refs survive edits
  (checked in Chromium).
- Dart Sass's browser build leaks globals and enumerable `Function.prototype`
  helpers that broke Monaco's loader; `ensureSass` cleans them up.

**2c (built 2026-12-12): MJML leaves the main path.**

- New projects start with the Nest email in `.mah` (`Welcome.mah`, its
  components and stylesheets). Files ▸ + ▸ "Blank email" creates a `.mah`
  email linking `styles/basic.scss` (self-contained, written once per
  project); "Demo email" is the Nest `.mah` email. "Blank MJML email" and
  "MJML demo email" stay for now; `libs/mjml/` is still loaded for them and
  for the importer (phase 4).
- Base names are unique across formats (`Welcome` and `Welcome.mah` can't
  both exist: sample data is keyed by the base name).
- The compatibility audit, the Data tab and the logic variable picker read
  the email with includes expanded and stylesheets compiled
  (`templateSource`), so components and SCSS are covered.
- Dark mode for `.mah`: the settings live in the file, as a generated
  `<style>` in `<head>` (`mahmail:dark` meta comment) targeting the
  compiler's structure (`[role="article"]`, inline backgrounds), so no
  classes are needed. The canvas ignores that block (the Dark toggle
  previews it); export adds the `color-scheme` meta tags.
- Java check: `npm run test:java` downloads Apache Velocity 2.4.1
  (`tools/java-velocity/fetch.sh`) and renders the `.vm` export for every
  scenario with `Render.java`; output equals the editor's velocityjs preview
  (whitespace aside). Skipped when no JDK or jars.

Done: the demo project opens, edits and exports in `.mah` (the export runs
`compileMah`, no MJML), the `.vm` renders in Java Velocity for every
scenario, and the existing tests pass.

### Phase 3: connect the panels (built 2026-12-13)

- Style picker reads compiled classes from `system.scss` (`src/mah/editor/tokens.ts`),
  grouped by category (Type, Buttons, Boxes, Utilities) with visual swatches
  and summaries; colour fields (brand palette popover) and spacing fields
  (Padding, Gap) offer `$variables` from `tokens.scss` (with spacing tokens
  added to Nest's `tokens.scss` and starter `basic.scss`).
- Responsive editing (`src/mah/editor/responsive.ts`): Desktop edits write
  inline `style`; Tablet and Mobile edits write plain `@media (max-width: Npx)`
  rules into the email's own `<head><style>` block (never mutating shared
  `system.scss`), reading breakpoints from `$bp-mobile` / `$bp-tablet` in
  `tokens.scss`. Reuses unique element classes or allocates a clean `<tag>-N`
  class when shared, synced with the viewport dock override dots, tier strip,
  and undo/redo.
- Logic panel (`src/mah/editor/logic.ts`): edits `.mah` directive nodes
  (`#if`, `#elseif`, `#else`, `#foreach`, `#set`, `#end`) with the visual
  condition/loop builder (`Builder ⇄ Code`), Data-tab variable autocomplete,
  nesting-aware sibling branch navigation, `+ Else if` / `+ Else`, remove
  branch, and unwrap.
- Components: `components/*.mah` blocks stay in sync when project files
  change (`updateMahFiles`), inspector builds typed fields (`color`, `image`
  with asset picker, `url`, `text`) from `{{props}}` plus an "Edit" link to
  the component file, and `<content />` / `<content name="x" />` areas mount
  as live `mahl-slot` drop targets inside frozen component chrome with
  round-trip `into="x"` serialization and code ⇄ canvas source mapping.

### Phase 4: import and roll out (importer & rollout built 2026-12-13)

- One-way MJML → `.mah` importer (`src/mah/importMjml.ts`, using `MJMLParser`
  from `libs/mjml/`): converts standard MJML and mahMail extensions
  (`mah-row`, `mah-box`, `mah-dot`, `mj-icon-card`, `mj-component`,
  `mah-if`/`mah-each`, `<!--[vm …]-->`, responsive meta → `@media` rules,
  dark mode, visibility, `<mj-class>` / `presets.mjml` → `tokens.scss` +
  `system.scss`) into canonical `.mah`. Tested against the full Nest
  `DEMO_EMAIL` across every Velocity scenario.
- `.mah` is the default for new emails, new components, and pasted/dropped
  imports (`.mah`, `.mjml`, `.vm` convert one-way to `.mah`); legacy MJML
  projects import automatically on open (`project.importMjmlProject()`,
  committing originals to git History first).
- Follow-ups (built 2026-12-13):
  - Headless CLI for CI (`tools/mah-cli.js`, `src/mah/cli.ts`; `npm run mah`
    or the `mah` bin): `mah build <project|file> [--out dir] [--ext .vm|.html]
    [--stdout]`, `mah check` (canonical format + compile, exits 1 on errors),
    `mah format [--write]`.
  - Stylesheets in the app: a Styles group in the Files dropdown lists
    `styles/**/*.scss|css`; the stylesheet editor checks the draft with Sass
    as you type, and saving refreshes the canvas, Style picker and tokens.
    New and delete (with a warning naming the emails that link it).
  - Create component (`⌥⌘K`) for `.mah`: a box, row, button or block becomes
    `components/<Name>.mah` and a `<Name />` tag takes its place.
  - Shared library for `.mah`: "Add to library" copies a component and the
    components it includes; library `.mah` components show under Library in
    Elements and are copied into the project when dropped.
- Gap fixes against the production template (2026-12-13; the importer for
  legacy HTML is still open):
  - Compiler: head pass-through (F14), selective `mso-line-height-rule:
    exactly` (tight lines and spacers only), `@media` box margins.
  - Nest example matches production spacing within a few px at 500, 820 and
    1400 px wide (paragraph gaps follow the line height, 40/24 px section
    gaps, logo and hero padding, legal text 18/28); links match production.
  - Data panel: branch coverage ("Branches: 42 of 46 reached") and Cover,
    which searches for data that reaches the missed `#if`/`#elseif`/`#else`
    bodies and adds those scenarios (`src/templating/coverage.ts`).
  - Delivery audit: `javascript:`, empty/`#`, `http://` and raw-space links.
  - Compiled Sass is cached by the content of every file it read (memory +
    IndexedDB); an unchanged project opens without loading Sass.
  - Benchmark: link parity, and `MAHMAIL_BENCHMARK_HTML=<file>` compares
    against the production template (numbers only in `production.json`).
- Remaining manual verification: real test sends to Gmail (web, iOS,
  Android), Outlook (desktop, web), and Apple Mail (see open questions O1, O2).
  After they pass, `libs/mjml/` can shrink to the parser the importer needs.

---

## 5. Risks

| Risk | Mitigation |
|---|---|
| We own a compiler. | It lowers four tags plus `<section>`; everything else passes through. Fixture emails compile on every change. |
| Outlook regressions. | Phase 1 output checked with the Outlook preview and real sends before phase 2. |
| Noisy diffs from visual edits. | Every save goes through the canonical formatter. |
| Dart Sass weight in the browser. | Lazy-load only when a stylesheet misses the compile cache; plain `.css` needs no Sass. |
| Existing MJML templates. | Converted one way on import or when their project opens; the MJML stays in History. |
