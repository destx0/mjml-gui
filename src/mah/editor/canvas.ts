/**
 * The canvas stylesheet for a .mah document: the project's compiled styles
 * (the `<link>`ed stylesheets and `<style>` blocks of the head), the
 * compiler's base resets and the same stacking rules the compiler generates,
 * so canvas widths behave like the email at each breakpoint.
 */
import { DARK_MARKER } from '../../darkMode';
import type { Component, Editor } from 'grapesjs';
import { MahNode, cloneNode, el as element, getAttr } from '../ast';
import { BASE_CSS, BODY_TEXT_MIN, PHONE_WIDTH, ownColors } from '../compile';
import { firstBranches } from '../cssVelocity';
import { CssItem, alignMark, deviceClasses, importantInMedia, longhands, markTextStyles, paintClasses, parseCss, parseDecls, printCss } from '../css';
import { fitBand } from './container';
import { resolvePath } from '../include';
import { FILL, MediaRule, RowInfo, primitiveCss, px } from '../lower';
import { compileStylesheet, isStylePath, styleFile, writeOutVars } from '../styles';
import { T } from './convert';
import { readAttr } from './attrs';
import { rowKey, rowRules } from './rowCanvas';
import { MahDocState, getMahState, hostOf } from './state';
import { docRtl, docStackAt, fullAt, rowInfoOf } from './types';

const STYLE_ID = 'mah-canvas-css';

/** Show blocks hidden on the device being previewed (dimmed), or hide them as the email would. */
const showHidden = new WeakMap<object, boolean>();
export const isShowingHidden = (editor: Editor) => showHidden.get(editor) ?? true;
export function setShowHidden(editor: Editor, on: boolean): void {
  showHidden.set(editor, on);
  applyCanvasCss(editor);
}

/**
 * `hide-on`: on Desktop, desktop-hidden blocks; below the stack width,
 * mobile-hidden ones. Shown dimmed with a dashed outline, or not at all.
 */
function hiddenCss(editor: Editor): string {
  const stackAt = docStackAt(editor);
  const look = isShowingHidden(editor)
    ? 'opacity: .45 !important; outline: 1px dashed rgba(127, 140, 132, .9) !important; outline-offset: -1px;'
    : 'display: none !important;';
  // Each width something switches at (`hide-at`), the stack width for the rest.
  const widths = new Set<number>();
  editor.getWrapper()?.onAll((c) => {
    const at = parseInt(String(readAttr(c, 'hide-at') ?? ''), 10);
    at > 0 && widths.add(at);
  });
  const css = (at: number, sel: string) => `@media (min-width: ${at + 1}px) { [data-mah-hide="desktop"]${sel} { ${look} } }
@media (max-width: ${at}px) { [data-mah-hide="mobile"]${sel} { ${look} } }`;
  return [css(stackAt, ':not([data-mah-hide-at])'), ...Array.from(widths, (at) => css(at, `[data-mah-hide-at="${at}"]`))].join('\n');
}

/** Per range of widths, which blocks don't show in it. */
function hiddenOn(editor: Editor): { query: string; gone: string }[] {
  const stackAt = docStackAt(editor);
  const seen = new Map<string, { at: number; on: string; sel: string }>();
  editor.getWrapper()?.onAll((c) => {
    const on = readAttr(c, 'hide-on');
    if (on !== 'mobile' && on !== 'desktop') return;
    const own = parseInt(String(readAttr(c, 'hide-at') ?? ''), 10);
    const at = own > 0 ? own : stackAt;
    const sel = `[data-mah-hide="${on}"]${own > 0 ? `[data-mah-hide-at="${own}"]` : ':not([data-mah-hide-at])'}`;
    seen.set(sel, { at, on, sel });
  });
  if (!seen.size) return [];
  const all = Array.from(seen.values());
  const edges = Array.from(new Set(all.map((h) => h.at))).sort((a, b) => a - b);
  return [0, ...edges].map((from, k) => {
    const to = edges[k];
    const query = [k && `(min-width: ${from + 1}px)`, to !== undefined && `(max-width: ${to}px)`].filter(Boolean).join(' and ');
    return { query, gone: all.filter((h) => (h.on === 'mobile' ? to !== undefined && to <= h.at : from >= h.at)).map((h) => h.sel).join(', ') };
  });
}

/** The room beside the email's column, each side. */
const GUTTER = '--mah-gutter';

/** Images drawn as a block, without an `align` of their own. */
const PLACED_IMG = `:is([data-mah-root], [data-gjs-type="${T.box}"], [data-gjs-type="${T.col}"], .mahl-slot) > img:not([data-mah-align])`;

const CHROME_CSS = `
body { margin: 0; }
[data-mah-root] { min-height: 100vh; }
/* Nothing in the email yet (sized by the page: a desktop email is drawn much smaller). */
[data-mah-root]:not(:has(> *))::after {
  content: "Drag an element here, or click one in Elements"; display: block; padding: 25vh 16px 0; text-align: center;
  font: 500 clamp(13px, 2.7vw, 28px)/1.4 ui-sans-serif, system-ui, sans-serif; color: #7a8478;
}
[data-mah-dragging] [data-mah-root]::after, [data-mah-root][data-mah-dragging]::after { visibility: hidden; }
/* Lines of Velocity take no room, as in the email: their code is beside it (\`logicMarks.ts\`). */
.mahl-directive { font: 0/0 monospace; margin: 0; padding: 0; }
.mahl-directive > span { display: none; }
.mahl-directive.gjs-selected, .mahl-directive.gjs-hovered { outline: none !important; }
:is(table, tbody, tr) > .mahl-directive { position: absolute; }
/* Room to drop between two of them, or before and after them all. */
[data-mah-dragging] .mahl-directive:is(:first-child, :last-child), [data-mah-dragging] .mahl-directive + .mahl-directive { min-height: 8px; }
/* A cell in the email: the space of what's in it stays in it. */
:where([data-mah-cell]) { display: flow-root; }
/* A box, section or column with nothing in it. */
:is([data-gjs-type="${T.box}"], [data-gjs-type="${T.col}"]):not(:has(> *)):not([style*="min-height"])::after {
  content: "Drop something here"; display: block; border: 1px dashed rgba(127, 140, 132, .45); border-radius: 6px;
  font: 500 11px/34px ui-sans-serif, system-ui, sans-serif; text-align: center; color: #7a8478;
}
/* A branch with nothing in it. */
.mahl-directive[data-mah-line~="open"]:has(+ .mahl-directive[data-mah-line~="close"])::after {
  content: "Drop something here"; display: block; margin: 2px 0 6px; border: 1px dashed rgba(127, 140, 132, .45); border-radius: 6px;
  font: 500 11px/34px ui-sans-serif, system-ui, sans-serif; text-align: center;
}
.mahl-directive[data-mah-room][data-mah-line~="open"]:has(+ .mahl-directive[data-mah-line~="close"])::after { box-sizing: border-box; height: var(--mah-room); margin: 0; line-height: calc(var(--mah-room) - 2px); overflow: hidden; }
.mahl-comment { display: none; }
[data-mah-inert] { display: inline-block; padding: 2px 8px; border: 1px dashed rgba(127, 140, 132, .9); border-radius: 4px; background: #f3f4f3; color: #4a514d; font: 500 12px/18px ui-monospace, monospace; }
[data-mah-inert]::before { content: attr(data-mah-inert); }
[data-gjs-type="${T.include}"] { cursor: default; }
.mahl-slot[data-mah-empty] {
  min-height: 36px; border: 1px dashed rgba(127, 140, 132, .45); border-radius: 6px;
  display: flex; align-items: center; justify-content: center; margin: 4px;
  font: 500 11px/1.4 ui-sans-serif, system-ui, sans-serif; color: #7a8478;
}
.mahl-slot[data-mah-empty]:empty::after { content: "Drop content here (" attr(data-mah-slot) ")"; }
/* As the compiler draws them: a divider is a 1px #ccc line, a quote a box, an image's align is not a float. */
hr { border: 0; border-top: 1px solid #cccccc; height: 0; margin: 8px 0; }
blockquote { margin: 0; }
:where([data-mah-root], [data-gjs-type="${T.box}"], [data-gjs-type="${T.col}"], .mahl-slot, .mah-grid td, .mah-grid td > [class^="mah-gs"]) > img { display: block; }
/* No wider than what it is in, as in the email; an image in a link or a text too. */
:where([data-mah-root]) img { max-width: 100%; height: auto; }
img[data-mah-align] { display: block; float: none; }
img[data-mah-align="center"] { margin-left: auto !important; margin-right: auto !important; }
img[data-mah-align="right"] { margin-left: auto !important; }
/* One without goes where the text around it goes (\`alignMark\`). */
:where([align="left"]) { --mah-at: left; }
:where([align="center"]) { --mah-at: center; }
:where([align="right"]) { --mah-at: right; }
@container style(--mah-at: center) { ${PLACED_IMG} { margin-left: auto !important; margin-right: auto !important; } }
@container style(--mah-at: right) { ${PLACED_IMG} { margin-left: auto !important; margin-right: 0 !important; } }
html.mah-dark-preview img[data-mah-dark] { content: var(--mah-dark); }
raw { display: block; }
/* Room under the email: what goes after its last block isn't dropped at the very edge, which scrolls. */
[data-mah-dragging] body { padding-bottom: 160px; }
[data-mah-dragging], [data-mah-dragging] * { cursor: grabbing !important; user-select: none !important; }
[data-mah-dragging] .gjs-hovered, [data-mah-dragging] .gjs-selected { outline: none !important; }
`;

/** Stylesheets the document uses: `<link rel=stylesheet>` and `<style>` in its head. */
function headStyles(state: MahDocState): { href?: string; css?: string }[] {
  const out: { href?: string; css?: string }[] = [];
  const walk = (nodes: MahNode[]): void =>
    nodes.forEach((n) => {
      if (n.type !== 'element') return;
      if (n.name === 'head') return walk(n.children);
      if (n.name === 'link' && /stylesheet/i.test(String(getAttr(n, 'rel') || '')) && getAttr(n, 'href')) out.push({ href: String(getAttr(n, 'href')) });
      if (n.name === 'style') {
        const css = n.children.map((c) => (c.type === 'text' ? c.value : '')).join('');
        // The generated dark mode block previews through the Dark toggle, not the OS setting.
        if (!css.includes(DARK_MARKER)) out.push({ css });
      }
    });
  walk(state.prefix);
  return out;
}

/** Top-level stylesheets of the project (no partials): for files without a head (components). */
function projectStyles(state: MahDocState): { href?: string; css?: string }[] {
  return Object.keys(state.files)
    .filter((p) => /^styles\/[^/_][^/]*\.css$/i.test(p))
    .sort()
    .map((p) => ({ href: `/${p}` }));
}

/** The document's stylesheets in the order they count: project files, or CSS written in its head. */
export function documentSheets(state: MahDocState): { path?: string; css?: string }[] {
  const refs = headStyles(state);
  return (refs.length ? refs : projectStyles(state)).map((s) => (s.href ? { path: styleFile(s.href.startsWith('/') ? s.href.slice(1) : resolvePath(state.path, s.href), (p) => state.files[p] !== undefined) } : { css: s.css }));
}

/** A device's text styles leave alone what a text or its class sets itself, as in the compiled email (`keepOwnLook` in `css.ts`). */
function ownLookFirst(items: CssItem[]): void {
  if (!items.some((it) => it.type === 'at' && it.rules?.some((r) => r.type === 'rule' && r.textStyle))) return;
  const setters = (prop: string) =>
    items.flatMap((it) => (it.type === 'rule' && it.selector.includes('.') && !it.selector.includes(':') && longhands(it.decls).some((d) => d.prop === prop) ? it.selector.split(',').filter((sel) => sel.includes('.')).map((sel) => sel.trim()) : []));
  items.forEach((it) => {
    if (it.type !== 'at' || !it.rules) return;
    it.rules = it.rules.flatMap((r): CssItem[] => {
      if (r.type !== 'rule' || !r.textStyle) return [r];
      return r.decls.map((d) => {
        const family = d.prop.replace(/^(margin|padding)-.*$/, '$1');
        const not = [`[style*="${d.prop}"]`, ...(family === d.prop ? [] : [`[style*="${family}:"]`]), ...setters(d.prop)];
        // `color` is also the end of `background-color`.
        if (d.prop === 'color') not.splice(0, 1, '[style^="color"]', '[style*=";color"]', '[style*="; color"]');
        const skip = `:where(:not(${not.join(', ')}))`;
        return { type: 'rule' as const, selector: r.selector.split(',').map((t) => t.trim() + skip).join(', '), decls: [d] };
      });
    });
  });
}

let cache: { key: string; css: string; canvas: string } | null = null;

/** The document's own CSS, with what it imports and its custom properties written out (cached until a style file changes). `canvas`: as the canvas needs it, not for the email. */
export function documentCss(state: MahDocState, canvas = false): string {
  const refs = headStyles(state);
  const list = refs.length ? refs : projectStyles(state);
  const styleFiles = Object.keys(state.files)
    .filter(isStylePath)
    .sort();
  const key = JSON.stringify([state.path, list, styleFiles.map((p) => [p, state.files[p]])]);
  if (cache?.key === key) return canvas ? cache.canvas : cache.css;
  const host = hostOf(state);
  const diagnostics: any[] = [];
  const all: CssItem[] = [];
  list.forEach((s) => {
    if (s.css !== undefined) all.push(...markTextStyles(parseCss(firstBranches(s.css))));
    else if (s.href) all.push(...parseCss(compileStylesheet(s.href.startsWith('/') ? s.href.slice(1) : resolvePath(state.path, s.href), host, diagnostics)));
  });
  const { items, vars } = writeOutVars(all);
  // As in the compiled email: media rules win over inline (layout) styles.
  importantInMedia(items);
  const out = printCss(items);
  ownLookFirst(items);
  // Not a device's: the compiled email places images once, for all of them.
  items.forEach((it) => {
    const mark = it.type === 'rule' && alignMark(it.decls);
    if (it.type === 'rule' && mark) it.decls.push(mark);
  });
  // A block's own style may use them.
  const known = vars.size ? `:root { ${[...vars].map(([name, value]) => `${name}: ${value};`).join(' ')} }\n` : '';
  const drawn = known + printCss(items);
  cache = { key, css: out, canvas: drawn };
  return canvas ? drawn : out;
}

/** Stacking and button rules for the rows and buttons on the canvas. */
function layoutRules(editor: Editor): string {
  const rules: MediaRule[] = [];
  const rows = new Map<string, RowInfo>();
  const stackAt = docStackAt(editor);
  const walk = (c: Component) => {
    const type = c.get('type');
    const attrs = (c.get('mahAttrs') as any[]) || [];
    if (type === T.row) {
      const info = rowInfoOf(c, editor);
      rows.set(rowKey(info), info);
    }
    if (type === T.btn) {
      const at = fullAt(c, editor);
      if (at) rules.push({ bp: at, selector: `a[data-mah-full="${at}"]`, decls: { display: 'block', width: '100%' } });
    }
    if (c.get('mahTag') === 'img') {
      const at = fullAt(c, editor);
      if (at) rules.push({ bp: at, selector: `img[data-mah-full="${at}"]`, decls: FILL });
    }
    if (type === T.prim) {
      const node = element(String(c.get('mahTag') || 'grid'), attrs, ((c.get('mahInner') as MahNode[]) || []).map(cloneNode));
      for (const it of primitiveCss(node, { stackAt, rtl: docRtl(editor) })) {
        const bp = it.type === 'at' && Number(/(\d+)px/.exec(it.prelude)?.[1]);
        if (bp && it.type === 'at') it.rules?.forEach((r) => r.type === 'rule' && rules.push({ bp, selector: r.selector, decls: Object.fromEntries(r.decls.map((d) => [d.prop, d.value])) }));
      }
      return;
    }
    c.components().forEach(walk);
  };
  const wrapper = editor.getWrapper();
  wrapper && walk(wrapper);
  const byBp = new Map<number, Map<string, Record<string, string>>>();
  rules.forEach((r) => {
    const at = byBp.get(r.bp) || (byBp.set(r.bp, new Map()), byBp.get(r.bp)!);
    if (!at.has(r.selector)) at.set(r.selector, r.decls);
  });
  const items: CssItem[] = Array.from(byBp.keys())
    .sort((a, b) => b - a)
    .map((bp) => ({
      type: 'at' as const,
      name: 'media',
      prelude: `(max-width: ${bp}px)`,
      rules: Array.from(byBp.get(bp)!).map(([selector, decls]) => ({
        type: 'rule' as const,
        selector,
        decls: Object.entries(decls).map(([prop, value]) => ({ prop, value, important: true })),
      })),
    }));
  return printCss([...Array.from(rows.values()).flatMap(rowRules), ...items]);
}

/**
 * The email's column: its width, in the middle, with the same room left and
 * right of it (`fitColumn`). What is in it goes where it goes in the email: at
 * the start, or as its own `align` and margins say. Wider boxes stick out;
 * a `full-bleed` one to the window's edges, what is in it staying at the email's
 * width (`fitBand`).
 */
const ROOT_CSS = `[data-mah-root] { border: 0 solid transparent !important; border-width: 0 var(${GUTTER}, 0px) !important; background-origin: border-box !important; }
[data-mah-root] [data-mah-wide]:not([data-mah-wide="full"]) { margin-left: var(--mah-out) !important; margin-right: var(--mah-out) !important; --mah-out: max(-1 * var(${GUTTER}, 0px), (100% - var(--mah-wide)) / 2); }
[data-mah-root] [data-mah-wide="full"] { margin-left: calc(-1 * var(${GUTTER}, 0px)) !important; margin-right: calc(-1 * var(${GUTTER}, 0px)) !important; border-left: max(0px, var(${GUTTER}, 0px) - var(--mah-pad-left, 0px)) solid transparent !important; border-right: max(0px, var(${GUTTER}, 0px) - var(--mah-pad-right, 0px)) solid transparent !important; background-origin: border-box !important; }`;

/** Measures the room beside the column: the email's own side space comes off it, and changes with the device. */
export function fitColumn(editor: Editor): void {
  const state = getMahState(editor);
  const root = editor.getWrapper()?.getEl() as HTMLElement | undefined;
  const win = root?.ownerDocument.defaultView;
  if (!state || !root || !win) return;
  const look = win.getComputedStyle(root);
  const pad = (parseFloat(look.paddingLeft) || 0) + (parseFloat(look.paddingRight) || 0);
  const width = px((state.body || []).find((a) => a.name === 'width')?.value) ?? 600;
  root.ownerDocument.documentElement.style.setProperty(GUTTER, `max(0px, (100vw - ${pad + width}px) / 2)`);
  root.querySelectorAll<HTMLElement>('[data-mah-wide="full"]').forEach(fitBand);
}
const fitting = new WeakSet<Window>();

const bodyAttr = (state: MahDocState, name: string) => (state.body || []).find((a) => a.name === name)?.value?.trim() || '';
const cssValue = (v: string) => (v && !/[;{}<>]/.test(v) ? v : '');

/** `<body link-underline>`: before the stylesheets, which win over it (as in the compiled email). */
function linkCss(state: MahDocState): string {
  const plain = /^(none|hover)$/i.test(bodyAttr(state, 'link-underline'));
  return plain ? 'a { text-decoration: none; }' : '';
}

/** `<body trim-end>`: as the compiler does (`trimEnd` in `lower.ts`). Not the lines and notes only the canvas shows. */
function trimCss(state: MahDocState, css: string): string {
  if (!(state.body || []).some((a) => a.name === 'trim-end')) return '';
  const last = ':nth-last-child(1 of :not(.mahl-directive, .mahl-comment))';
  // A band nobody sees the edges of keeps its space (`isPlainBand` in `lower.ts`).
  const seen = ['background', 'border:', 'border-', 'padding'].map((p) => `[style*="${p}"]`).concat(Array.from(paintClasses(parseCss(css)), (name) => `.${name}`));
  const holder = `:is([data-mah-box]:is([data-mah-cell] *, td *, ${seen.join(', ')}), [data-gjs-type="${T.col}"])`;
  const rule = (own: string, important = '') => `${holder} > ${last}${own}, ${holder} > .mahl-slot${last} > ${last}${own} { margin-bottom: 0${important}; }`;
  // One with a class for a device only: what that says there still wins.
  const device = Array.from(deviceClasses(parseCss(css)), (name) => `[data-mah-plain="${name}"]`);
  return [rule('[data-mah-plain=""]', ' !important'), device.length ? rule(`:is(${device.join(', ')})`) : ''].join('\n');
}

/** `<body link-hover link-underline="hover">`: text links under the pointer, not buttons and block menus. */
function linkHoverCss(state: MahDocState): string {
  const color = cssValue(bodyAttr(state, 'link-hover'));
  const decls = [color && `color: ${color} !important`, /^hover$/i.test(bodyAttr(state, 'link-underline')) && 'text-decoration: underline !important'].filter(Boolean);
  return decls.length ? `a:not([data-gjs-type="${T.btn}"], [data-gjs-type="${T.prim}"] *):not(:has(img)):hover { ${decls.join('; ')}; }` : '';
}

/**
 * `<body phone-text>` on a phone-wide canvas: each rule (and inline style)
 * that sets a size a little too small shows at the phone size, its px line
 * height in proportion. Before the stylesheets: their own phone rules win.
 */
export function phoneTextCss(state: MahDocState, css: string): string {
  if (!(state.body || []).some((a) => a.name === 'phone-text')) return '';
  const size = px(bodyAttr(state, 'phone-text')) ?? 16;
  const skip = `:not([data-gjs-type="${T.btn}"])`;
  const small = (v: string | undefined) => {
    const n = Number(/^(\d+(?:\.\d+)?)px$/.exec(v || '')?.[1] ?? NaN);
    return n >= BODY_TEXT_MIN && n < size ? n : undefined;
  };
  const rules: CssItem[] = [];
  parseCss(css).forEach((it) => {
    if (it.type !== 'rule' || it.selector.includes(':')) return;
    const last = (prop: string) => it.decls.filter((d) => d.prop === prop).pop()?.value;
    const from = small(last('font-size'));
    if (from === undefined) return;
    const lh = /^(\d+(?:\.\d+)?)px$/.exec(last('line-height') || '');
    const decls = [{ prop: 'font-size', value: `${size}px`, important: true }];
    lh && decls.push({ prop: 'line-height', value: `${Math.round((Number(lh[1]) * size) / from)}px`, important: true });
    rules.push({ type: 'rule', selector: it.selector.split(',').map((s) => s.trim() + skip).join(', '), decls });
  });
  const inline: string[] = [];
  for (let n = BODY_TEXT_MIN; n < size; n++) inline.push(`[style*="font-size: ${n}px"]${skip}`, `[style*="font-size:${n}px"]${skip}`);
  inline.length && rules.push({ type: 'rule', selector: inline.join(', '), decls: [{ prop: 'font-size', value: `${size}px`, important: true }] });
  return printCss([{ type: 'at', name: 'media', prelude: `(max-width: ${PHONE_WIDTH}px)`, rules }]);
}

/**
 * `<box gap>`: above each block but the first, as in the email (`boxGap.ts`).
 * A component or content area in the box stands for the blocks in it. Blocks that
 * don't show on a device don't count there.
 */
function gapCss(editor: Editor): string {
  const gaps = new Set<number>();
  editor.getWrapper()?.onAll((c) => {
    const gap = c.get('type') === T.box ? px(readAttr(c, 'gap')) : undefined;
    gap !== undefined && gaps.add(gap);
  });
  if (!gaps.size) return '';
  const through = `:is([data-gjs-type="${T.include}"], [data-gjs-type="${T.slot}"])`;
  const block = ':not(.mahl-directive, .mahl-comment)';
  // A linked picture is a block of its own there; some on one line stay on it.
  const link = `a:has(> img):not([data-gjs-type="${T.btn}"])`;
  const hidden = isShowingHidden(editor) ? [] : hiddenOn(editor);
  return Array.from(gaps, (gap) => {
    const box = `[data-mah-gap="${gap}"]`.repeat(3);
    const holder = `:is(${box}, ${box} > ${through}, ${box} > ${through} > ${through})`;
    return `${holder} > ${block} { margin-top: 0; margin-bottom: 0; }
${(hidden.length ? hidden : [{ query: '', gone: '' }]).map(({ query, gone }) => {
  const rule = `${holder} > ${block}${gone && `:not(${gone})`} ~ ${block} { margin-top: ${gap}px; }`;
  return query ? `@media ${query} { ${rule} }` : rule;
}).join('\n')}
${holder} > ${link}:not(a + a, :has(+ a)) { display: block; }`;
  }).join('\n');
}

/** Button hover colours (`hover-bg`, `hover-color`), as the compiler's rules do. */
function hoverRules(editor: Editor): string {
  const out: string[] = [];
  editor.getWrapper()?.onAll((c) => {
    if (c.get('type') !== T.btn) return;
    const attrs = (c.get('mahAttrs') as any[]) || [];
    const v = (n: string) => attrs.find((a: any) => a.name === n)?.value;
    const bg = v('hover-bg');
    const color = v('hover-color');
    const border = v('hover-border');
    const decls = [bg && `background-color: ${bg} !important`, color && `color: ${color} !important`, border && `border-color: ${border} !important`].filter(Boolean);
    decls.length && !decls.some((d) => /[{}<>]/.test(String(d))) && out.push(`[data-mah-hover="${c.cid}"]:hover { ${decls.join('; ')}; }`);
  });
  return out.join('\n');
}

export function canvasCss(editor: Editor): string {
  const state = getMahState(editor);
  if (!state) return '';
  const css = documentCss(state, true);
  return [CHROME_CSS, BASE_CSS, linkCss(state), phoneTextCss(state, css), layoutRules(editor), css, ownColors(bodyAttr(state, 'text-color'), bodyAttr(state, 'link-color')), trimCss(state, css), gapCss(editor), linkHoverCss(state), ROOT_CSS, hoverRules(editor), hiddenCss(editor)].join('\n');
}

/** The wrapper stands in for `<body>`: its class and style, and the column rules' anchor. */
export function paintRoot(editor: Editor): void {
  const state = getMahState(editor);
  const el = editor.getWrapper()?.getEl() as HTMLElement | undefined;
  if (!el) return;
  ['data-mah-root', 'data-mah-class', 'data-mah-style'].forEach((a) => el.removeAttribute(a));
  if (!state) return;
  el.setAttribute('data-mah-root', '');
  const body = state.body || [];
  const prevClass = el.getAttribute('data-mah-class-applied');
  prevClass && prevClass.split(/\s+/).forEach((c) => c && el.classList.remove(c));
  const cls = firstBranches(String(body.find((a) => a.name === 'class')?.value || ''));
  cls.split(/\s+/).forEach((c) => c && el.classList.add(c));
  el.setAttribute('data-mah-class-applied', cls);
  const style = firstBranches(body.find((a) => a.name === 'style')?.value || '');
  if (style) {
    const mark = alignMark(parseDecls(style));
    el.setAttribute('style', `${el.getAttribute('style') || ''};${style}${mark ? `;${mark.prop}:${mark.value}` : ''}`);
  }
  const dir = body.find((a) => a.name === 'dir')?.value || (docRtl(editor) ? 'rtl' : '');
  dir ? el.setAttribute('dir', dir) : el.removeAttribute('dir');
}

/** Write (or clear) the canvas stylesheet in the frame. */
export function applyCanvasCss(editor: Editor): void {
  const doc = editor.Canvas?.getDocument?.() as Document | undefined;
  if (!doc?.head) return;
  let style = doc.getElementById(STYLE_ID) as HTMLStyleElement | null;
  const css = canvasCss(editor);
  if (!css) {
    style?.remove();
    return;
  }
  if (!style) {
    style = doc.createElement('style');
    style.id = STYLE_ID;
    doc.head.appendChild(style);
  }
  if (style.textContent !== css) style.textContent = css;
  paintRoot(editor);
  fitColumn(editor);
  const win = doc.defaultView;
  if (win && !fitting.has(win)) {
    fitting.add(win);
    win.addEventListener('resize', () => fitColumn(editor));
  }
}

