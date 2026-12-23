/**
 * Dark mode: which color schemes the email declares (`color-scheme` /
 * `supported-color-schemes`), and optional colors for clients that honor
 * `prefers-color-scheme: dark` (Apple Mail, iOS, Outlook.com via
 * `[data-ogsc]` / `[data-ogsb]`). Gmail apps invert on their own.
 *
 * Settings live in the .mah file: a generated `<style>` in `<head>` whose
 * first line is the `mahmail:dark` meta comment (stripped from production
 * HTML). On export they also become `color-scheme` meta tags.
 */
import type { MahElement, MahNode } from './mah/ast';
import { getMahState } from './mah/editor/state';
import type { Editor } from 'grapesjs';

export const DARK_MARKER = 'mahmail:dark';
/** The class on the document and the id of its rules. */
const DARK_STYLE_ID = 'mah-dark-preview';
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

const TEXT_TAGS = ['div', 'p', 'span', 'li', 'td', 'th', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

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
export const MAH_CANVAS_DARK = mahDark('[data-mah-root]');

/** The dark rules, each selector behind `prefix` (a media query's contents have none). */
function darkRules(s: DarkSettings, prefix = '', sel: DarkSelectors = MAH_DARK): string[] {
  const p = (sels: string[]) => sels.map((x) => `${prefix}${x}`).join(', ');
  const out: string[] = [];
  if (s.background) out.push(`${p(sel.body)} { background-color: ${s.background} !important; }`);
  if (s.surface) out.push(`${p(sel.surface)} { background-color: ${s.surface} !important; }`);
  if (s.text) out.push(`${p(sel.text)} { color: ${s.text} !important; }`);
  if (s.link) out.push(`${p(sel.link)} { color: ${s.link} !important; }`);
  return out;
}

/** CSS for the email (meta comment first); '' when nothing is set. */
export function darkModeCss(settings: DarkSettings | null, sel: DarkSelectors = MAH_DARK): string {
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
export function darkPreviewCss(settings: DarkSettings | null, sel: DarkSelectors = MAH_DARK): string {
  const s = normalizeDark(settings);
  if (!s || s.scheme !== 'light dark') return '';
  const rules = darkRules(s, 'html.mah-dark-preview ', sel);
  // The canvas paints the body's background on the body element itself.
  if (s.background)
    rules.push(
      `html.mah-dark-preview body, html.mah-dark-preview [data-gjs-type="wrapper"], html.mah-dark-preview [data-mah-root] { background-color: ${s.background} !important; }`,
    );
  return rules.join('\n');
}

/**
 * An email with no dark colors of its own, as an inbox that darkens every
 * email shows it (Gmail's apps, Outlook): light turns dark, hues and pictures stay.
 */
export const AUTO_DARK_CSS = `html.mah-dark-preview { background: #1a1a1a !important; }
html.mah-dark-preview body { min-height: 100vh; filter: invert(.9) hue-rotate(180deg); }
html.mah-dark-preview :is(img, video) { filter: invert(1) hue-rotate(180deg); }`;

/** Shows (or stops showing) a document of the email in dark mode. */
export function paintDark(doc: Document | null | undefined, on: boolean, settings: DarkSettings | null, sel: DarkSelectors = MAH_DARK) {
  if (!doc?.head) return;
  doc.documentElement.classList.toggle(DARK_STYLE_ID, on);
  let el = doc.getElementById(DARK_STYLE_ID);
  if (!el) {
    el = doc.createElement('style');
    el.id = DARK_STYLE_ID;
    doc.head.appendChild(el);
  }
  // "Light only" asks inboxes not to darken it: it stays as it is.
  const css = !on || settings?.scheme === 'light' ? '' : darkPreviewCss(settings, sel) || AUTO_DARK_CSS;
  if (el.textContent !== css) el.textContent = css;
}

/** Settings from a generated `<style>` text; null when it isn't one. */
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
/* Editor                                                               */
/* ------------------------------------------------------------------ */

/* .mah keeps the settings in the file: a generated `<style>` in `<head>`
   whose first line is the `mahmail:dark` meta comment. */
const styleText = (n: MahElement) => n.children.map((c) => (c.type === 'text' ? c.value : '')).join('');
const mahHead = (prefix: MahNode[]) => prefix.find((n): n is MahElement => n.type === 'element' && n.name === 'head');
const isDarkStyle = (n: MahNode): n is MahElement => n.type === 'element' && n.name === 'style' && styleText(n).includes(DARK_MARKER);

export const getDarkSettings = (editor: Editor): DarkSettings | null => {
  const mah = getMahState(editor);
  const style = mah && mahHead(mah.prefix)?.children.find(isDarkStyle);
  return style ? parseDarkCss(styleText(style)) : null;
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
  if (!getMahState(editor)) return;
  setMahDark(editor, next);
  editor.trigger(evDarkChange, next);
  syncDarkPreview(editor);
}

/* ------------------------------------------------------------------ */
/* Canvas previews: Dark and Outlook desktop                            */
/* ------------------------------------------------------------------ */

const darkOn = new WeakMap<Editor, boolean>();
export const isDarkPreview = (editor: Editor) => !!darkOn.get(editor);

/** Keep the canvas Dark preview (class + rules) in step with the settings. */
export function syncDarkPreview(editor: Editor) {
  paintDark(editor.Canvas?.getDocument?.(), isDarkPreview(editor), getDarkSettings(editor), MAH_CANVAS_DARK);
}

export function setDarkPreview(editor: Editor, on: boolean) {
  darkOn.set(editor, on);
  syncDarkPreview(editor);
  editor.trigger(evDarkChange);
}
