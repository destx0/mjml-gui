/**
 * .mah in the editor: while a .mah file is open the canvas holds .mah
 * components; `cmdGetSource` returns the file's source and `cmdGetHtml`
 * compiles it (see commands/index.ts) for export, test sending, the data
 * preview and the compatibility audit.
 */
import type { Editor } from 'grapesjs';
import { MahDiagnostic, MahNode } from '../ast';
import { CompileOptions, compileMahSource } from '../compile';
import type { ValidationError } from '../../codeEditor/diagnostics';
import { isRuleOff } from '../../compat/lintConfig';
import { mahQuality } from '../../compat/sourceQuality';
import { formatMah } from '../format';
import { parseMah } from '../parse';
import { hasSass, registerSass } from '../styles';
import { resolveAssets } from '../../library/context';
import { lockBoard } from '../../ui/variants/lockBoard';
import { applyCanvasCss, setSassRequester, stylesCached } from './canvas';
import { componentDefs, refreshInclude, T } from './convert';
import loadEmailSettings, { recordSettings } from './emailSettings';
import { MAH_STYLE_PROP, readEmailStyleText, writeEmailStyleToHead } from './responsive';
import { MahDocState, evMahState, getMahState, hostOf, isMahActive, setMahState } from './state';
import { readMah } from './source';
import { splitDocument } from './document';
import { evResponsiveUpdate } from '../../responsive/props';
import { blockName } from './names';
import { secureCanvas } from './safeCanvas';
import { onPref } from '../../settings/preferences';
import loadMahTypes, { redrawPlaceholders } from './types';
import loadMahBlocks from './blocks';
import loadLogicMarks from './logicMarks';
import loadMahOverlay from './overlay';
import loadMahKeys from './keys';
import loadComponentEdit from './componentEdit';
import loadDeepSelect from './deepSelect';
import loadPartEdit from './partEdit';
import loadUndoSelection from './undoSelection';
import loadLogicEdit from './logicEdit';
import loadAdjust from './adjust';
import loadMahDrag from './drag';
import loadOpacityKeys from './opacityKeys';
import loadSpacingDrag from './drag/spacing';

export { isMahActive, getMahState } from './state';
export { mahAuditSource, readMah, templateSource } from './source';

/** Load Dart Sass on demand (its own chunk in the app build). */
export async function ensureSass(): Promise<void> {
  if (hasSass()) return;
  // Dart Sass (dart2js) leaves traces that break Monaco's AMD loader, so
  // the code view would never open: Node-style globals (`require`,
  // `exports`, `__filename`) and enumerable `call$N` helpers on
  // `Function.prototype`. Drop the globals; hide the helpers (Sass uses them).
  const g = globalThis as any;
  const before = new Set(Object.keys(g));
  const mod: any = await import('sass');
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

export interface OpenMahOptions {
  /** Project-relative path of the file. */
  path: string;
  src: string;
  /** Project text files by path (components, styles, emails). */
  files: Record<string, string>;
  /** The open file again, changed: undo still knows the files changed before. */
  again?: boolean;
  /** The document it is (`docKey`), for a project's file. */
  doc?: string;
}

/** Documents without a project: each its own. */
let loose = 0;

const MAH_BODY_NAME = blockName('body');

/** Put a .mah file on the canvas. */
export async function openMah(editor: Editor, opts: OpenMahOptions): Promise<void> {
  await ensureSassForSource(opts);
  loadMahSource(editor, opts);
}

/** Synchronous part of `openMah` (Sass must be registered). */
export function loadMahSource(editor: Editor, { path, src, files, again, doc: key }: OpenMahOptions): void {
  const { doc } = parseMah(src, { file: path });
  const split = splitDocument(doc.children);
  const now = again ? getMahState(editor) : undefined;
  const next: MahDocState = { path, doc: key ?? (now?.path === path ? now.doc : `#${++loose}/${path}`), files: { ...files, [path]: src }, prefix: split.prefix, body: split.body, bodyBlank: split.bodyBlank, suffix: split.suffix };
  const state = now?.path === path ? Object.assign(now, next) : next;
  setMahState(editor, state);
  editor.select(undefined as any);
  const wrapper = editor.Components.getWrapper();
  wrapper?.set('content', '');
  wrapper?.set(MAH_STYLE_PROP, readEmailStyleText(state), { silent: true });
  // The root is the document's <body>.
  wrapper?.set('name', MAH_BODY_NAME);
  // What was under the pointer is gone (and its label, with the old name).
  editor.getModel().setHovered?.();
  recordSettings(editor);
  editor.setComponents(componentDefs(split.content, { state, file: path }) as any);
  lockBoard(editor);
  applyCanvasCss(editor);
}

/** Close the open file (the canvas empties: no project or no email open). */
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
export function compileOpenMah(editor: Editor, src?: string, opts: CompileOptions = {}) {
  const state = getMahState(editor)!;
  const source = src ?? readMah(editor);
  const host = hostOf({ ...state, files: { ...state.files, [state.path]: source } });
  const res = compileMahSource(source, { ...opts, path: state.path, host });
  return { ...res, errors: mahErrors(res.diagnostics.filter((d) => d.level === 'error')), warnings: mahErrors(res.diagnostics.filter((d) => d.level === 'warning')) };
}

/** `compileOpenMah`, loading Sass first only when a stylesheet isn't cached. */
export async function compileOpenMahAsync(editor: Editor, src?: string, opts: CompileOptions = {}) {
  await ensureSassFor(getMahState(editor));
  let res = compileOpenMah(editor, src, opts);
  if (!hasSass() && res.diagnostics.some((d) => d.code === 'mah/sass-unavailable')) {
    await ensureSass();
    res = compileOpenMah(editor, src, opts);
  }
  return res;
}

/** Everything the code view reports about the open file but links and entities: compile problems, and contrast, headings, sizes… on their lines. */
export async function validateMah(editor: Editor, src: string): Promise<ValidationError[]> {
  const res = await compileOpenMahAsync(editor, src, { positions: true });
  const found: ValidationError[] = mahErrors(res.diagnostics);
  if (!res.errors.length) found.push(...mahQuality(src, res.html, (rule) => isRuleOff(editor, rule)).map((d) => ({ ...d, level: d.severity })));
  return found;
}

export default function loadMahEditor(editor: Editor) {
  // A stylesheet missed the compile cache before Sass loaded: load it, repaint.
  setSassRequester(() => void ensureSass().then(() => isMahActive(editor) && applyCanvasCss(editor)));
  // Project images (`assets/…`, or `cid:name` matching an asset) on the canvas.
  const resolve = (path: string) => {
    const html = `<img src="${path.replace(/"/g, '&quot;')}">`;
    const out = resolveAssets(html, editor);
    const src = out !== html ? /src="([^"]*)"/.exec(out)?.[1] : undefined;
    return src && src !== path ? src : undefined;
  };
  loadMahTypes(editor, resolve);
  editor.on('destroy', onPref(['placeholderStyle'], () => isMahActive(editor) && redrawPlaceholders(editor, resolve)));

  loadMahBlocks(editor);
  loadMahOverlay(editor);
  loadLogicMarks(editor);
  loadMahKeys(editor);
  loadLogicEdit(editor);
  loadComponentEdit(editor);
  loadMahDrag(editor);
  loadOpacityKeys(editor);
  loadDeepSelect(editor);
  loadPartEdit(editor);
  loadUndoSelection(editor);
  loadAdjust(editor);
  loadSpacingDrag(editor);
  loadEmailSettings(editor);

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
  // With its head there and before its body is drawn.
  editor.on('canvas:frame:load:head', ({ window: win }: { window?: Window } = {}) => secureCanvas(win?.document));
  editor.on('canvas:frame:load frame:load', () => applyCanvasCss(editor));

  // Coloured, bold or linked words are part of their text: a click on them is on the text.
  const words = (c: any) => {
    const parent = c?.parent?.();
    if (c.get('mahTag') || !parent || c.get('type') === 'textnode' || !(parent.isInstanceOf('text') || parent.get('mahWords'))) return;
    c.set({ mahWords: true, selectable: false, hoverable: false, draggable: false, highlightable: false }, { avoidStore: true });
  };
  editor.on('component:add', (c: any) => (words(c), c.onAll?.(words)));

  // A data table's look (stripes follow the rows): redraw its cells when it or its rows change.
  const redrawCells = (table: any) =>
    table?.onAll?.((c: any) => ['td', 'th'].includes(c.get('mahTag')) && c.view?.renderAttributes?.());
  editor.on('component:update:mahAttrs', (c: any) => c.get('mahTag') === 'table' && redrawCells(c));
  editor.on('component:add component:remove', (c: any) => {
    if (!['tr', 'td', 'th', 'tbody', 'thead'].includes(c?.get?.('mahTag'))) return;
    // After the move settles (the removed one has no parent any more).
    setTimeout(() => (editor as any).Components && editor.getWrapper()?.onAll((t: any) => t.get('mahTag') === 'table' && redrawCells(t)));
  });
}

export { formatMah };
