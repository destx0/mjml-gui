/** `example.com/shop`, `www.acme.io`: a web address without its scheme. */
const BARE = /^[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+([/:?#].*)?$/iu;

/**
 * A link as it was typed, ready for an `href`: a bare domain gets `https://`, else it is a
 * file next to the email, which there is none of. Variables, `#anchors`, paths, `mailto:`
 * and everything that has a scheme stay as they are.
 */
export function webAddress(typed: string): string {
  const v = typed.trim();
  return BARE.test(v) ? `https://${v}` : v;
}
