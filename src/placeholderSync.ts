/**
 * Placeholder image URLs (`…/placeholders/600x300-3b82f6.png`, drawn by the
 * app's own server: tools/placeholders.js) follow their element's size: set
 * an image's width or height and its placeholder is redrawn at that size.
 * A height of `auto` keeps the placeholder's proportions.
 *
 * MJML images (`mj-image` width/height attributes) and .mah `<img>` elements
 * (width/height in `mahAttrs`). Real images are never touched.
 */
import type { Component, Editor } from 'grapesjs';

const URL_RE = /(\/placeholders\/)(\d{1,4})(?:[x×](\d{1,4}))?(-[0-9a-f]{6}|-[0-9a-f]{3})?(\.png)?(?=$|[?#])/i;
const MAX_SIDE = 2000;

export interface PlaceholderUrl {
  width: number;
  height: number;
  /** The same placeholder at another size (color kept). */
  resize(width: number, height: number): string;
}

/** The size of a placeholder URL, or null for any other image. */
export function parsePlaceholderUrl(src: string): PlaceholderUrl | null {
  const m = URL_RE.exec(String(src || ''));
  if (!m) return null;
  const width = Number(m[2]);
  const height = m[3] === undefined ? width : Number(m[3]);
  if (!width || !height) return null;
  return {
    width,
    height,
    resize: (w, h) => src.replace(URL_RE, `$1${w}x${h}${m[4] || ''}${m[5] || '.png'}`),
  };
}

/** Whole pixels from `600`, `600px`; undefined for `auto`, `100%`, empty. */
const pxValue = (v: unknown) => {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(px)?\s*$/i.exec(String(v ?? ''));
  return m ? Math.round(Number(m[1])) : undefined;
};

/**
 * The placeholder URL for an element of `width` × `height` (either may be
 * unknown), or `src` itself when nothing changes.
 */
export function fitPlaceholder(src: string, width: unknown, height: unknown): string {
  const ph = parsePlaceholderUrl(src);
  if (!ph) return src;
  let w = pxValue(width);
  let h = pxValue(height);
  if (w === undefined && h === undefined) return src;
  if (w === undefined) w = Math.round((h! * ph.width) / ph.height);
  if (h === undefined) h = Math.round((w * ph.height) / ph.width);
  w = Math.max(1, Math.min(MAX_SIDE, w));
  h = Math.max(1, Math.min(MAX_SIDE, h));
  return w === ph.width && h === ph.height ? src : ph.resize(w, h);
}

interface MahAttr {
  name: string;
  value: string | null;
}

function syncMjImage(cmp: Component): void {
  const attrs = cmp.getAttributes();
  const src = String(attrs.src || '');
  const next = fitPlaceholder(src, attrs.width, attrs.height);
  if (next !== src) cmp.addAttributes({ src: next });
}

function syncMahImg(cmp: Component): void {
  const list = (cmp.get('mahAttrs') as MahAttr[]) || [];
  const get = (n: string) => list.find((a) => a.name === n)?.value;
  const src = String(get('src') || '');
  const next = fitPlaceholder(src, get('width'), get('height'));
  if (next !== src) cmp.set('mahAttrs', list.map((a) => (a.name === 'src' ? { ...a, value: next } : a)));
}

export default function loadPlaceholderSync(editor: Editor): void {
  editor.on('component:update:attributes', (cmp: Component) => {
    if (cmp?.get?.('type') === 'mj-image') syncMjImage(cmp);
  });
  editor.on('component:update:mahAttrs', (cmp: Component) => {
    if (cmp?.get?.('mahTag') === 'img') syncMahImg(cmp);
  });
}
