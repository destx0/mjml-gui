/**
 * Which addresses are safe to put in a page or an email.
 *
 * Browsers skip control characters and white space when they read an address's scheme
 * (`java\tscript:` runs), so it is read here the way they do.
 */

/** Control characters, every kind of space, and the invisible ones. */
// eslint-disable-next-line no-control-regex -- exactly those are looked for
const SKIPPED = /[\u0000-\u0020\u007f-\u00a0\u00ad\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u2064\u3000\ufeff]+/g;

/** The scheme of an address, in lower case and without its colon; '' when it has none. */
export function schemeOf(url: string): string {
  return /^([a-z][a-z0-9+.-]*):/i.exec(url.replace(SKIPPED, ''))?.[1].toLowerCase() ?? '';
}

/** An address that runs code, or opens a page written in the address itself. Pictures as `data:image/…` are fine. */
export function isScriptUrl(url: string): boolean {
  const scheme = schemeOf(url);
  if (scheme === 'javascript' || scheme === 'vbscript' || scheme === 'livescript') return true;
  return scheme === 'data' && /^data:(text\/(html|xml|javascript)|application\/(xhtml\+xml|xml|javascript))/i.test(url.replace(SKIPPED, ''));
}

/** Schemes no link in an email may have: they run code, or are blocked everywhere. */
export const isUnsafeLink = (url: string): boolean => ['javascript', 'vbscript', 'livescript', 'data'].includes(schemeOf(url));

const LINK_SCHEMES = new Set(['http', 'https', 'mailto', 'tel']);

/** A link that may come in with pasted text: the web, email, phone, a place in this email, or a Velocity variable. */
export function isPasteableLink(url: string): boolean {
  const v = url.trim();
  return /^[#$]/.test(v) || LINK_SCHEMES.has(schemeOf(v));
}
