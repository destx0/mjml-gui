/**
 * Template code through the editor: the canvas HTML escapes template code
 * inside text and attribute values (`&amp;&amp;`, `&lt;`); `restoreTemplates`
 * undoes that inside template constructs only.
 */
import { TemplateLanguage } from './types';

/** Fast pre-check for whether `src` may contain template syntax for `lang`. */
export const hasTemplateSyntax = (lang: TemplateLanguage, src: string) =>
  lang.hasSyntax ? lang.hasSyntax(src) : lang.lex(src).some((t) => t.kind !== 'text');

const decodeText = (s: string) =>
  s.replace(/&(amp|lt|gt|quot|#39|#039|apos);/g, (_m, e: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#039': "'", apos: "'" })[e]!);
/** Inside an attribute value a `"` would end it: use Velocity's other quote. */
const decodeAttr = (s: string) => s.replace(/&(amp|lt|gt);/g, (_m, e: string) => ({ amp: '&', lt: '<', gt: '>' })[e]!).replace(/&quot;/g, "'");

/** Undo HTML escaping inside template code (text and attribute values). */
export function restoreTemplates(src: string, lang: TemplateLanguage | null): string {
  if (!lang || !/&(amp|lt|gt|quot|#39|#039|apos);/.test(src)) return src;
  // Where tags are, to tell attribute values from text.
  const tags: [number, number][] = [];
  const tagRe = /<\/?[a-zA-Z][^>]*>/g;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(src))) tags.push([m.index, m.index + m[0].length]);
  const inTag = (pos: number) => {
    let lo = 0;
    let hi = tags.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (tags[mid][1] <= pos) lo = mid + 1;
      else if (tags[mid][0] > pos) hi = mid - 1;
      else return true;
    }
    return false;
  };
  let out = '';
  let last = 0;
  lang.lex(src).forEach((t) => {
    if (t.kind === 'text' || t.kind === 'literal' || !/&[a-z#0-9]+;/.test(t.text)) return;
    out += src.slice(last, t.start) + (inTag(t.start) ? decodeAttr(t.text) : decodeText(t.text));
    last = t.end;
  });
  return last ? out + src.slice(last) : src;
}
