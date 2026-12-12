/**
 * Dark mode: which color schemes the email declares (`color-scheme` /
 * `supported-color-schemes`), and optional colors for clients that honor
 * `prefers-color-scheme: dark` (Apple Mail, iOS, Outlook.com via
 * `[data-ogsc]` / `[data-ogsb]`). Gmail apps invert on their own.
 *
 * Settings live on the `<mjml>` root (like the breakpoints). On export they
 * become a generated `<mj-style>` (its first line a `mahmail:dark` meta
 * comment, stripped from production HTML) plus `color-scheme` meta tags;
 * loading reads the meta back and drops the generated block.
 *
 * Colors reach elements through classes added at compile time (never in the
 * source): `mah-dark-body` (the body), `mah-dark-surface` (sections,
 * wrappers, columns, boxes: only those with a background change),
 * `mah-dark-text` (text and tables). The canvas gets the same classes, so
 * its Dark preview uses the same rules.
 */
import type { MahElement, MahNode } from './mah/ast';
import { getMahState } from './mah/editor/state';
import type { Component, Editor } from 'grapesjs';
import { ENDING_TAGS, MjmlNode, scanMjml } from './mjmlScan';

export const DARK_MARKER = 'mahmail:dark';
export const DARK_PROP = 'mah-dark';
export const DARK_CLASSES = { body: 'mah-dark-body', surface: 'mah-dark-surface', text: 'mah-dark-text' } as const;
export const evDarkChange = 'mjml:dark-mode';

export type ColorScheme = 'light' | 'light dark';
export interface DarkSettings {
  /** `light`: light only (asks clients not to darken); `light dark`: both, with the colors below. */
  scheme?: ColorScheme;
  /** Page background (the body). */
  background?: string;
  /** Sections, wrappers, columns and boxes that have a background. */
  surface?: string;
  /** Text and tables. */
  text?: string;
  /** Links inside text. */
  link?: string;
}

const COLOR_KEYS = ['background', 'surface', 'text', 'link'] as const;
const cssColor = (v: unknown) => (/^(#[0-9a-f]{3,8}|[a-z]+|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\))$/i.test(String(v || '').trim()) ? String(v).trim() : '');

/** Clean settings; null when nothing is set. */
export function normalizeDark(raw: unknown): DarkSettings | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const out: DarkSettings = {};
  if (r.scheme === 'light' || r.scheme === 'light dark') out.scheme = r.scheme;
  if (out.scheme === 'light dark') COLOR_KEYS.forEach((k) => cssColor(r[k]) && (out[k] = cssColor(r[k])));
  return out.scheme ? out : null;
}

const SURFACE_SEL = [`.${DARK_CLASSES.surface}[style*="background"]`, `.${DARK_CLASSES.surface} > table[style*="background"]`];
const TEXT_TAGS = ['div', 'p', 'span', 'li', 'td', 'th', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'];
const TEXT_SEL = TEXT_TAGS.map((t) => `.${DARK_CLASSES.text} ${t}`);

/** What each dark color applies to. */
export interface DarkSelectors {
  body: string[];
  surface: string[];
  text: string[];
  link: string[];
  /** Outlook.com (`[data-ogsb]`) background targets. */
  ogsbBody: string[];
  ogsbSurface: string[];
}

/** MJML: classes added at compile time (see `applyDarkClasses`). */
const MJML_DARK: DarkSelectors = {
  body: ['body', `.${DARK_CLASSES.body}`],
  surface: SURFACE_SEL,
  text: TEXT_SEL,
  link: [`.${DARK_CLASSES.text} a`],
  ogsbBody: [`.${DARK_CLASSES.body}`],
  ogsbSurface: [`.${DARK_CLASSES.surface}[style*="background"]`],
};

/**
 * .mah: the compiler's own structure, no classes needed. The root is
 * `[role="article"]`; surfaces are elements with an inline background (the
 * compiler inlines stylesheet backgrounds); buttons (links with a
 * background) keep their colors.
 */
const mahDark = (root: string): DarkSelectors => ({
  body: ['body', root],
  surface: [`${root} [style*="background"]`, `${root} [bgcolor]`],
  text: TEXT_TAGS.map((t) => `${root} ${t}:not([style*="background"])`),
  link: [`${root} a:not([style*="background"])`],
  ogsbBody: [root],
  ogsbSurface: [`${root} [style*="background"]`],
});
export const MAH_DARK = mahDark('[role="article"]');
/** The canvas root of a .mah email (see mah/editor/canvas.ts). */
const MAH_CANVAS_DARK = mahDark('[data-mah-root]');

/** The dark rules, each selector behind `prefix` (a media query's contents have none). */
function darkRules(s: DarkSettings, prefix = '', sel: DarkSelectors = MJML_DARK): string[] {
  const p = (sels: string[]) => sels.map((x) => `${prefix}${x}`).join(', ');
  const out: string[] = [];
  if (s.background) out.push(`${p(sel.body)} { background-color: ${s.background} !important; }`);
  if (s.surface) out.push(`${p(sel.surface)} { background-color: ${s.surface} !important; }`);
  if (s.text) out.push(`${p(sel.text)} { color: ${s.text} !important; }`);
  if (s.link) out.push(`${p(sel.link)} { color: ${s.link} !important; }`);
  return out;
}

/** CSS for the email (meta comment first); '' when nothing is set. */
export function darkModeCss(settings: DarkSettings | null, sel: DarkSelectors = MJML_DARK): string {
  const s = normalizeDark(settings);
  if (!s) return '';
  const meta = `/* ${DARK_MARKER} ${JSON.stringify(s)} */`;
  const scheme = s.scheme === 'light' ? 'light only' : 'light dark';
  const lines = [meta, `:root { color-scheme: ${scheme}; supported-color-schemes: ${scheme}; }`];
  const rules = darkRules(s, '', sel);
  if (rules.length) {
    lines.push(`@media (prefers-color-scheme: dark) {\n${rules.map((r) => `  ${r}`).join('\n')}\n}`);
    // Outlook.com marks the elements it darkens.
    if (s.background || s.surface) {
      const og = (list: string[]) => list.map((x) => `[data-ogsb] ${x}`).join(', ');
      const bg = [s.background && `${og(sel.ogsbBody)} { background-color: ${s.background} !important; }`, s.surface && `${og(sel.ogsbSurface)} { background-color: ${s.surface} !important; }`];
      lines.push(...(bg.filter(Boolean) as string[]));
    }
    if (s.text) lines.push(`${sel.text.map((x) => `[data-ogsc] ${x}`).join(', ')} { color: ${s.text} !important; }`);
    if (s.link) lines.push(`${sel.link.map((x) => `[data-ogsc] ${x}`).join(', ')} { color: ${s.link} !important; }`);
  }
  return lines.join('\n');
}

/** Canvas preview of the dark colors: the same rules under `html.mah-dark-preview`. */
export function darkPreviewCss(settings: DarkSettings | null, sel: DarkSelectors = MJML_DARK): string {
  const s = normalizeDark(settings);
  if (!s || s.scheme !== 'light dark') return '';
  const rules = darkRules(s, 'html.mah-dark-preview ', sel);
  // The canvas paints the body's background on the body element itself.
  if (s.background)
    rules.push(
      `html.mah-dark-preview body, html.mah-dark-preview [data-gjs-type="wrapper"], html.mah-dark-preview [data-gjs-type="mj-body"], html.mah-dark-preview [data-mah-root] { background-color: ${s.background} !important; }`,
    );
  return rules.join('\n');
}

/** Settings from a generated `<mj-style>` text; null when it isn't one. */
export function parseDarkCss(css: string): DarkSettings | null {
  const at = (css || '').indexOf(DARK_MARKER);
  if (at < 0) return null;
  const end = css.indexOf('*/', at);
  try {
    return normalizeDark(JSON.parse(css.slice(at + DARK_MARKER.length, end < 0 ? undefined : end).trim()));
  } catch {
    return null;
  }
}

/** `<meta>` tags for the HTML `<head>` (from a compiled email that carries the meta comment). */
export function darkMetaTags(html: string, settings?: DarkSettings | null): string {
  const s = settings === undefined ? parseDarkCss(html) : normalizeDark(settings);
  if (!s) return html;
  const scheme = s.scheme === 'light' ? 'light only' : 'light dark';
  if (/<meta\s+name="color-scheme"/i.test(html)) return html;
  const tags = `<meta name="color-scheme" content="${scheme}"><meta name="supported-color-schemes" content="${scheme}">`;
  return html.replace(/<head(\s[^>]*)?>/i, (m) => `${m}${tags}`);
}

/* ------------------------------------------------------------------ */
/* Compile-time classes                                                 */
/* ------------------------------------------------------------------ */

const CLASS_FOR: Record<string, string> = {
  'mj-body': DARK_CLASSES.body,
  'mj-section': DARK_CLASSES.surface,
  'mj-wrapper': DARK_CLASSES.surface,
  'mj-column': DARK_CLASSES.surface,
  'mah-box': DARK_CLASSES.surface,
  'mj-text': DARK_CLASSES.text,
  'mj-table': DARK_CLASSES.text,
};

/** Add the dark-mode class of each element's kind to its `css-class` (compile time only). */
export function addDarkClasses(mjml: string): string {
  if (typeof mjml !== 'string' || !/<mj-(body|section|wrapper|column|text|table)\b|<mah-box\b/.test(mjml)) return mjml;
  const edits: { start: number; end: number; text: string }[] = [];
  const visit = (node: MjmlNode) => {
    const cls = CLASS_FOR[node.tag];
    if (cls) {
      const open = mjml.slice(node.start, node.openEnd);
      const has = /\scss-class="([^"]*)"/.exec(open);
      if (!has || !has[1].split(/\s+/).includes(cls)) {
        const text = has
          ? open.replace(/\scss-class="([^"]*)"/, (_m, v: string) => ` css-class="${`${v} ${cls}`.trim()}"`)
          : open.replace(/\s*(\/?)>$/, (_m, slash: string) => ` css-class="${cls}"${slash ? ' /' : ''}>`);
        edits.push({ start: node.start, end: node.openEnd, text });
      }
    }
    if (node.selfClosing || ENDING_TAGS.has(node.tag)) return;
    node.children.forEach(visit);
  };
  scanMjml(mjml).forEach(visit);
  if (!edits.length) return mjml;
  edits.sort((a, b) => b.start - a.start);
  let out = mjml;
  edits.forEach((e) => (out = out.slice(0, e.start) + e.text + out.slice(e.end)));
  return out;
}

/* ------------------------------------------------------------------ */
/* Editor                                                               */
/* ------------------------------------------------------------------ */

const mjmlRoot = (editor: Editor) => editor.getWrapper()?.findType('mjml')[0] as Component | undefined;

/* .mah keeps the settings in the file: a generated `<style>` in `<head>`
   whose first line is the `mahmail:dark` meta comment. */
const styleText = (n: MahElement) => n.children.map((c) => (c.type === 'text' ? c.value : '')).join('');
const mahHead = (prefix: MahNode[]) => prefix.find((n): n is MahElement => n.type === 'element' && n.name === 'head');
const isDarkStyle = (n: MahNode): n is MahElement => n.type === 'element' && n.name === 'style' && styleText(n).includes(DARK_MARKER);

export const getDarkSettings = (editor: Editor): DarkSettings | null => {
  const mah = getMahState(editor);
  if (mah) {
    const style = mahHead(mah.prefix)?.children.find(isDarkStyle);
    return style ? parseDarkCss(styleText(style)) : null;
  }
  return normalizeDark(mjmlRoot(editor)?.get(DARK_PROP));
};

function setMahDark(editor: Editor, next: DarkSettings | null) {
  const mah = getMahState(editor)!;
  let head = mahHead(mah.prefix);
  if (!head) {
    if (!next) return;
    head = { type: 'element', name: 'head', attrs: [], children: [] };
    mah.prefix.push(head, { type: 'text', value: '\n' });
  }
  const kids = head.children;
  const at = kids.findIndex(isDarkStyle);
  const css = darkModeCss(next, MAH_DARK);
  if (!css) {
    at >= 0 && kids.splice(at, 1);
  } else {
    const style: MahElement = { type: 'element', name: 'style', attrs: [], children: [{ type: 'text', value: `\n${css}\n` }] };
    if (at >= 0) kids[at] = style;
    else kids.push(style);
  }
  editor.trigger('update');
}

export function setDarkSettings(editor: Editor, settings: DarkSettings | null) {
  const next = normalizeDark(settings);
  if (getMahState(editor)) setMahDark(editor, next);
  else {
    const root = mjmlRoot(editor);
    if (!root) return;
    next ? root.set(DARK_PROP, next) : root.unset(DARK_PROP);
  }
  editor.trigger(evDarkChange, next);
  syncDarkPreview(editor);
}

/** The generated `<mj-style>` for export ('' without settings). */
export function darkExportStyle(root: Component): string {
  const css = darkModeCss(normalizeDark(root.get(DARK_PROP)));
  return css ? `<mj-style>\n${css}\n</mj-style>` : '';
}

/** Loading: read the settings from a generated `<mj-style>` and drop it (it's regenerated on export). */
export function absorbDarkMarkup(root: Component, textOf: (cmp: Component) => string) {
  const head = root.components().filter((c: Component) => c.get('type') === 'mj-head')[0];
  head
    ?.components()
    .filter((c: Component) => c.get('type') === 'mj-style')
    .forEach((style: Component) => {
      const s = parseDarkCss(textOf(style));
      if (!s) return;
      root.set(DARK_PROP, s);
      style.remove();
    });
}

/* ------------------------------------------------------------------ */
/* Canvas previews: Dark and Outlook desktop                            */
/* ------------------------------------------------------------------ */

const darkOn = new WeakMap<Editor, boolean>();
const DARK_STYLE_ID = 'mah-dark-preview';
export const isDarkPreview = (editor: Editor) => !!darkOn.get(editor);

/** Keep the canvas Dark preview (class + rules) in step with the settings. */
export function syncDarkPreview(editor: Editor) {
  const doc = editor.Canvas?.getDocument?.();
  if (!doc?.head) return;
  const on = isDarkPreview(editor);
  doc.documentElement.classList.toggle('mah-dark-preview', on);
  let el = doc.getElementById(DARK_STYLE_ID);
  if (!el) {
    el = doc.createElement('style');
    el.id = DARK_STYLE_ID;
    doc.head.appendChild(el);
  }
  const css = on ? darkPreviewCss(getDarkSettings(editor), getMahState(editor) ? MAH_CANVAS_DARK : MJML_DARK) : '';
  if (el.textContent !== css) el.textContent = css;
}

export function setDarkPreview(editor: Editor, on: boolean) {
  darkOn.set(editor, on);
  syncDarkPreview(editor);
  editor.trigger(evDarkChange);
}
