/**
 * Built-in placeholder images, like placehold.co but generated locally: a
 * small landscape, clouds, a blob with a face or a plain blob (Settings →
 * Email editor → Placeholder style; drawn in `placeholderArt.ts`), labelled with
 * its dimensions (or a short text). They're self-contained `data:` SVG URIs, so the canvas and previews render
 * them offline, with no image host.
 *
 * Canvas and UI only: SVG fails in Gmail and Outlook, so a placeholder is
 * never written into an image's `src`. Sources name their image with a
 * `cid:` reference (`cid:logo`); the canvas shows the project image of that
 * name, or `cidPlaceholder()` until there is one.
 *
 * Shapes and colors are "random" (pastels), picked from a seed (by
 * default the size and label), so one image always gets the same look: re-rendering or
 * re-exporting never changes the source.
 */
import { drawPlaceholder, pastelFor, type PlaceholderStyle } from './placeholderArt';
import { pref } from './settings/preferences';

export { pastelFor };

export interface PlaceholderOptions {
  /** How it is drawn (default: the one chosen in Settings). */
  style?: PlaceholderStyle;
  /** Blob color (default: a pastel from `seed`). */
  bg?: string;
  /** Label color (default: a darker shade of the blob's hue). */
  fg?: string;
  /** Label (default `W×H`). An empty string draws no label. */
  text?: string;
  /** Picks the shape and pastel (e.g. the image's name), so same-size images differ. */
  seed?: string;
}

/** SVG markup of a placeholder (sizes in px). */
export function placeholderSvg(width: number, height: number, opts: PlaceholderOptions = {}): string {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const label = opts.text ?? `${w}×${h}`;
  const seed = opts.seed ?? `${w}x${h}:${label}`;
  const colors = pastelFor(seed);
  return drawPlaceholder(opts.style ?? pref('placeholderStyle'), { w, h, seed, colors: { bg: opts.bg || colors.bg, fg: opts.fg || colors.fg }, label });
}

/** A placeholder image URI for `src` attributes. */
export function placeholderImage(width: number, height = width, opts: PlaceholderOptions = {}): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(placeholderSvg(width, height, opts))}`;
}

/** True for an image made by `placeholderImage`. */
export const isPlaceholderImage = (src: string) => /^data:image\/svg\+xml;charset=utf-8,%3Csvg/.test(String(src || ''));

/** The name of a `cid:` reference (`cid:logo@x` → `logo@x`), or '' for other sources. */
export const cidName = (src: unknown) => {
  const m = /^\s*cid:(.*)$/i.exec(String(src ?? ''));
  return m ? m[1].trim() : '';
};

/** Default box for a `cid:` image with no known size (a fluid image, a background). */
const CID_BOX = { width: 600, height: 300 };

/**
 * What the canvas shows for a `cid:` image that has no project file yet: a
 * picture labelled with the reference and its size, its shapes and color
 * picked by the name (so `cid:logo` keeps its look). Never stored in the source or exports.
 */
export function cidPlaceholder(ref: string, width?: number, height?: number, style: PlaceholderStyle = pref('placeholderStyle')): string {
  const name = cidName(ref) || ref.replace(/^cid:/i, '');
  const w = Math.max(16, Math.round(width || CID_BOX.width));
  // Unknown height (`auto`): a 3:2 box (a 16px icon stays square).
  const h = Math.max(16, Math.round(height || (width ? (w <= 96 ? w : w * (2 / 3)) : CID_BOX.height)));
  const dims = `${width ? w : 'auto'}×${height ? h : 'auto'}`;
  const svg = drawPlaceholder(style, { w, h, seed: name, colors: pastelFor(name), label: `cid:${name}`, second: dims, short: name });
  // Safe in quoted attributes and unquoted CSS url(): quotes and parentheses escaped.
  // What it stands in for goes last, for `cidsShown`.
  const uri = (s: string) => encodeURIComponent(s).replace(/'/g, '%27').replace(/\(/g, '%28').replace(/\)/g, '%29');
  return `data:image/svg+xml;charset=utf-8,${uri(svg)}#cid:${uri(name)}`;
}

/** `text` with the stand-ins of `cidPlaceholder` as the references they stand in for (the Inspector). */
export const cidsShown = (text: string): string =>
  text.includes('#cid:')
    ? text.replace(/data:image\/svg\+xml;charset=utf-8,[\w%.!~*-]*#cid:([\w%.!~*-]*)/g, (all, name: string) => {
        try {
          return `cid:${decodeURIComponent(name)}`;
        } catch {
          return all;
        }
      })
    : text;
