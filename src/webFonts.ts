/**
 * Self-hosted web fonts (e.g. Hurme, Mulish) that travel inside the email.
 *
 * The app serves the font files itself (`webFonts` plugin option). The
 * editor UI and canvas load them by URL; exported HTML gets them as
 * `data:` URLs in an `@font-face` block, so the email depends on no font
 * host. Only the families (and weights) the email uses are embedded, and
 * the block is hidden from Outlook desktop (`<!--[if !mso]>`), which would
 * otherwise drop to Times New Roman instead of the fallback stack.
 */
import type { Editor } from 'grapesjs';

export interface WebFontFace {
  /** Font file URL (woff2, woff or ttf), relative to the app page or absolute. */
  url: string;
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
  fonts: WebFont[];
  /** Absolute URL → `data:` URL, filled in as files load. */
  data: Map<string, string>;
  ready: Promise<void>;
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

/** Put the used fonts into exported HTML as `data:` URLs (no-op when none are used or loaded). */
export function embedWebFonts(html: string, fonts: WebFont[], data: Map<string, string>): string {
  if (!fonts.length || typeof html !== 'string' || html.indexOf('</head>') < 0) return html;
  const css = fontFaceCss(usedFaces(html, fonts), (face) => data.get(absUrl(face.url)));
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

export const getWebFonts = (editor: Editor): WebFont[] => states.get(editor)?.fonts || [];

/** Resolves once every font file was read (or failed) for embedding. */
export const webFontsReady = (editor: Editor) => states.get(editor)?.ready || Promise.resolve();

/** Exported HTML with the email's web fonts embedded. */
export const embedEditorFonts = (editor: Editor, html: string) => {
  const st = states.get(editor);
  return st ? embedWebFonts(html, st.fonts, st.data) : html;
};

/** Register the fonts: editor UI + canvas load them, exports embed them. */
export default function loadWebFonts(editor: Editor, fonts: WebFont[] = []) {
  const list = fonts.filter((f) => f?.family && Array.isArray(f.faces) && f.faces.length);
  const data = new Map<string, string>();
  const ready =
    typeof fetch === 'function' && list.length
      ? Promise.all(
          allFaces(list).map(({ face }) => {
            const url = absUrl(face.url);
            return toDataUrl(url)
              .then((d) => void data.set(url, d))
              .catch((err) => console.warn(`[mahMail] font not available: ${url}`, err));
          }),
        ).then(() => undefined)
      : Promise.resolve();
  states.set(editor, { fonts: list, data, ready });
  if (!list.length || typeof document === 'undefined') return;
  // The app document (style pickers, previews) and the canvas frame.
  injectInto(document, list);
  const toCanvas = () => {
    try {
      injectInto(editor.Canvas.getDocument?.() as Document | undefined, list);
    } catch {
      // canvas not ready
    }
  };
  editor.on('canvas:frame:load', () => setTimeout(toCanvas));
  editor.onReady(toCanvas);
}
