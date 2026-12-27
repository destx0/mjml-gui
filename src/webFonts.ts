/**
 * Self-hosted web fonts (e.g. Mulish) for the editor and exported emails.
 *
 * Fonts come from the plugin's `webFonts` option (the app's own) plus the
 * open project's `fonts.json` (library context `webFonts`). The editor UI
 * and canvas load them by URL.
 *
 * Exports (per browser, `fontMode()`):
 * - `link` (default): an `@font-face` block pointing at the font files'
 *   public HTTPS URLs (`href`, else the app's own URL). A few hundred bytes.
 * - `inline`: the files as base64 `data:` URLs. Opt-in: every face adds
 *   tens of KB, quickly past Gmail's 16 KB `<style>` and 102 KB clipping
 *   limits (Gmail and Outlook ignore `@font-face` anyway).
 * - `off`: no web fonts; the fallback stacks show.
 *
 * Only the families (and weights) the email uses are included, and the
 * block is hidden from Outlook desktop (`<!--[if !mso]>`), which would
 * otherwise drop to Times New Roman instead of the fallback stack.
 */
import type { Editor } from 'grapesjs';

export interface WebFontFace {
  /** Font file URL (woff2, woff or ttf), relative to the app page or absolute. */
  url: string;
  /** Public HTTPS URL for emails (default: `url` resolved against the app). */
  href?: string;
  /** Numeric weight, 400 by default. */
  weight?: number;
  style?: 'normal' | 'italic';
}

export interface WebFont {
  /** CSS family name, e.g. `Hurme Geometric Sans 4`. */
  family: string;
  /** Name in font pickers (defaults to `family`). */
  label?: string;
  /** Fallback stack after the family, e.g. `Arial, sans-serif`. */
  fallback?: string;
  faces: WebFontFace[];
}

interface State {
  /** The app's fonts (plugin option). */
  app: WebFont[];
  /** The open project's fonts (`fonts.json`). */
  project: WebFont[];
  /** Absolute URL → `data:` URL, filled in when an inline export needs it. */
  data: Map<string, string>;
}

export type FontMode = 'link' | 'inline' | 'off';
export const FONT_MODES: FontMode[] = ['link', 'inline', 'off'];
const FONT_MODE_KEY = 'mahmail-export-fonts';
let fontModeCache: FontMode | null = null;
const isFontMode = (v: unknown): v is FontMode => FONT_MODES.includes(v as FontMode);

/** How exports carry web fonts (per browser): linked by URL unless embedding was chosen. */
export function fontMode(): FontMode {
  if (fontModeCache) return fontModeCache;
  let stored: unknown;
  try {
    stored = globalThis.localStorage?.getItem(FONT_MODE_KEY);
  } catch {
    // storage unavailable
  }
  fontModeCache = isFontMode(stored) ? stored : 'link';
  return fontModeCache;
}

/** Storage was written by something else: read it again when asked. */
export const reloadFontMode = () => void (fontModeCache = null);

export function setFontMode(mode: FontMode) {
  fontModeCache = isFontMode(mode) ? mode : 'link';
  try {
    globalThis.localStorage?.setItem(FONT_MODE_KEY, fontModeCache);
  } catch {
    // in memory only
  }
}

const states = new WeakMap<Editor, State>();
const STYLE_ATTR = 'data-mah-webfonts';

const quoteFamily = (family: string) => (/^[\w-]+$/.test(family) ? family : `'${family.replace(/'/g, '')}'`);

/** `font-family` value for a web font: the family, then its fallbacks. */
export const fontStack = (font: WebFont) => `${quoteFamily(font.family)}, ${font.fallback || 'Arial, sans-serif'}`;

const absUrl = (url: string) => {
  try {
    return typeof document === 'undefined' ? url : new URL(url, document.baseURI).href;
  } catch {
    return url;
  }
};

const formatOf = (url: string) => {
  const ext = (/\.(woff2|woff|ttf|otf)(?:[?#]|$)/i.exec(url)?.[1] || '').toLowerCase();
  return ext === 'ttf' ? 'truetype' : ext === 'otf' ? 'opentype' : ext || 'woff2';
};
const mimeOf = (url: string) => {
  const format = formatOf(url);
  return format === 'truetype' ? 'font/ttf' : format === 'opentype' ? 'font/otf' : `font/${format}`;
};

/** `@font-face` rules; `src` maps a face to the URL to use (skipped when empty). */
export function fontFaceCss(faces: { font: WebFont; face: WebFontFace }[], src: (face: WebFontFace) => string | undefined): string {
  return faces
    .map(({ font, face }) => {
      const url = src(face);
      if (!url) return '';
      return `@font-face { font-family: ${quoteFamily(font.family)}; font-style: ${face.style || 'normal'}; font-weight: ${face.weight || 400}; font-display: swap; src: url(${url}) format('${formatOf(face.url)}'); }`;
    })
    .filter(Boolean)
    .join('\n');
}

const allFaces = (fonts: WebFont[]) => fonts.flatMap((font) => font.faces.map((face) => ({ font, face })));

const weightOf = (value: string): number => {
  const v = value.trim().toLowerCase();
  if (v === 'bold' || v === 'bolder') return 700;
  if (v === 'normal' || v === 'lighter') return 400;
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : 400;
};

/** Closest face per CSS font matching (simplified: nearest weight, same style). */
function nearestFace(font: WebFont, weight: number, style: string) {
  const pool = font.faces.filter((f) => (f.style || 'normal') === style);
  const list = pool.length ? pool : font.faces;
  return list.reduce((best, f) => (Math.abs((f.weight || 400) - weight) < Math.abs((best.weight || 400) - weight) ? f : best), list[0]);
}

/**
 * Faces an HTML document needs: families named in its inline styles or CSS,
 * with the weights declared next to them (400 when none), plus bold when
 * the document has bold text anywhere (`<b>`, `<strong>`, headings,
 * `font-weight: bold`) since that can sit on an inner element.
 */
export function usedFaces(html: string, fonts: WebFont[]) {
  const blocks = [
    ...Array.from(html.matchAll(/\sstyle\s*=\s*"([^"]*)"/gi), (m) => m[1]),
    ...Array.from(html.matchAll(/\sstyle\s*=\s*'([^']*)'/gi), (m) => m[1]),
    ...Array.from(html.matchAll(/\{([^{}]*)\}/g), (m) => m[1]),
  ].map((b) => b.replace(/&quot;|&#39;/g, "'"));
  const anyBold = /<(b|strong|h[1-6])[\s>]/i.test(html) || /font-weight\s*:\s*(bold|[6-9]00)/i.test(html);
  // Weights wanted per font. Only the first web font in a stack counts: a
  // later one is a fallback that never shows while the first is embedded.
  const wanted = new Map<WebFont, Set<number>>();
  blocks.forEach((block) => {
    const w = /font-weight\s*:\s*([^;!]+)/i.exec(block)?.[1];
    Array.from(block.matchAll(/font-family\s*:\s*([^;}]+)/gi), (m) => m[1]).forEach((stack) => {
      const families = stack
        .replace(/!important/i, '')
        .split(',')
        .map((f) => f.trim().replace(/^['"]|['"]$/g, '').toLowerCase());
      const font = families.map((name) => fonts.find((f) => f.family.toLowerCase() === name)).find(Boolean);
      if (!font || !font.faces.length) return;
      if (!wanted.has(font)) wanted.set(font, new Set());
      wanted.get(font)!.add(w ? weightOf(w) : 400);
    });
  });
  const out: { font: WebFont; face: WebFontFace }[] = [];
  const seen = new Set<string>();
  fonts.forEach((font) => {
    const weights = wanted.get(font);
    if (!weights) return;
    if (anyBold) weights.add(700);
    weights.forEach((w) => {
      const face = nearestFace(font, w, 'normal');
      const key = `${font.family}\n${face?.url}`;
      if (face && !seen.has(key)) {
        seen.add(key);
        out.push({ font, face });
      }
    });
  });
  return out;
}

/** The URL an email links a face by: its public `href`, else the app's URL. */
export const publicFontUrl = (face: WebFontFace) => face.href || absUrl(face.url);

/**
 * Put the used fonts into exported HTML: as `data:` URLs from `data`
 * (inline), or linked by their public URLs when `data` is `'link'`. No-op
 * when none are used (or, inline, loaded).
 */
export function embedWebFonts(html: string, fonts: WebFont[], data: Map<string, string> | 'link'): string {
  if (!fonts.length || typeof html !== 'string' || html.indexOf('</head>') < 0) return html;
  const css = fontFaceCss(usedFaces(html, fonts), (face) => (data === 'link' ? publicFontUrl(face) : data.get(absUrl(face.url))));
  if (!css) return html;
  const block = `<!--[if !mso]><!--><style type="text/css" ${STYLE_ATTR}>\n${css}\n</style><!--<![endif]-->\n`;
  return html.replace('</head>', () => `${block}</head>`);
}

async function toDataUrl(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000) as unknown as number[]);
  return `data:${mimeOf(url)};base64,${btoa(bin)}`;
}

/** Add (or refresh) the `@font-face` block with URL sources in a document. */
function injectInto(doc: Document | undefined | null, fonts: WebFont[]) {
  if (!doc?.head || !fonts.length) return;
  const css = fontFaceCss(allFaces(fonts), (face) => absUrl(face.url));
  let style = doc.head.querySelector(`style[${STYLE_ATTR}]`);
  if (!style) {
    style = doc.createElement('style');
    style.setAttribute(STYLE_ATTR, '');
    doc.head.appendChild(style);
  }
  if (style.textContent !== css) style.textContent = css;
}

/** App fonts plus the project's (a project font replaces an app font of the same family). */
export const getWebFonts = (editor: Editor): WebFont[] => {
  const st = states.get(editor);
  if (!st) return [];
  const own = new Set(st.project.map((f) => f.family.toLowerCase()));
  return [...st.project, ...st.app.filter((f) => !own.has(f.family.toLowerCase()))];
};

const validFonts = (fonts: unknown): WebFont[] =>
  (Array.isArray(fonts) ? fonts : []).filter((f: any) => f?.family && Array.isArray(f.faces) && f.faces.length && f.faces.every((x: any) => typeof x?.url === 'string'));

/** Parse a project's `fonts.json` (`{ "fonts": [WebFont…] }` or a bare list). */
export function parseFontsFile(text: string | null | undefined): WebFont[] {
  if (!text) return [];
  try {
    const raw = JSON.parse(text);
    return validFonts(Array.isArray(raw) ? raw : raw?.fonts);
  } catch {
    return [];
  }
}

export const fontsFile = (fonts: WebFont[]) => `${JSON.stringify({ fonts }, null, 2)}\n`;

/**
 * Size the inline (base64) fonts would add to this HTML, in bytes; loads
 * the files it needs. 0 when no web font is used.
 */
export async function inlineFontBytes(editor: Editor, html: string): Promise<number> {
  const st = states.get(editor);
  if (!st) return 0;
  const faces = usedFaces(html, getWebFonts(editor));
  await loadFaces(st, faces.map((f) => f.face));
  return faces.reduce((sum, { face }) => sum + (st.data.get(absUrl(face.url))?.length || 0), 0);
}

async function loadFaces(st: State, faces: WebFontFace[]) {
  if (typeof fetch !== 'function') return;
  await Promise.all(
    faces.map(async (face) => {
      const url = absUrl(face.url);
      if (st.data.has(url)) return;
      try {
        st.data.set(url, await toDataUrl(url));
      } catch (err) {
        console.warn(`[mahMail] font not available: ${url}`, err);
      }
    }),
  );
}

/** Exported HTML with the email's web fonts, the way `fontMode()` says. */
export async function embedEditorFonts(editor: Editor, html: string, mode: FontMode = fontMode()): Promise<string> {
  const st = states.get(editor);
  const fonts = getWebFonts(editor);
  if (!st || !fonts.length || mode === 'off') return html;
  if (mode === 'link') return embedWebFonts(html, fonts, 'link');
  await loadFaces(st, usedFaces(html, fonts).map((f) => f.face));
  return embedWebFonts(html, fonts, st.data);
}

function injectEditorFonts(editor: Editor) {
  const fonts = getWebFonts(editor);
  if (!fonts.length || typeof document === 'undefined') return;
  injectInto(document, fonts);
  try {
    injectInto(editor.Canvas.getDocument?.() as Document | undefined, fonts);
  } catch {
    // canvas not ready
  }
}

/** The open project's fonts (`fonts.json`): font pickers, canvas and exports follow. */
export function setProjectFonts(editor: Editor, fonts: WebFont[] = []) {
  const st = states.get(editor);
  if (!st) return;
  const next = validFonts(fonts);
  if (JSON.stringify(next) === JSON.stringify(st.project)) return;
  st.project = next;
  injectEditorFonts(editor);
}

/** Register the fonts: editor UI + canvas load them, exports link (or embed) them. */
export default function loadWebFonts(editor: Editor, fonts: WebFont[] = []) {
  states.set(editor, { app: validFonts(fonts), project: [], data: new Map() });
  if (typeof document === 'undefined') return;
  editor.on('canvas:frame:load', () => setTimeout(() => injectEditorFonts(editor)));
  editor.onReady(() => injectEditorFonts(editor));
  injectEditorFonts(editor);
}
