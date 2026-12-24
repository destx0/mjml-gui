/**
 * What the build leaves out of three big dependencies: code that would ship
 * (in dist-app/ and the portable zip) but never runs in mahMail.
 */
import fs from 'node:fs';
import path from 'node:path';

const PREFIX = '\0mahmail-slim:';
const posix = (p) => p.split(path.sep).join('/');

/**
 * `@pierre/diffs` (the diff view)
 *   - `shiki/langs`: the ten or so languages in src/workspace/ui/diffLangs.ts.
 *     Its worker gets grammars from the page, so there it is empty.
 *   - Its theme catalogues, second highlighter (`@pierre/highlights`) and
 *     Oniguruma engine: we register our own themes and use the default
 *     `shiki-js`, so these are never asked for.
 * Monaco
 *   - The TypeScript language service. JS and TS keep their colours, which
 *     come from Monaco's basic languages.
 */
export function slimDeps({ root, worker = false }) {
  const stubs = {
    empty: 'export {};',
    langs: 'export const bundledLanguages = {};',
    pierreThemes: 'export const themes = { getTheme: () => undefined };',
    zedThemes: 'export const themes = {};',
    highlights: "export class HighlightsHighlighter { constructor() { throw new Error('The highlights backend is left out of this build (tools/vite-slim.mjs)'); } }",
    oniguruma: "export const createOnigurumaEngine = () => { throw new Error('The Oniguruma engine is left out of this build (tools/vite-slim.mjs)'); };",
  };
  const stub = (name) => PREFIX + name;
  return {
    name: 'mahmail:slim-deps',
    apply: 'build',
    enforce: 'pre',
    resolveId(source, importer) {
      const from = posix(importer || '');
      if (from.includes('/node_modules/@pierre/diffs/')) {
        if (source === 'shiki/langs') return worker ? stub('langs') : path.resolve(root, 'src/workspace/ui/diffLangs.ts');
        if (source === '@pierre/theming/themes') return stub('pierreThemes');
        if (source === '@pierre/highlights/themes/loader') return stub('zedThemes');
        if (source === 'shiki/wasm') return stub('empty');
        if (source === 'shiki/engine/oniguruma') return stub('oniguruma');
        // The backend's own module: backends/highlights.js on the page, highlights-<hash>.js in the worker.
        if (/^\.\/(backends\/highlights|highlights-[\w-]{8})\.js$/.test(source)) return stub('highlights');
      }
      if (from.includes('/node_modules/monaco-editor/') && source.endsWith('/language/typescript/monaco.contribution.js')) return stub('empty');
      return null;
    },
    load: (id) => (id.startsWith(PREFIX) ? stubs[id.slice(PREFIX.length)] : null),
  };
}

/* ---------- the Inspector: Chrome DevTools (chii) with Elements only ---------- */

const DEVTOOLS_ENTRY = 'entrypoints/chii_app/chii_app.js';
/** What DevTools loads by itself (`import()`) as it starts, for Elements and its side panes, and for ⚙. */
const DEVTOOLS_ON_DEMAND = [
  'entrypoints/inspector_main/inspector_main.js',
  'panels/accessibility/accessibility.js',
  'panels/console_counters/console_counters.js',
  'panels/elements/components/components.js',
  'panels/elements/elements.js',
  'panels/emulation/emulation.js',
  'panels/screencast/screencast.js',
  'panels/settings/settings.js',
  // When a value in Styles is edited (its colours): without it the edit is lost.
  'third_party/codemirror.next/chunk/legacy.js',
];
/** Files that aren't modules: the page, its polyfills (Safari), the texts and the icons. */
const DEVTOOLS_FILES = /^(chii_app\.html|third_party\/polyfill\/[^/]+\.js|core\/i18n\/locales\/en-US\.json|Images\/[^/]+\.(svg|png|js))$/;
/**
 * Elements asks this panel for its right-click menu ("Break on…"), and shows no
 * menu at all if it can't load. The real one brings the whole Sources panel in.
 */
const DEVTOOLS_STUBS = {
  'panels/browser_debugger/browser_debugger.js':
    '// mahMail: DOM breakpoints are left out (tools/vite-slim.mjs).\n' + 'export const DOMBreakpointsSidebarPane = { ContextMenuProvider: class { appendApplicableItems() {} } };\n',
};

/** Every file a module of DevTools imports statically, from `entries` on. */
function moduleGraph(dir, entries) {
  const seen = new Set();
  const queue = entries.map((e) => path.join(dir, e));
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    // Throws if a chii update moved a file: better a failed build than a broken Inspector.
    const code = fs.readFileSync(file, 'utf8');
    seen.add(file);
    for (const [, spec] of code.matchAll(/\b(?:import|export)\s*(?:[\w$*{][^"';()]*?\bfrom\s*)?["'](\.[^"']+)["']/g)) queue.push(path.resolve(path.dirname(file), spec));
  }
  return seen;
}

/** Copies the DevTools frontend from `dir` to `out`: only what the Inspector uses (a third of it). */
export function copyDevtools(dir, out) {
  const modules = moduleGraph(dir, [DEVTOOLS_ENTRY, ...DEVTOOLS_ON_DEMAND]);
  for (const entry of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const rel = posix(path.relative(dir, file));
    if (!modules.has(file) && !DEVTOOLS_FILES.test(rel)) continue;
    fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
    fs.copyFileSync(file, path.join(out, rel));
  }
  for (const [rel, code] of Object.entries(DEVTOOLS_STUBS)) {
    fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
    fs.writeFileSync(path.join(out, rel), code);
  }
}
