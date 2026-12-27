/** Addresses in CSS (`background-image:url(…)`): writing, reading and replacing them. */

/** A picture's address as CSS: in quotes when it has a space, a quote or a bracket. */
export const cssUrl = (src: string): string => (/[()'"\s]/.test(src) ? `url('${src.replace(/'/g, '%27').replace(/"/g, '%22')}')` : `url(${src})`);

const CSS_URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')]*?))\s*\)/gi;

/** `css` with each `url()` address replaced (undefined: left as it is). Quotes stay as written. */
export const mapCssUrls = (css: string, change: (src: string) => string | undefined): string =>
  css.replace(CSS_URL, (all, double?: string, single?: string, bare?: string) => {
    const next = change(double ?? single ?? bare ?? '');
    const q = double !== undefined ? '"' : single !== undefined ? "'" : '';
    return next === undefined ? all : `url(${q}${next}${q})`;
  });

/** Every address in `css`, in order. */
export function cssUrls(css: string): string[] {
  const out: string[] = [];
  mapCssUrls(css, (src) => void (src && out.push(src)));
  return out;
}
