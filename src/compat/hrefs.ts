/**
 * What can be wrong with a link's address, told from the address alone (no
 * network). Shared by the code view's checks (linkChecks.ts) and the Export
 * checks (quality.ts), so both agree.
 */

/** Template code (Velocity, Handlebars, Marketo, ESP merge tags) in a value. */
export const TEMPLATE_CODE = /\$!?\{[^}]*\}|\$!?[a-z_][\w-]*(?:\.[a-z_][\w-]*(?:\([^)]*\))?)*|\{\{[\s\S]*?\}\}|%%[^%]*%%|\*\|[^|]*\|\*/gi;
export const hasTemplate = (v: string) => /\$!?\{|\$!?[a-z_]|\{\{|%%|\*\|/i.test(v);
/** The address with template code as `x`. */
export const plainHref = (href: string) => href.replace(TEMPLATE_CODE, 'x').trim();

const SHORTENERS = /^(bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|buff\.ly|rebrand\.ly|cutt\.ly|shorturl\.at|tiny\.cc|rb\.gy|t\.ly|bl\.ink|s\.id)$/i;
const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)$|\.(local|test|internal|localhost|lan)$/i;
const STAGING_HOST = /^(staging|stage|stg|dev|test|uat|qa|preview|sandbox)[.-]|[.-](staging|stage|dev|uat|qa)\./i;

export const hostOf = (href: string): string | undefined => /^[a-z][a-z0-9+.-]*:\/\/([^/?#:]+)/i.exec(href)?.[1]?.toLowerCase();
export const isShortener = (host?: string) => !!host && SHORTENERS.test(host);
export const isLocalHost = (host?: string) => !!host && (LOCAL_HOST.test(host) || (!host.includes('x') && STAGING_HOST.test(host)));

const decodeUri = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** A `mailto:` or `tel:` that opens nothing (`plain`: see plainHref). */
export function isBadContact(plain: string): boolean {
  if (/^mailto:/i.test(plain)) {
    const addr = plain.slice(7).split('?')[0];
    return !addr || /\s/.test(addr) || !addr.split(',').every((x) => x.trim() === 'x' || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(decodeUri(x.trim())));
  }
  if (/^tel:/i.test(plain)) {
    const num = plain.slice(4);
    return num !== 'x' && (/[a-wyz]/i.test(num) || (num.match(/\d/g) || []).length < 3);
  }
  return false;
}

/** No `https:` or other scheme: goes nowhere from an inbox. */
export const isRelative = (href: string, plain: string) =>
  !/^#/.test(href) && !/^[a-z][a-z0-9+.-]*:/i.test(plain) && !!plain && plain !== 'x' && !hasTemplate(href.split(/[/?#]/)[0] || '');

/** A web address no browser can open (`https:/x.com`, `https://exa mple`, `https://example`). */
export function isBadWebAddress(plain: string): boolean {
  if (!/^https?:/i.test(plain)) return false;
  const host = /^https?:\/\/(?:[^/?#@]*@)?(\[[^\]]*\]|[^/?#:]*)/i.exec(plain)?.[1];
  if (!host) return true;
  if (/^\[|x/i.test(host) || LOCAL_HOST.test(host)) return false; // x: may be template code
  return !/^[^\s.]+(\.[^\s.]+)+\.?$/.test(host);
}
