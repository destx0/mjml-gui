/**
 * What the build leaves out of big dependencies: code and fonts that would
 * ship (in dist-app/ and the portable zip) but are never used in mahMail.
 */
import fs from 'node:fs';
import path from 'node:path';

const PREFIX = '\0mahmail-slim:';
const posix = (p) => p.split(path.sep).join('/');

/** Basic languages kept in Monaco (the other 70+ — ABAP, COBOL, Solidity… — are dropped). */
const KEEP_MONACO_LANGS = new Set(['css', 'html', 'javascript', 'less', 'markdown', 'scss', 'typescript', 'xml', 'yaml']);

/**
 * Pure side-effect Monaco contribs and services that mahMail never registers
 * providers for or explicitly hides (palette/sources/monaco.ts).
 */
const DROP_MONACO_MODULES = new Set([
  'language/typescript/monaco.contribution.js',
  'editor/contrib/inlineCompletions/browser/inlineCompletions.contribution.js',
  'editor/contrib/suggest/browser/suggestInlineCompletions.js',
  'editor/contrib/floatingMenu/browser/floatingMenu.contribution.js',
  'editor/contrib/dropOrPasteInto/browser/dropIntoEditorContribution.js',
  'editor/contrib/inlayHints/browser/inlayHintsContribution.js',
  'editor/contrib/codelens/browser/codelensController.js',
  'editor/contrib/semanticTokens/browser/documentSemanticTokens.js',
  'editor/contrib/semanticTokens/browser/viewportSemanticTokens.js',
  'editor/contrib/parameterHints/browser/parameterHints.js',
  'editor/contrib/gpu/browser/gpuActions.js',
  'editor/contrib/diffEditorBreadcrumbs/browser/contribution.js',
  'editor/contrib/placeholderText/browser/placeholderText.contribution.js',
  'editor/contrib/middleScroll/browser/middleScroll.contribution.js',
  'editor/standalone/browser/iPadShowKeyboard/iPadShowKeyboard.js',
  'editor/standalone/browser/inspectTokens/inspectTokens.js',
  'editor/standalone/browser/toggleHighContrast/toggleHighContrast.js',
  'editor/standalone/browser/quickAccess/standaloneHelpQuickAccess.js',
  'editor/standalone/browser/quickAccess/standaloneCommandsQuickAccess.js',
]);

const MONACO_ROOT = '/node_modules/monaco-editor/';
const MONACO_ESM = '/node_modules/monaco-editor/esm/';

/**
 * Monaco without the TypeScript language service, monaco-lsp-client, 70+
 * unused basic languages, and unused editor contribs (inline completions,
 * inlay hints, codelens, etc.). JS and TS keep their colours via the kept
 * basic languages.
 */
export function slimDeps() {
  const EMPTY = `${PREFIX}empty`;
  return {
    name: 'mahmail:slim-deps',
    apply: 'build',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!importer || !source.startsWith('.')) return null;
      const imp = posix(importer);
      if (!imp.includes(MONACO_ROOT)) return null;
      const resolved = posix(path.resolve(path.dirname(importer), source));
      const idx = resolved.indexOf(MONACO_ESM);
      if (idx < 0) return null;
      const rel = resolved.slice(idx + MONACO_ESM.length);
      if (rel === 'external/monaco-lsp-client/out/index.js') return EMPTY;
      if (rel.startsWith('vs/')) {
        const vsRel = rel.slice(3);
        if (DROP_MONACO_MODULES.has(vsRel)) return EMPTY;
        const lang = /^basic-languages\/([^/]+)\/[^/]+\.contribution\.js$/.exec(vsRel);
        if (lang && !KEEP_MONACO_LANGS.has(lang[1])) return EMPTY;
      }
      return null;
    },
    load: (id) => (id === EMPTY ? 'export {};' : null),
  };
}

/* ---------- Font Awesome: the one stylesheet index.html names, and its .woff2 ---------- */

/** Every browser mahMail runs in reads .woff2: the older formats go, and so do their names in the stylesheet (a missing file is never asked for). */
export function copyFontAwesome(from, to) {
  const css = fs.readFileSync(path.join(from, 'css', 'font-awesome.min.css'), 'utf8');
  const slim = css.replace(/(@font-face\{font-family:'FontAwesome';)(?:src:[^;}]+;)+/, (_all, start) => `${start}src:url('../fonts/fontawesome-webfont.woff2?v=4.7.0') format('woff2');`);
  if (slim === css) throw new Error('Font Awesome changed its @font-face: see copyFontAwesome (tools/vite-slim.mjs)');
  fs.mkdirSync(path.join(to, 'css'), { recursive: true });
  fs.mkdirSync(path.join(to, 'fonts'), { recursive: true });
  fs.writeFileSync(path.join(to, 'css', 'font-awesome.min.css'), slim);
  fs.copyFileSync(path.join(from, 'fonts', 'fontawesome-webfont.woff2'), path.join(to, 'fonts', 'fontawesome-webfont.woff2'));
  fs.copyFileSync(path.join(from, 'README.md'), path.join(to, 'README.md'));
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
/** Files that aren't modules: the page, its polyfills (Safari), and the icons (en-US.json is filtered separately). */
const DEVTOOLS_FILES = /^(chii_app\.html|third_party\/polyfill\/[^/]+\.js|Images\/[^/]+\.(svg|png|js))$/;
const DEVTOOLS_LOCALE = 'core/i18n/locales/en-US.json';

/**
 * Stubs for DevTools modules that Elements or main.js imports statically (or
 * asks for on right-click), whose real implementations pull in large panels or
 * JS-console tables that never run in an email Inspector.
 */
const DEVTOOLS_STUBS = {
  // Elements asks this panel for its right-click menu ("Break on…"), and shows no
  // menu at all if it can't load. The real one brings the whole Sources panel in.
  'panels/browser_debugger/browser_debugger.js':
    '// mahMail: DOM breakpoints are left out (tools/vite-slim.mjs).\n' + 'export const DOMBreakpointsSidebarPane = { ContextMenuProvider: class { appendApplicableItems() {} } };\n',
  // main.js only checks ?loadTimelineFromURL; real timeline pulls in layer_viewer + flamechart.
  'panels/timeline/timeline.js':
    '// mahMail: Performance panel is left out (tools/vite-slim.mjs).\n' + 'export const TimelinePanel = { LoadTimelineHandler: { instance: () => ({ handleQueryParam() {} }) } };\n',
  // main.js only checks the liveHeapProfile experiment; real perf_ui is ~250 KB.
  'ui/legacy/components/perf_ui/perf_ui.js':
    '// mahMail: perf_ui is left out (tools/vite-slim.mjs).\n' + 'export const LiveHeapProfile = { LiveHeapProfile: { instance: () => ({ run() {} }) } };\n',
  // JS console autocomplete tables (~192 KB) imported by text_editor and object_ui.
  'models/javascript_metadata/javascript_metadata.js':
    '// mahMail: JS signature tables are left out (tools/vite-slim.mjs).\n' +
    'export const DOMPinnedProperties = {};\n' +
    'export const NativeFunctions = [];\n' +
    'const impl = { signaturesForNativeFunction: () => null, signaturesForInstanceMethod: () => null, signaturesForStaticMethod: () => null };\n' +
    'export const JavaScriptMetadata = { JavaScriptMetadataImpl: { instance: () => impl, domPinnedProperties: { DOMPinnedProperties } } };\n',
};

/** Every file a module of DevTools imports statically, from `entries` on, stopping at stubbed modules. */
function moduleGraph(dir, entries, stubPaths) {
  const seen = new Set();
  const uiStringFiles = new Set();
  const queue = entries.map((e) => path.join(dir, e));
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    const rel = posix(path.relative(dir, file));
    if (stubPaths.has(rel)) continue;
    // Throws if a chii update moved a file: better a failed build than a broken Inspector.
    const code = fs.readFileSync(file, 'utf8');
    seen.add(file);
    for (const [, spec] of code.matchAll(/\b(?:import|export)\s*(?:[\w$*{][^"';()]*?\bfrom\s*)?["'](\.[^"']+)["']/g)) {
      queue.push(path.resolve(path.dirname(file), spec));
    }
    for (const [, strFile] of code.matchAll(/registerUIStrings\(\s*["']([^"']+)["']/g)) {
      uiStringFiles.add(strFile);
    }
  }
  return { modules: seen, uiStringFiles };
}

/** Copies the DevTools frontend from `dir` to `out`: only what the Inspector uses. */
export function copyDevtools(dir, out) {
  const stubPaths = new Set(Object.keys(DEVTOOLS_STUBS));
  const { modules, uiStringFiles } = moduleGraph(dir, [DEVTOOLS_ENTRY, ...DEVTOOLS_ON_DEMAND], stubPaths);
  for (const entry of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const rel = posix(path.relative(dir, file));
    if (!modules.has(file) && !DEVTOOLS_FILES.test(rel)) continue;
    fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
    fs.copyFileSync(file, path.join(out, rel));
  }
  // Keep only the en-US strings whose source module is actually copied.
  const localeIn = path.join(dir, DEVTOOLS_LOCALE);
  const allStrings = JSON.parse(fs.readFileSync(localeIn, 'utf8'));
  const keptStrings = {};
  for (const [key, val] of Object.entries(allStrings)) {
    const sep = key.indexOf(' | ');
    const srcFile = sep >= 0 ? key.slice(0, sep) : key;
    if (uiStringFiles.has(srcFile)) keptStrings[key] = val;
  }
  const localeOut = path.join(out, DEVTOOLS_LOCALE);
  fs.mkdirSync(path.dirname(localeOut), { recursive: true });
  fs.writeFileSync(localeOut, JSON.stringify(keptStrings));

  for (const [rel, code] of Object.entries(DEVTOOLS_STUBS)) {
    fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
    fs.writeFileSync(path.join(out, rel), code);
  }
}
