# GrapesJS core (vendored, ours to modify)

The editor framework, as source: not an npm dependency, no separate build.
`grapesjs` resolves to `libs/grapesjs-core/src/index.ts` (tsconfig `paths`, and
an alias in `vite.config.mjs` for the app and Vitest). Edit it like any other
code in the repo.

- Upstream: https://github.com/GrapesJS/grapesjs, `packages/core`
- Version: tag `v0.23.9` (2026-11-03), vendored 2026-12-22. Before that: 0.21.2.
- License: BSD-3-Clause (see `LICENSE`, copyright Artur Arseniev)
- npm no longer ships the TypeScript source: take it from the GitHub tag.

## Layout

- `src/`: the TypeScript and SCSS source (one locale, English: component names and frame titles).
- `package.json`, `README.upstream.md`: upstream's, for reference. This folder
  isn't installed, and the code needs no package at runtime.

## Our changes

Mark changes in the code with a `mahMail` comment, and list them here.

| Where | What |
| --- | --- |
| `editor/view/EditorView.ts`, `editor/config/config.ts`, `editor/types.ts` | Telemetry removed (upstream posts the page's domain to app.grapesjs.com). Deleted `utils/host-name.ts` |
| `code_manager`, `commands/view/ExportTemplate.ts`, SCSS | CodeMirror and the `open-code` / `export-template` command removed: the app has its own code view |
| `canvas/index.ts` | `getTargetToElementFixed`: `gap` option, and the target stays inside the visible canvas |
| `commands/view/SelectComponent.ts` | Toolbar and badge use that gap; the toolbar goes where it covers no content (`_freeSpot`: beside, above, below, page margin) and hides while resizing, measuring, editing text or scrolled out |
| `commands/view/SelectComponent.ts` | `canvas:pick` before a click selects: with `done` set, the app has selected something itself (Ctrl+click on a part of a component) |
| `canvas/view/FrameWrapView.ts` | Live frame resize while `html.mjml-dragging` (no 350 ms animation) |
| `undo_manager/config.ts` | `trackSelection` off by default: selecting isn't an undo step |
| `undo_manager/document.ts`, `undo_manager/history.ts`, `undo_manager/index.ts` | The email is one document, a tree of plain nodes with immutable snapshots (no state library): components (settings, classes, children), CSS rules, selectors, pages. Models write to it, and undo, previews and versions change it and bring the models up to date. New: `group()`, `tryOut()`, `getVersion()`, `compareVersions()`, `restoreVersion()`, `extend()` (changes that follow from the last step), `isReplaying()` |
| `utils/textEntry.ts`, `canvas/index.ts` (`isInputFocused`, `takesPlainKey`), `keymaps/index.ts`, `canvas/view/CanvasView.ts` | Shortcuts stop only where one types (text fields, selects, editables, Monaco), inside web components too. Upstream took any focused element but a button for a field, so Ctrl+Z was dead after a click on a panel's heading. Keys without Ctrl, ⌘ or Alt (Esc aside) are for the canvas or a list marked `data-canvas-keys`: Delete with the focus in a side panel removes nothing |
| `utils/keymaster.ts` | Shortcuts ignore text fields, contenteditable and Monaco (not checkboxes), and Enter on a focused button, link or menu item of the app |
| `keymaps/config.ts` | Ctrl+Y redoes too |
| `keymaps/index.ts` | No shortcuts while the editor is `inert` (a page lies over it), a modal window is open or a menu has the focus |
| `panels/view/ButtonView.ts` | Panel buttons take the focus, and Enter and Space press them |
| `editor/model/Editor.ts`, `commands/view/SelectComponent.ts` | No errors when an editor is destroyed while loading, or has no container |
| `editor/model/Editor.ts` | No storage: a change no longer serializes the whole project just to drop it (`settleChanges`) |
| `index.ts` | Exports the `Plugin` type |
| `state/`, `common/index.ts` | Backbone removed: `Model`, `Collection`, `View` and events are ours, with the same API and event order (`tests/specs/state-layer.test.ts`). Not kept: `sync`, `fetch`, `save`, `url`, routers |
| `dom_components/model/Component.ts` | Children and classes aren't registered with undo one by one: they come with their root's node |
| `dom_components/view/draw.ts`, `ComponentsView.ts`, `ComponentView.ts`, `Component.move`, `utils/sorter/ComponentSorter.ts` | `batch()`: a move, drop, undo step or `group()` draws the canvas once, at its end, and moved components keep their element. Inside one, new components have no element yet: `drawNow()` before measuring |
| `dom_components/view/ComponentsView.ts` | A component left without children shows its plain `content` again (undoing new text left the canvas blank) |
| `dom_components/model/Components.ts` | Components don't hold on to the ones they replaced (`previousModels`, `keepIds` in their options): memory grew with every reload, and reloading got slower |
| `editor/model/Editor.ts`, `undo_manager/index.ts` | `tryOut(fn, { quiet: true })`: a preview only the canvas shows, without edit events (drag and drop, in `src/mah/editor/drag/`) |
| `undo_manager/history.ts` | Redo of a step that made a component and moved others into it puts them back in it. `tryOut().cancel()` also takes back changes made without a step |
| `undo_manager/history.ts`, `undo_manager/document.ts`, `undo_manager/index.ts` | `park()`, `adopt(session)`, and `discardParked(session)` for switching between open `.mah` tabs on one editor while keeping each email's undo/redo history alive; `prune()` keeps models referenced by parked sessions |
| `commands/view/Preview.ts` | Nothing can be dragged in preview: it listened to an event that no longer exists |
| `index.ts` | Exports `batch`, `drawNow` |
| `index.ts`, `editor/index.ts` (v1.99.0) | `init({ into, onModules })`: an object made before GrapesJS was loaded becomes the editor, and takes its listeners and commands along (`src/app/appEditor.ts`) |
| `parser/model/ParserCss.ts` | `parseStyle`: inline styles are kept as written (the browser split `text-decoration` into four and dropped `mso-…`) |
| `dom_components/index.ts` | `canMove`: a component that is drawn nowhere (copied, then deleted) can be tested, so it can be pasted |
| `dom_components/view/ToolbarView.ts` | `clearItems`: the buttons of the toolbar shown before are removed, with their listeners. Memory grew with every selection |
| `plugin_manager/index.ts`, `utils/Resizer.ts` | Type fixes |
| Whole folders (v1.92.0) | Removed, as the app has its own or never used them: `storage_manager`, `asset_manager`, `style_manager`, `trait_manager`, `navigator` (layers), `data_sources`, the views of `block_manager`, `selector_manager` and `device_manager`, `domain_abstract/ui`, the colour picker (spectrum), the `open-*` and `canvas-clear` commands, `map` and `video` components, every locale but English, Font Awesome. Their config keys, events and SCSS went with them |
| `utils/helpers.ts`, `state/collection.ts`, `state/model.ts` (v1.92.1) | `underscore` removed: the few functions in use are here, the rest is plain JavaScript. Lists and models lost its extra methods (`groupBy`, `chain`, `max`, `invoke`, `pick`…). When merging from upstream, import from `utils/helpers` |
| `dom_components/index.ts` | `addSymbol` refuses a part inside a symbol, as documented: it tested with underscore's `isSymbol` (JavaScript symbols), so never |
| `css_composer/styleTarget.ts` | New: which rule or component a drag or a resize writes to, and the event after it (was in the style manager) |
| `utils/Droppable.ts` | Files dropped on the canvas are the app's (`canvas:dragdata`): nothing is uploaded here |

## Rules

- Classes are native, and `.extend({ … })` works on them (`state/extend.ts`).
- `package.json` has `sideEffects`: the bundler skips a file whose exports are
  only passed on. Don't put setup code in an `index.ts` that isn't listed there.
- Class fields are assigned, not defined (`useDefineForClassFields: false`):
  a field with only a type must not reset what `initialize` set in `super()`.
  Vite reads it from `tsconfig.json`, which must include this folder.
- No CDN or other remote URL loaded at runtime (the app works offline).
- `npm run check` must stay green. The specs have no layout (happy-dom): check
  drag and drop, resizing and the toolbar in a real browser.

## Upgrading from upstream

See our changes: download the tag above and diff it with `src/`.

    mkdir /tmp/gjs && curl -L https://github.com/GrapesJS/grapesjs/archive/refs/tags/v0.23.9.tar.gz | tar xz -C /tmp/gjs --strip-components=1
    diff -ru /tmp/gjs/packages/core/src libs/grapesjs-core/src

Skip the folders listed as removed above; then merge file by file against the new
tag:
`git merge-file <ours> <old tag> <new tag>`.
