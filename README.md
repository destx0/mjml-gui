# mahMail

[![build](https://github.com/destx0/mjml-gui/actions/workflows/build.yml/badge.svg)](https://github.com/destx0/mjml-gui/actions)

A local-first visual editor for [MJML](https://mjml.io/) emails, with
Velocity / Marketo templating. Your emails are plain `.mjml` files in a
folder you pick, and each project is a git repository. Nothing leaves your
machine.

It started as a fork of [GrapesJS MJML](https://github.com/GrapesJS/mjml) and
is now a standalone app built on a vendored GrapesJS core
(`libs/grapesjs-core`). Runs in Chromium-based browsers, which have the File
System Access API.

## Features

**Editing**
- Drag-and-drop canvas, rendered live by the official MJML compiler
  (`mjml-browser`).
- **Responsive styles, mobile first.** The Mobile values are ordinary MJML
  attributes, so they are inlined and Outlook sees them. Tablet and Desktop
  overrides export as `min-width` media queries.
- One top-bar **device switch** covers the preview width and the tier you
  edit. Breakpoints are editable.
- **Code view** (Monaco): editable MJML, read-only HTML, docked or
  fullscreen. Edits flow both ways.
- **Text styles and presets** (`mj-class`), plus **linked components**
  (`<mj-component ref="Header">`) shared across emails and projects through a
  Library.
- Extra blocks: **icon card** and **feature card**, built from standard MJML
  so they re-import as editable.
- Self-hosted **web fonts**, embedded in exported emails. Only the families
  and weights an email uses are included.

**Projects**
- **Workspace** in a folder on disk or in browser storage (OPFS).
  Projects hold emails, components, presets and images.
- **Git history:** Save version (⌘S) commits. History lets you preview,
  compare (visual or code), restore and discard. Branches can be created,
  switched and merged.
- Picks up edits made elsewhere (VS Code, the git CLI) when the window
  regains focus. **Open in VS Code** opens the file or folder.
- **Addresses** for everything: `/projects/<id>/emails/<name>`, `/library`,
  `/compatibility/<feature>`. Back and Forward work as expected.

**Templating** (Velocity + Marketo `{{lead.Field:default=x}}` tokens)
- A directive between elements is written as a VM comment, styled after
  Outlook's MSO conditionals:

  ```html
  <mj-body>
    <!--[vm #if($lead.Country == "US")]-->
    <mj-section>…Hi {{lead.First Name:default=there}}…</mj-section>
    <!--[vm #end]-->
  </mj-body>
  ```

  Directives show as markers on the canvas. Add them with *Show only if…* or
  *Repeat for each…*, or from Elements → Logic.
- **Import** converts bare directives and `<mj-raw>#if</mj-raw>`.
  **Export** turns VM comments back into plain Velocity, so the HTML is ready
  for Marketo.
- The code view understands Velocity:
  - highlighting
  - `#if` / `#else` / `#end` chain matching
  - unclosed-block errors
  - hovers
  - folding
  - `vm-*` snippets
- **Preview with data:** sample data is edited as a tree (or as JSON),
  with several test scenarios. Variables the email reads but the data lacks
  are listed.

**Shipping**
- **Compatibility:** checks the email against caniemail.com data for the
  inboxes you pick. The code view marks each problem line with where it
  fails ("Fails in Outlook Windows"); hovering shows what works, what only
  partly works and why, and what to use instead. The Design panel lists the
  same problems. The searchable Compatibility page shows every feature's
  support per client.
- **Email client previews:** see the email as Classic Outlook, Outlook.com,
  Outlook for Mac, Gmail (web, Android and iPhone apps), Apple Mail (Mac and
  iPhone), Yahoo Mail and AOL Mail draw it, with dark mode where it was
  measured. Pick a client in the viewport dock to swap the canvas for a
  read-only render that redraws as you edit. You can also open one client
  full screen, or compare them all side by side. The Design panel lists what
  the client removed or changed. The renders come from the
  [Hyper Elements](https://github.com/hyper-elements/hyper-elements) client
  models (`@hyper-elements/email-client-models`, free to use under its own
  licence). They run locally, and nothing is sent.
- **Export checks** catch common problems:
  - unmatched directives
  - tokens without a default
  - links to nowhere
  - missing alt text
  - missing preview text
- Export formats: HTML, Copy HTML, `.eml` with project images embedded as
  `cid:`. **Send a test** when the server has a mail key (see below).

## Getting started

```sh
npm install
npm start          # dev server with the full app
```

Open the printed URL in Chrome, Edge or another Chromium browser, then pick a
workspace folder (or use browser storage).

| Script | What it does |
| --- | --- |
| `npm start` | Dev server (webpack, history fallback for app routes) |
| `npm run build:app` | Static production build in `dist-app/` |
| `npm run build` | Library build of the plugin in `dist/` |
| `npm test` | Jest test suite |
| `npm run lint` | ESLint on `src` and `dev` |

## Hosting

`dist-app/` is static files. Any server works, as long as it serves
`index.html` for app routes (`/projects/…`, `/library…`, `/compatibility…`).

**Test sends** go through `tools/mail-api.js` (`GET`/`POST /api/send`), which
the hosting server mounts. It uses the [Resend](https://resend.com) API:

- The key lives only on the server, in a git-ignored `.env`. See
  `.env.example` for `RESEND_API_KEY`, `MAIL_FROM`, `ALLOWED_RECIPIENTS` and
  the rate limits.
- Without it, the app simply doesn't offer sending.

## Workspace layout

```
my-emails/                   ← the workspace folder
  _library/                  ← shared components, presets, text styles (own repo)
  spring-sale/               ← a project (git repo)
    emails/Welcome.mjml
    emails/Welcome.data.json ← sample data / test scenarios
    components/Header.mjml   ← used as <mj-component ref="Header">
    presets.mjml             ← <mj-class> presets and text styles
    assets/logo.png
    project.json
```

To share a project, push it with the git CLI to any remote.

## Project structure

| Path | Contents |
| --- | --- |
| `src/` | `grapesjs-mjml` plugin: MJML components, blocks, Design panel, device bar, code view, export |
| `src/responsive/` | Per-breakpoint overrides and their export to `<mj-style>` |
| `src/templating/` | Template language interface, Velocity + Marketo, markers, data preview |
| `src/compat/` | Compatibility: analyzer, data, page |
| `src/codeEditor/` | Monaco code view, MJML language, VM highlighting |
| `src/library/` | Presets, text styles, linked components |
| `src/workspace/` | `grapesjs-mjml-workspace` plugin: projects, git, files, router, UI |
| `libs/grapesjs-core/` | Vendored GrapesJS fork |
| `dev/`, `index.html` | App entry |
| `tools/` | App build, caniemail data build, mail API |
| `fonts/` | Self-hosted web fonts (see `fonts/README.md`) |
| `PROGRESS.md` | Log of each change, with the decisions made |

Commercial fonts are never committed. `fonts/hurme/` is git-ignored, and
without it the editor falls back to Mulish or Arial.

## Using the plugins

Both plugins can be used in your own GrapesJS setup:

```js
import grapesjs from 'grapesjs';
import mjml from 'grapesjs-mjml';               // src/
import workspace from 'grapesjs-mjml-workspace'; // src/workspace (optional)

grapesjs.init({
  container: '#gjs',
  plugins: [mjml, workspace],
  pluginsOpts: {
    [mjml]: { templateLanguage: 'velocity', theme: 'dark' },
  },
});
```

Main `grapesjs-mjml` options (all listed in `src/types.ts`):

| Option | Description | Default |
| --- | --- | --- |
| `templateLanguage` | `'velocity'`, or `false` to turn templating off | `'velocity'` |
| `responsive` | `{ breakpoints: { tablet, desktop }, startTier }` | `{ tablet: 480, desktop: 768 }`, `'mobile'` |
| `webFonts` | Self-hosted fonts (`{ family, fallback, faces: [{ url, weight }] }`) | `[]` |
| `fonts` | Font CSS URLs for the exported head | `{}` |
| `theme` | `'dark'`, `'light'` or `'system'` (the toggle choice wins) | `'dark'` |
| `codeDock` | Code view (`startOpen`, `side`, `width`) | closed, left |
| `eml` | `.eml` headers and filename | — |
| `mjmlParser` | Custom `mjml-browser` instance | built in |
| `customComponents` | Extra component definitions | `[]` |
| `blocks` / `block` | Which blocks to add / per-block options | all |
| `preMjml` / `postMjml` | Text around the MJML in export | `''` |

`grapesjs-mjml-workspace` options:
- `autoStart: false` lets you start it yourself.
- `routing: false` turns off URL addresses.

## License

BSD 3-Clause. Based on GrapesJS MJML by Artur Arseniev; see `LICENSE`.
Caniemail data is MIT; Mulish is SIL OFL 1.1.
