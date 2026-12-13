/**
 * .mah in the editor, next to MJML: while a .mah file is open the canvas
 * holds .mah components, `cmdGetMjml` returns .mah source and
 * `cmdGetMjmlToHtml` compiles with `compileMah` — so export, test sending,
 * data preview and the compatibility audit work unchanged.
 */
import type { Editor } from 'grapesjs';
import { MahAttr, MahDiagnostic, MahElement, MahNode, el, isBlankText, text } from '../ast';
import { compileMahSource } from '../compile';
import { formatMah, printMah } from '../format';
import { parseMah } from '../parse';
import { expandIncludes } from '../include';
import { hasSass, registerSass } from '../styles';
import { cmdGetMjml, cmdGetMjmlToHtml } from '../../commands';
import { embedEditorFonts } from '../../webFonts';
import { darkMetaTags, parseDarkCss } from '../../darkMode';
import { resolveAssets } from '../../library/context';
import { applyCanvasCss, documentCss, setSassRequester, stylesCached } from './canvas';
import { astOf, componentDefs, refreshInclude, T } from './convert';
import { MAH_STYLE_PROP, readEmailStyleText, writeEmailStyleToHead } from './responsive';
import { MahDocState, evMahState, getMahState, hostOf, isMahActive, setMahState } from './state';
import { evResponsiveUpdate } from '../../responsive/props';
import loadMahTypes from './types';
import loadMahBlocks from './blocks';

export { isMahActive, getMahState } from './state';

/** Load Dart Sass on demand (its own chunk in the app build). */
export async function ensureSass(): Promise<void> {
  if (hasSass()) return;
  // Dart Sass (dart2js) leaves traces that break Monaco's AMD loader, so
  // the code view would never open: Node-style globals (`require`,
  // `exports`, `__filename`) and enumerable `call$N` helpers on
  // `Function.prototype`. Drop the globals; hide the helpers (Sass uses them).
  const g = globalThis as any;
  const before = new Set(Object.keys(g));
  const mod: any = await import(/* webpackChunkName: "sass" */ 'sass');
  [Function.prototype, Object.prototype].forEach((proto) =>
    Object.keys(proto).forEach((k) => {
      try {
        Object.defineProperty(proto, k, { enumerable: false });
      } catch {
        // non-configurable: leave it
      }
    }),
  );
  ['require', 'exports', 'module', '__filename', '__dirname'].forEach((k) => {
    if (!before.has(k) && k in g) {
      try {
        delete g[k];
      } catch {
        g[k] = undefined;
      }
    }
  });
  registerSass(mod.compileString ? mod : mod.default);
}

/** Load Sass only if one of the document's stylesheets isn't in the compile cache. */
export async function ensureSassFor(state: Pick<MahDocState, 'path' | 'files' | 'prefix'> | undefined): Promise<void> {
  if (hasSass() || (state && stylesCached(state as MahDocState))) return;
  await ensureSass();
}

/** `ensureSassFor` a file about to open. */
export async function ensureSassForSource({ path, src, files }: OpenMahOptions): Promise<void> {
  if (hasSass()) return;
  let prefix: MahNode[] = [];
  try {
    prefix = splitDocument(parseMah(src, { file: path }).doc.children).prefix;
  } catch {
    // unparseable: the project's styles decide
  }
  await ensureSassFor({ path, files: { ...files, [path]: src }, prefix });
}

/** Split a parsed file into what the canvas edits (body content) and what it keeps. */
function splitDocument(nodes: MahNode[]): Pick<MahDocState, 'prefix' | 'body' | 'bodyBlank' | 'suffix'> & { content: MahNode[] } {
  const bodyAt = nodes.findIndex((n) => n.type === 'element' && n.name === 'body');
  if (bodyAt >= 0) {
    const body = nodes[bodyAt] as MahElement;
    const before = nodes.slice(0, bodyAt);
    const lastWs = before[before.length - 1];
    const bodyBlank = !!lastWs && lastWs.type === 'text' && (lastWs.value.match(/\n/g) || []).length >= 2;
    return { prefix: before, body: body.attrs.map((a) => ({ ...a })), bodyBlank, suffix: nodes.slice(bodyAt + 1), content: body.children };
  }
  const headAt = nodes.findIndex((n) => n.type === 'element' && n.name === 'head');
  return { prefix: nodes.slice(0, headAt + 1), body: null, bodyBlank: false, suffix: [], content: nodes.slice(headAt + 1) };
}

export interface OpenMahOptions {
  /** Project-relative path of the file. */
  path: string;
  src: string;
  /** Project text files by path (components, styles, emails). */
  files: Record<string, string>;
}

const MAH_BODY_NAME = 'mah-body';

/** Put a .mah file on the canvas. */
export async function openMah(editor: Editor, opts: OpenMahOptions): Promise<void> {
  await ensureSassForSource(opts);
  loadMahSource(editor, opts);
}

/** Synchronous part of `openMah` (Sass must be registered). */
export function loadMahSource(editor: Editor, { path, src, files }: OpenMahOptions): void {
  const { doc } = parseMah(src, { file: path });
  const split = splitDocument(doc.children);
  const state: MahDocState = { path, files: { ...files, [path]: src }, prefix: split.prefix, body: split.body, bodyBlank: split.bodyBlank, suffix: split.suffix };
  setMahState(editor, state);
  editor.select(undefined as any);
  const wrapper = editor.Components.getWrapper();
  wrapper?.set('content', '');
  wrapper?.set(MAH_STYLE_PROP, readEmailStyleText(state), { silent: true });
  // Layers name .mah elements after their tag: the root is the document's <body>.
  wrapper?.set('name', MAH_BODY_NAME);
  editor.setComponents(componentDefs(split.content, { state, file: path }) as any);
  applyCanvasCss(editor);
}

/** Leave .mah mode (an MJML file is opening). */
export function closeMah(editor: Editor): void {
  if (!isMahActive(editor)) return;
  setMahState(editor, undefined);
  const wrapper = editor.Components.getWrapper();
  wrapper?.get('name') === MAH_BODY_NAME && wrapper.unset('name');
  applyCanvasCss(editor);
}

/** Update the project files the open document reads (a component or stylesheet changed). */
export function updateMahFiles(editor: Editor, files: Record<string, string>): void {
  const state = getMahState(editor);
  if (!state) return;
  state.files = { ...files, [state.path]: state.files[state.path] };
  // Refresh expanded includes on the canvas (keeping live slot children).
  const walk = (list: any[]) =>
    list.forEach((c) => {
      if (c.get('type') === T.include) refreshInclude(c, state, editor);
      else walk(c.components().models);
    });
  const wrapper = editor.getWrapper();
  wrapper && walk(wrapper.components().models);
  applyCanvasCss(editor);
  editor.trigger(evMahState, state);
}

/** The canvas as .mah source, canonically formatted. */
export function readMah(editor: Editor): string {
  const state = getMahState(editor);
  if (!state) return '';
  const content = astOf(editor.getWrapper()?.components().models || [], editor);
  const nodes: MahNode[] = [];
  const trimEnd = (list: MahNode[]) => {
    const out = list.slice();
    while (out.length && isBlankText(out[out.length - 1])) out.pop();
    return out;
  };
  if (state.body) {
    nodes.push(...trimEnd(state.prefix));
    if (state.bodyBlank && nodes.length) nodes.push(text('\n\n'));
    nodes.push(el('body', state.body.map((a: MahAttr) => ({ ...a })), content), ...state.suffix);
  } else {
    const prefix = trimEnd(state.prefix);
    nodes.push(...prefix, ...(prefix.length && content.length ? [text('\n')] : []), ...content);
  }
  return printMah(nodes);
}

/** Diagnostics in the code view's shape. */
export const mahErrors = (diagnostics: MahDiagnostic[]) =>
  diagnostics.map((d) => ({
    line: d.line,
    message: d.message,
    tagName: d.code,
    code: d.code,
    source: '.mah',
    level: d.level,
    formattedMessage: `${d.line ? `Line ${d.line}: ` : ''}${d.message}`,
  }));

/** Compile .mah source as the open file (its includes and stylesheets from the project). */
export function compileOpenMah(editor: Editor, src?: string) {
  const state = getMahState(editor)!;
  const source = src ?? readMah(editor);
  const host = hostOf({ ...state, files: { ...state.files, [state.path]: source } });
  const res = compileMahSource(source, { path: state.path, host });
  return { ...res, errors: mahErrors(res.diagnostics.filter((d) => d.level === 'error')), warnings: mahErrors(res.diagnostics.filter((d) => d.level === 'warning')) };
}

/** `compileOpenMah`, loading Sass first only when a stylesheet isn't cached. */
export async function compileOpenMahAsync(editor: Editor, src?: string) {
  await ensureSassFor(getMahState(editor));
  let res = compileOpenMah(editor, src);
  if (!hasSass() && res.diagnostics.some((d) => d.code === 'mah/sass-unavailable')) {
    await ensureSass();
    res = compileOpenMah(editor, src);
  }
  return res;
}

/** Diagnostics for the code view (parse + compile), with source line numbers. */
export function validateMah(editor: Editor, src: string) {
  const res = compileOpenMah(editor, src);
  return mahErrors(res.diagnostics);
}

export default function loadMahEditor(editor: Editor) {
  // A stylesheet missed the compile cache before Sass loaded: load it, repaint.
  setSassRequester(() => void ensureSass().then(() => isMahActive(editor) && applyCanvasCss(editor)));
  const { Commands } = editor;
  // Project images (`assets/…`, or `cid:name` matching an asset) on the canvas.
  loadMahTypes(editor, (path) => {
    const html = `<img src="${path.replace(/"/g, '&quot;')}">`;
    const out = resolveAssets(html, editor);
    const src = out !== html ? /src="([^"]*)"/.exec(out)?.[1] : undefined;
    return src && src !== path ? src : undefined;
  });

  loadMahBlocks(editor);

  // The MJML commands defer to .mah while a .mah file is open.
  const getSource = Commands.get(cmdGetMjml) as any;
  const toHtml = Commands.get(cmdGetMjmlToHtml) as any;
  Commands.add(cmdGetMjml, (ed: Editor, sender: any, opts: any) => (isMahActive(ed) ? readMah(ed) : getSource.run(ed, sender, opts)));
  Commands.add(cmdGetMjmlToHtml, async (ed: Editor, sender: any, opts: any = {}) => {
    if (!isMahActive(ed)) return toHtml.run(ed, sender, opts);
    const res = await compileOpenMahAsync(ed, opts?.mjml);
    // Indented output (the point of .mah); fonts and dark-mode meta as for MJML.
    let html = await embedEditorFonts(ed, res.html, opts?.fontMode);
    // (The compiler drops CSS comments: the settings come from the source.)
    html = darkMetaTags(html, parseDarkCss(opts?.mjml ?? readMah(ed)));
    return { html, errors: res.errors, warnings: res.warnings, stats: res.stats };
  });

  // Keep the canvas stylesheet and layout in step with edits and frame reloads.
  let timer: ReturnType<typeof setTimeout> | null = null;
  const refresh = () => {
    if (!isMahActive(editor)) return;
    timer && clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      applyCanvasCss(editor);
    }, 50);
  };
  editor.on('component:add component:remove component:update:mahAttrs', refresh);
  editor.on(`component:update:${MAH_STYLE_PROP}`, (cmp: any) => {
    const state = getMahState(editor);
    if (!state || cmp !== editor.getWrapper()) return;
    const css = String(cmp.get(MAH_STYLE_PROP) || '');
    if (css !== readEmailStyleText(state)) {
      writeEmailStyleToHead(state, css);
      applyCanvasCss(editor);
      editor.trigger(evResponsiveUpdate);
    }
  });
  editor.on('canvas:frame:load frame:load', () => applyCanvasCss(editor));
}

export { formatMah };

let auditCache: { src: string; files: Record<string, string>; out: string } | null = null;

/**
 * The open .mah email with its includes expanded and its stylesheets
 * compiled into a `<style>` block: what the compatibility audit and the
 * template-variable scans should read (components and SCSS included).
 */
export function mahAuditSource(editor: Editor): string {
  const state = getMahState(editor);
  if (!state) return '';
  const src = readMah(editor);
  if (auditCache && auditCache.src === src && auditCache.files === state.files) return auditCache.out;
  let out = src;
  try {
    const files = { ...state.files, [state.path]: src };
    const nodes = expandIncludes(parseMah(src).doc.children, { host: hostOf({ ...state, files }), file: state.path, diagnostics: [] }, src);
    let css = '';
    try {
      css = hasSass() || stylesCached(state) ? documentCss(state) : '';
    } catch {
      // stylesheet errors show in the code view
    }
    out = (css ? `<style>\n${css}\n</style>\n` : '') + printMah(nodes);
  } catch {
    // unparseable mid-edit: the raw source
  }
  auditCache = { src, files: state.files, out };
  return out;
}

/** Source for template-variable scans and audits: expanded .mah, or the MJML. */
export function templateSource(editor: Editor): string {
  if (isMahActive(editor)) return mahAuditSource(editor);
  return String(editor.Commands.run(cmdGetMjml) || '');
}
