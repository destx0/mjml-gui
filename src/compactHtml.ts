/**
 * Smaller compiled HTML, same rendering: MJML's indentation and blank lines
 * go, and so does whitespace next to table and block structure tags (where
 * browsers and mail clients ignore it). Whitespace between inline content
 * (`</a> <b>`) and inside `<pre>` / `<textarea>` stays, as do template
 * directives on their own lines.
 *
 * Gmail clips messages over 102 KB; indentation alone is ~15% of an email.
 */
const STRUCTURE = '(?:table|tbody|thead|tfoot|tr|td|th|div|p|ul|ol|li|center|style|head|meta|title|body|html|link|xml|noscript|o:[\\w-]+|v:[\\w-]+|w:[\\w-]+)';
const STRUCT_END = new RegExp(`(<\\/?${STRUCTURE}\\b[^>]*>|<!--\\[if [^\\]]*\\]>|<!\\[endif\\]-->|<!--<!\\[endif\\]-->|<!--\\[if !mso\\]><!-->)\\s+(?=<)`, 'gi');
const STRUCT_START = new RegExp(`(>)\\s+(?=<\\/?${STRUCTURE}\\b|<!--\\[if |<!\\[endif\\]|<!--<!\\[endif\\])`, 'gi');

export function compactHtml(html: string): string {
  if (typeof html !== 'string' || !html) return html;
  // Keep preformatted blocks as they are.
  const kept: string[] = [];
  const masked = html.replace(/<(pre|textarea)\b[\s\S]*?<\/\1>/gi, (m) => `\u0000${kept.push(m) - 1}\u0000`);
  const out = masked
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .replace(STRUCT_END, '$1')
    .replace(STRUCT_START, '$1');
  // eslint-disable-next-line no-control-regex
  return out.replace(/\u0000(\d+)\u0000/g, (_m, i) => kept[Number(i)]);
}

/**
 * Production HTML carries no editor bookkeeping: the `grapesjs-mjml:` and
 * `mahmail:` CSS comments (responsive meta, generated-style markers, link
 * styles, presets, brand colors) that the editor writes
 * into `<mj-style>` for itself go, and a `<style>` left empty goes with them.
 */
export function stripEditorComments(html: string): string {
  if (typeof html !== 'string' || !/grapesjs-mjml:|mahmail:/.test(html)) return html;
  return html
    .replace(/\/\*\s*(?:grapesjs-mjml|mahmail):[\s\S]*?\*\/\s*/g, '')
    .replace(/<style\b[^>]*>\s*<\/style>/gi, '');
}
