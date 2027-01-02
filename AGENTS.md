# AGENTS.md — grapesjs-mjml

## User communication
- The user normally dictates via text-to-speech and rambles.
- Interpret intent, don't take every aside literally. Restate the core request
  back concisely before acting.
- Prefer short, direct confirmations. Ask only load-bearing clarifying
  questions.
- Default to planning (outline approach, files, risks) before implementing
  larger features.

## Hosted app & shipping
- The standalone production app is served from `dist-app/` on `http://localhost:24817`
  by the `mahmail.service` systemd user service (exposed via Cloudflare Tunnel).
  The server is `tools/serve.js` (Node built-ins only); `~/.local/bin/mahmail-serve`
  just requires it.
- The portable copy (for an offline Windows PC with Node, no npm install, no
  .exe): `npm run package:app` builds and writes `dist-pkg/mahmail-app.zip`;
  there it runs with `node serve.js`. Keep the app offline-ready: no CDN or
  other remote URL the app loads at runtime (bundle or self-host it instead).
- After finishing and verifying code changes, always:
  1. Update the Release Log (`src/releases/data/`, at the top of the first era
     in `src/releases/data/index.ts`) with a user-facing entry matching the new
     version (same version as `package.json`, without the `v`) in the same
     commit.
  2. Commit the changes (every commit bumps the version: see below) and push
     to `main`.
  3. Rebuild the whole app and its package with `npm run package:app` (it runs
     `vite build`, so `dist-app/` and the hosted app update immediately; no
     service restart needed unless `tools/serve.js`, the APIs it loads,
     `mahmail-serve` or `mahmail.service` changed).
     The same build also writes `dist-pkg/mahmail-update.zip` (no `.env`), the
     same files as `mahmail-update.br` (Brotli, smaller: what `update.js` asks
     for; copies from before v1.60.3 and `install.ps1` read the zip) and
     `latest.json`, which the hosted server serves at `/api/update/`: on the
     office PC, `node update.js` installs it. `tools/serve.js` changed? Restart
     `mahmail.service` so the hosted app serves the update route.
  4. Upload the package with the pugg CLI (`pugg-upload` skill):
     `pugg dist-pkg/mahmail-app.zip` and give the user the printed link.
     The zip carries the commercial Hurme fonts but never a `.env` (the key,
     sender and recipients are set in Settings on that PC): share the link
     only with the user, never commit `dist-pkg/`.

- Studio's painted artworks (`artwork/`, painted by `tools/foot-art/`) are a
  download, never part of the app or its package: `tools/artwork-api.js` serves
  them at `/api/artwork/`, and a portable copy fetches them through its server.

## Stylesheets
- Plain CSS only, nothing compiles Sass at runtime (`sass` is for GrapesJS's own
  UI styles at build time). `src/mah/styles.ts` puts local `@import`s in place and
  writes `var(--name)` out as the value `:root` gives it: inboxes know neither.

## Columns
- `src/mah/columns.ts` gives a row's columns their width and gap once `layoutPass` knows the room: a padding, or an empty cell
  where the column has a colour or padding. Nothing before it writes a gap. `src/mah/editor/rowCanvas.ts` is the same as flexboxes, for the canvas.
- `dark-src` without dark colours: `darkColours` (`compile.ts`) writes them, as `color-scheme` stops Mail from darkening anything itself.

## Fluid rows
- `fluidRow` (`src/mah/outlook.ts`) is for inboxes that drop `<style>`: no `calc()` there (Gmail drops it for the same accounts), and no
  padding on the div that has the width (Yahoo drops an inline `box-sizing`). Check changes in the models `gmail-app-other` and `yahoo`.

## Is the output right
- `npm run bench:render` (`tools/render-bench/`, a minute) after a change of the compiler, the canvas or the inbox previews. `cases.mjs`: small
  emails with what must be true of each, from what its author wrote, never from what the compiler makes. Drawn in a browser, in the inbox models
  and on the canvas, which has to match the email. `baseline.json`: the misses that are open; only new ones fail it. Fixed one: `--save`.
  A new layout setting gets a case. `bench:compile` only compares outputs with each other.

## Space and phones
- `<box gap>` (`src/mah/boxGap.ts`) writes margins, which `gaps.ts` and `post.ts` then treat as any other. Before the first block that is always
  there the gap is under each, after it above: a condition or `hide-on` leaves nothing over. The canvas has its own rules for it (`gapCss`).
- `<grid mobile-cols>`: on phones all table parts are plain blocks and the cells float. Spacing is on a div in each, never on what has the width.
- `stack-reverse` turns the columns round in the email itself, with `dir` the other way; on the canvas only CSS does.

## Dragging
- `src/mah/editor/drag/`: `spots.ts` says what a point means, `session.ts` when it counts. Changed: `npm run bench:drag`
  (`tools/drag-bench/`, real mouse; `--full` for numbers to keep, then `--seed 500` for points you didn't tune to) with nothing else
  running: a busy computer changes the result. What was shown is what a drop gives, and one undo takes it back.

## Local daemon
- On `localhost` the app's server (`tools/daemon/`, mounted by `tools/serve.js`
  and Vite's dev server alike) opens, reads, writes and watches folders. The
  public copy, and any page reached through the tunnel, gets 404 from it and
  uses the browser's own file access instead: keep both ways working.
- `src/core/daemon.ts` finds it; `src/workspace/daemonFs.ts` has its folders as
  `FileSystemDirectoryHandle`s, so code that takes a handle works with both.
  `diskOf(root)` is the quick way where a handle would need many calls.
- Git runs there too (`tools/daemon/git/`, in a worker thread): the same
  `src/workspace/gitRepo.ts`, over the computer's Git or, without one, over
  isomorphic-git in `engine.cjs`, which `tools/build-git-engine.mjs` bundles
  (git-ignored; the build, the dev server and the tests make it). A new call
  has to be listed in `git/index.js`, with what its arguments may be.
- Real Outlook renders go through it (`tools/daemon/render.js`): pages on
  localhost never call the worker's own port. Images in an opened folder are only
  named in such a request (`InlinePart.file`): never use that for what is sent or saved.
- Settings are in `data/settings.json` too: `src/settings/onDisk.ts` passes on
  whatever is written to localStorage under one of our names. Something that
  belongs to one browser only goes in its `HERE`; what other tabs show at once, in `LIVE`.
- The portable copy starts with `tools/launch.js` (its `serve.js`). No `.cmd` in
  the package; PowerShell only where Node can't (shortcuts, the last try of a download).
- Node built-ins only, nothing heavy on the server's own thread, no path that
  isn't inside an opened folder, and a role (`viewer`, `editor`, `owner`) for
  every endpoint. Saves say which version they replace (`expected`) and get 409
  when that is gone. Its own files are in `data/` (git-ignored, `MAHMAIL_DATA`).

## Review
- `/review` (`review/`, a page of the app as the others are: `src/reviewPage/` loads it into a header tab) and the
  `email_review_*` tools (`tools/reviews/`, mounted by `tools/xray-api.js`), on
  this computer only. What is kept is in `data/reviews/`. Screens are measured
  through a bounded queue (`queue.js`) that always leaves a hidden page free.
- A finding names its test cases (`cases`; none: all of them, and the agent is asked about it).
  Where a problem opens is `opensAt` in `review/logic.ts`: always a case it is in.
- `email_review_clear` (`tools/reviews/clear.js`) deletes, and starts again, when the user asks an agent
  for it. What goes is kept for a week in `data/reviews/deleted/` for its `undo`.
- What an agent points at (`show`: marks in the email, its own screenshots) is in
  `tools/reviews/show.js`; the page finds the same thing on other screens by name.
- Reviews of one project are one group: `tools/reviews/group.js` says which project,
  agent and branch, and makes the short form that lists get (`briefOf`).
  `review/home.svelte.ts` keeps that list live for every part of the page.
- Its Inspector (`review/inspect/`, loaded when opened) is `src/inspect/` on a live
  drawing. It never writes a file: changes are a draft in memory (`review/drafts.svelte.ts`)
  and reach the agent as `exact_changes` (`review/inspect/changes.ts`).
- The person and the agent write to each other at any time (`tools/reviews/talk.js`,
  `review/Timeline.svelte`). Messages, comments and Fix notes share one field
  (`review/Composer.svelte`): `@` tags, a click in the email tags a thing, pictures.
- There is one session: `/review` opens everything that is open (`/review/all` is the
  list), a review is a part of it. Agents join emails that are there already, add and
  take back tasks (`email_review_tasks`, `tools/reviews/session.js`), and get what nobody
  picked up from `email_review_read` without an id. `review/timeline.ts` puts it in order.
- The page says each fact once and explains only in tooltips: no extra lines of text,
  no icon beside words that say it already, no overview (removed on request).
- Its list is a mailbox: bold is unread, what was decided leaves Pending (and so does a
  review without anything that waits), Archive is the server's `close`; archived ones are the dots at the bottom. What was sent goes
  on in an archived review, and news from the agent brings it back. Snoozed (`p.snoozed`, a time
  or true) is for later: the server's alarm, news or a decision takes it away.
- Alike problems share a `group` name, across templates and reviews (`email_review_tasks` `group`, the page's `group` action).
  `review/groups.ts` puts them first and says what comes next. A group leads into other sessions while the list
  stays (`home.walk`, `home.base`). Sessions are icons below the list (`Spaces.svelte`, `spaces.ts`).
- Beside the email up to three others (`review/panes.svelte.ts`): a pane keeps only what is different about it and
  follows the email in the rest. Alt measures in every one of them (`review/measure.ts`, as Studio's).
- Which cases and inboxes have a problem is the map in the sidebar (`review/Map.svelte`, `map.ts`;
  folded: one line). `←` `→` and `[` `]` go only to places that have it.
- `review/Bar.svelte` is its status bar, as Studio's: which email, which inbox, and how it
  is shown. The sidebar is only the problem and, at the bottom, the large message field.
- A new choice of how the page looks goes in `review/prefs.ts` (`GROUPS` draws it).
- Everything one can do there is a command too (`rv.*` in `src/palette/catalog.ts`, bound in `review/palette.ts`).
  Addresses it writes need their path: the app's page has a `<base>`, a bare `#…` would go to `/`.

## Inbox previews
- `src/clientPreview/draw.ts` draws them from the models (never edit those, or copy their rules). What is ours on top:
  `outlookDark.ts` (Outlook.com in the dark: always called simulated), `ownChecks.ts` (an iPhone's links, Outlook on a
  scaled screen) and `pictures.ts` (images off, for every preview at once, not kept). An image that failed becomes a grey
  box only after the model's `frameStep`, which sizes it. Word's renders are the same at any DPI: no switch for it.

## Final Touch
- `/final-touch` (`src/finalTouch/`): input, output and the tools in one look. It is Studio's Split
  (`codePane.ts`), `ToolRows.svelte` and send window, with switches of its own (`mahmail.finalTouch`).
  A new tool in `toolsInfo.ts` is there by itself. Sending stays a header button with a window: nothing
  about it on the page (asked for).

## Agents' tools and skills
- What the MCP says (`tools/xray-api.js`, `SPECS` in `tools/reviews/index.js`) is in every conversation
  of every agent: short, nothing twice, and a test keeps it under a size. Answers too: no empty fields.
- How to work with it is in the skills in `tools/skills/`, in the package and as text at `/skills`, `/skills/<name>/SKILL.md`
  (`tools/skills.js`, on the public copy too: nothing private in them; `{{local}}` is the reader's own mahMail). `/install` has one
  prompt, which sends an agent to `/skills/setup.md` (the skill `mahmail-setup`: MCP and skills in one go), and lists them: a new
  skill goes in its `SKILLS` too. `mahmail` is how to write .mah: a change of the format goes there too.
  X-ray (`src/xray/`) changed: `npm run bench:xray` (`tools/xray-bench/`: long emails with known answers, every miss is a bug
  there or here; `real.mjs` holds an email of your own against the browser's words and a screenshot's pixels).
  Inspector (`src/inspect/`) changed: `npm run bench:inspect` (`tools/inspect-bench/`: hard emails, the browser's own DevTools
  as the judge; `--quick`, `--file <email>`, `--size 4000`).
  A tool that changes: change its skill too. The user has Antigravity on another PC: a call there
  ends after 180 seconds, and its skills are in `~/.gemini/config/skills`.

## Commits & pull requests
- Every commit updates the app version, in the same commit:
  `npm version patch --no-git-tag-version` (it changes `package.json` and
  `package-lock.json`), or `minor` for a bigger feature. No commit ships
  with the version of the one before it.
- Don't add a `Co-Authored-By:` trailer for an AI agent or tool (Claude Code,
  Codex, Cursor, Copilot and the like) to a commit, a merge commit or a
  squash-merge message, even where the tool adds one by default.
- Say that an AI agent helped in the pull request, with the last box of the
  template's checklist.
