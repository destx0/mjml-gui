/** `example.com/shop`, `www.acme.io`: a web address without its scheme. */
const BARE = /^[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+([/:?#].*)?$/iu;
/** `me@example.com`, with or without `?subject=…`. */
const EMAIL = /^[^\s@:/?#$%{}<>()"',;\\]+@[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+(\?.*)?$/iu;

/**
 * A link as it was typed, ready for an `href`: a bare domain gets `https://` and an email
 * address `mailto:`, else each is a file next to the email, which there is none of. Variables,
 * `#anchors`, paths and everything that has a scheme stay as they are.
 */
export function webAddress(typed: string): string {
  const v = typed.trim();
  if (EMAIL.test(v)) return `mailto:${v}`;
  return BARE.test(v) ? `https://${v}` : v;
}
