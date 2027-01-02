# mahMail

[![build](https://github.com/destx0/mjml-gui/actions/workflows/build.yml/badge.svg)](https://github.com/destx0/mjml-gui/actions)

A local-first visual editor for HTML emails, with Velocity
templating. Your emails are plain `.mah` files (HTML-like markup with a few
layout tags, styled with plain CSS) in a folder you pick, and each project is a
git repository. Nothing leaves your machine. The `.mah` format and its
compiler are described in `docs/mah-plan.md`.

It started as a fork of [GrapesJS MJML](https://github.com/GrapesJS/mjml) and
is now a standalone app built on a vendored GrapesJS core
(`libs/grapesjs-core`). Runs in Chromium-based browsers, which have the File
System Access API.

## Features

**Editing**
- Drag-and-drop canvas, rendered live by the `.mah` compiler (`src/mah/`):
  `<row>`/`<col>` become Outlook-safe tables, `<box>` and `<btn>` get VML
  fallbacks, and CSS is inlined.
- **Dragging that shows the result.** Blocks slide aside while you drag. Slow
  down on a block to combine the two (icon + text: a card; text + picture: text
  on the picture…), Tab for the next result; on its edge: side by side. Alt
  copies, Shift/Ctrl + click takes several, Alt + arrows does it all by
  keyboard. Afterwards: another result, or the same for the cards next to it.
- **Several blocks at once:** Ctrl+click or Shift+click blocks, and the Design panel
  sets colour, size, font, spacing or class for all of them; what differs says *Mixed*.
  Enter writes in all selected texts at once.
- **Quick by hand and keyboard:** number fields take sums (`24*2`, or `*2` on each
  block's own value) and drag by their name (Shift faster, Alt finer); the number
  keys set opacity (5 is 50%); Ctrl+click picks a part of a component straight away;
  after duplicating, grouping or inserting, a small bar has its numbers (F9 brings it back).
- **Search that forgives typos** in every search field. Ctrl+P also has favourites
  (Ctrl+D) and a calculator (`600/3 - 16`, `18pt in px`). What you click tells its
  shortcut, three times at most.
- **Find and replace on the canvas** (Ctrl+F, Ctrl+H): words are found across bold and
  links, in components too; links and Velocity code are left alone unless you search for `$name`.
- **Spacing by hand:** drag the numbers on the canvas (padding, margin, the gap
  between columns) and the lines between columns.
- **Responsive, desktop first.** Desktop values are inlined so Outlook sees
  them; columns stack below the email's `stack-at` width.
- One status-bar **device switch** covers the preview width.
- **Code view** (Monaco): editable `.mah` with inline diagnostics, read-only
  HTML, docked or fullscreen. Edits flow both ways.
- **Text styles and tokens** from the project's CSS (`:root { --brand: … }` in `styles/tokens.css`),
  plus **components** (`components/Footer.mah`, used as `<Footer />`) shared
  across emails and projects through a Library.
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

**Inspector** (bottom panel, `Alt+I`)
- The arrow before the tabs (`Ctrl+Shift+C`) picks an element on the canvas.
- The email's own elements, and their styles as written: `$variables`, file and
  line. What you change goes into the email or its stylesheet, for every element
  with that class or only this one. **Why** says which rule wins and what it
  overrules. Studio has the same one (`src/inspect/`).
- Chrome's DevTools are one click away, at its top right.

**Templating** (Velocity)
- Directives are written as plain Velocity, on their own lines:

  ```html
  <body width="600">
    #if($lead.Country == "US")
    <p>Hi $lead.FirstName</p>
    #end
  </body>
  ```

  Directives show as brackets with their code beside the email; drag the `#if` to move all of it, a bracket or `#else` to move that branch. Add them with *Wrap in #if…* or
  *Wrap in #foreach…*, or from Elements → Logic.
- **Export** keeps the directives as they are, so the HTML (or `.vm` for
  Java Velocity) is ready to send.
- The code view understands Velocity:
  - highlighting
  - `#if` / `#else` / `#end` chain matching
  - unclosed-block errors
  - hovers
  - folding
  - Velocity (`#if … #end`, as it is or in a comment): folds, its branches light up
    together, and blocks that aren't closed or conditions Velocity can't read are errors
  - `vm-*` snippets
- **Checks** in `.mah` code, with a fix on `Ctrl+.` where it is clear: values and sizes that
  can't work, props a component doesn't have, unknown tags, attributes set twice.
  Hints for classes no stylesheet has and `$variables` the test data doesn't give.
  Shift+F12 lists every use of a component, a prop or a class in the project; F2 renames
  it everywhere, as one undo step (the shared library only after you agree).
- **Autocomplete** in `.mah` code: tags, attributes and their values,
  components and their props, CSS classes and properties, `$variables`,
  Velocity after `#`.
- **Hover** a tag, attribute or component in `.mah` code to see what it does;
  click a property or value there to add or set it. `Ctrl+.` changes the tag
  (add a column, wrap it, fix a misspelled name), `Alt+Enter` lists what it takes.
- **Add variable:** in the text toolbar, on a right-click in a text, or by
  typing `$`. A variable without a value shows a sample in the Data panel
  and in the preview; type over it to use your own.
- **Named conditions:** *#if* on any block picks one of the project's
  conditions ("VIP customers").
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
  measured. Gmail, Outlook.com, Yahoo and AOL also have a widescreen view
  (1440 px). Pick a client in the viewport dock to swap the canvas for a
  read-only render that redraws as you edit. You can also open one client
  full screen, or compare them all side by side. The Design panel lists what
  the client removed or changed. The renders come from the
  [Hyper Elements](https://github.com/hyper-elements/hyper-elements) client
  models (`@hyper-elements/email-client-models`, free to use under its own
  licence). They run locally, and nothing is sent.
- **Export checks** catch common problems:
  - unmatched directives
  - links to nowhere
  - missing alt text
  - missing preview text
  - dead links and images: *Check* opens each address once (needs internet)
  - no language, layout tables read out as data, links with nothing in them
- `npm run mah -- check <project>` runs every check in a terminal or CI, and
  `--urls` opens the links and images too. A folder of `.vm` / `.html` emails
  (a Studio folder) is checked the same way.
- `npm run mah -- cases <folder> --out <dir>` renders every email with every
  test case and says which ones changed since the last time, and where.
  `--compare` writes nothing and exits 1 when anything differs.
- Export formats: HTML, Copy HTML, `.eml` with project images embedded as
  `cid:`. **Send a test** when the server has a mail key (see below).
- **Final Touch** (`/final-touch`): one email's HTML and what the tools make of
  it side by side, every repair and clean-up switch beside them, each with what
  it did. Copy or download the output, or send it from the header.
- **Email forensics** (`/forensics`): drop any `.eml` or `.msg` to see who
  vouches for it (SPF, DKIM, DMARC, ARC), the servers it passed, its hidden
  pixels and counted links, what it was built with, and its MIME parts. Clone
  it into Studio or as `.mah`, without the trackers. Nothing in it is loaded
  from the web until you ask.
- **Review pages**: the email as one HTML file (test cases, inboxes, mobile,
  dark mode) that anyone opens offline, comments on by clicking, and approves.
  The small `.review.json` they send back is dropped anywhere in mahMail.

## Getting started

```sh
npm install
npm start          # dev server with the full app
```

Open the printed URL in Chrome, Edge or another Chromium browser, then pick a
workspace folder (or use browser storage).

| Script | What it does |
| --- | --- |
| `npm start` | Vite dev server on :8080 (history fallback for app routes) |
| `npm run build:app` | Vite production build of the app in `dist-app/` |
| `npm run serve` | Serve `dist-app/` and its APIs on :24817 (`tools/serve.js`, Node built-ins only) |
| `npm run package:app` | Build, then zip a portable, offline copy in `dist-pkg/mahmail-app.zip` |
| `npm test` | Vitest test suite (happy-dom) |
| `npm run lint` | Oxlint on `src` and `dev` |

## Hosting

"Check links and images" needs `tools/serve.js` (`POST /api/check-urls`,
`tools/url-check-api.js`): it opens public http(s) addresses only, and
returns their status, never their content.

`dist-app/` is static files. Any server works, as long as it serves
`index.html` for app routes (`/projects/…`, `/library…`, `/compatibility…`, `/releases`).

**In the browser.** After the first visit a service worker (`tools/sw.js`,
filled in by the build) opens the app from the browser's own copy, offline
too. Pages still ask the server first, so an update shows on the next load.
The build also writes a Brotli copy (`.br`) beside each text file, which
`tools/serve.js` sends to browsers that take it. The portable copy leaves
those out. Files a build replaces stay in `dist-app-old/` for a week, for tabs
still open on it. Server addresses that aren't the app's (`/api/…`, `/install`,
downloads) are listed in `tools/sw.js`: add new ones there.

**Test sends** go through `tools/mail-api.js` (`GET`/`POST /api/send`), which
the hosting server mounts. It uses the [Resend](https://resend.com) API:

- The key lives only on the server, in a git-ignored `.env`. See
  `.env.example` for `RESEND_API_KEY`, `MAIL_FROM`, `ALLOWED_RECIPIENTS` and
  the rate limits.
- Without it, the app simply doesn't offer sending. On the computer running
  the server, Settings → Sending (or Send test → Set up sending) pastes a key,
  sender and allowed recipients into that `.env` (`/api/send/settings`;
  read-only through a proxy or the Cloudflare Tunnel).

**AI agents (MCP).** The server measures emails for agents on the same
computer: `http://localhost:24817/mcp` (Streamable HTTP), or plain JSON at
`/api/xray`. It draws an email in a hidden Chrome, Edge or Chromium (`CHROME`
sets which) as each inbox shows it, and answers with sizes, colours, corners,
fonts and distances, what each distance is made of, and an X-ray picture
(`src/xray/`, `tools/xray-api.js`). `/install` has a prompt an agent connects
itself with; in Claude Code:
`claude mcp add --transport http --scope user mahmail http://localhost:24817/mcp`.
Requests through a proxy or the Cloudflare Tunnel are refused: agents name
files by path. Classic Outlook isn't measured.

**Portable copy.** `npm run package:app` writes `dist-pkg/mahmail-app.zip`:
the built app (no source maps) and `tools/serve.js` with its APIs, no `.env`
(the key and sender are set in Settings on that PC). On any PC with Node 18+
(Windows included): unzip, then `node serve.js --open`. No npm install, no
internet: Monaco, fonts and icons are all bundled. `node update.js --shortcuts`
adds it to the Windows Start menu. On Windows with Office, picking Word or
Outlook as an inbox starts the real Classic Outlook render worker (Windows
PowerShell; `--no-worker` leaves it out).

**On this computer** the server is more than files (`tools/daemon/`): it opens
folders (no permission prompts), tells the page what changes in them, runs Git
(the computer's own, or the one in the app), passes real Outlook renders on and
keeps them (`data/render-cache/`), and keeps the settings (`data/settings.json`).
Only pages on `http://localhost` of the same computer may use it; through a
proxy or tunnel it isn't there, and the browser opens folders itself (Chrome and
Edge). `MAHMAIL_DATA` puts `data/` elsewhere.

## Workspace layout

```
my-emails/                   ← the workspace folder
  _library/                  ← shared components and styles (own repo)
  spring-sale/               ← a project (git repo)
    emails/Welcome.mah
    emails/Welcome.data.json ← sample data / test scenarios
    components/Header.mah    ← used as <Header />
    styles/tokens.css        ← colors, spacing, breakpoints
    styles/system.css        ← text styles and classes
    fonts.json               ← self-hosted web fonts
    assets/logo.png          ← referenced as cid:logo
    project.json
```

To share a project, push it with the git CLI to any remote.

## Project structure

| Path | Contents |
| --- | --- |
| `src/` | `mahmail` plugin: Design panel, device bar, code view, export |
| `src/mah/` | `.mah` parser, formatter and compiler; `src/mah/editor/` puts it on the canvas |
| `src/responsive/` | Breakpoints and the device switch |
| `src/templating/` | Template language interface, Velocity, markers, data preview |
| `src/compat/` | Compatibility: analyzer, data, page |
| `src/codeEditor/` | Monaco code view, `.mah` language, VM highlighting |
| `src/library/` | Library context: project assets and web fonts |
| `src/workspace/` | `mahmail-workspace` plugin: projects, git, files, router, UI |
| `libs/grapesjs-core/` | Vendored GrapesJS 0.23.9, ours to modify (see its `FORK.md`) |
| `dev/`, `index.html` | App entry |
| `tools/` | App build, caniemail data build, mail API |
| `fonts/` | Self-hosted web fonts (see `fonts/README.md`) |
| `PROGRESS.md` | Log of each change, with the decisions made |

Commercial fonts are never committed. `fonts/hurme/` is git-ignored, and
without it the editor falls back to Mulish or Arial.

## How the app starts

`dev/main.ts` starts the pages (`src/app/start.ts`) on a small editor object
with events and commands only (`src/app/appEditor.ts`). When an email opens,
`dev/editor.ts` loads: GrapesJS becomes that same object, with the .mah plugin
and the workspace's panels around it (`src/app/editor.ts`). Nothing `start.ts`
imports may import GrapesJS or the .mah editor, or every page waits for them.

## Using the plugins

Both plugins can be used in your own GrapesJS setup:

```js
import grapesjs from 'grapesjs';
import mahmail from './src';
import workspace from './src/workspace'; // optional

grapesjs.init({
  container: '#gjs',
  plugins: [
    { id: 'mahmail', plugin: mahmail },
    { id: 'mahmail-workspace', plugin: workspace },
  ],
  pluginsOpts: {
    mahmail: { templateLanguage: 'velocity', theme: 'dark' },
  },
});
```

Main `mahmail` options (all listed in `src/types.ts`):

| Option | Description | Default |
| --- | --- | --- |
| `templateLanguage` | `'velocity'`, or `false` to turn templating off | `'velocity'` |
| `responsive` | `{ startTier }`: the device the canvas opens on | `'base'` (desktop) |
| `webFonts` | Self-hosted fonts (`{ family, fallback, faces: [{ url, weight }] }`) | `[]` |
| `theme` | `'dark'`, `'light'` or `'system'` (the toggle choice wins) | `'dark'` |
| `codeDock` | Code view (`startOpen`, `side`, `width`) | closed, left |
| `eml` | `.eml` headers and filename | — |

`mahmail-workspace` options:
- `autoStart: false` lets you start it yourself.
- `routing: false` turns off URL addresses.

## License

BSD 3-Clause. Based on GrapesJS MJML by Artur Arseniev; see `LICENSE`.
Caniemail data is MIT; Mulish is SIL OFL 1.1.
