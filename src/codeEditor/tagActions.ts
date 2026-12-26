/**
 * `Ctrl+.` in the `.mah` code view: what can be done with the tag at the
 * cursor, and misspelled names with their fix. Pure: changes out.
 */
import { INLINE_TAGS, MAH_TAGS, isComponentTag } from '../mah/ast';
import { ROW_ATTRS } from '../mah/lower';
import { GLOBAL_ATTRS, TAGS } from '../mah/schema';
import type { CompletionContext } from './completions';
import type { Diagnostic } from './diagnostics';
import { type CodeChange, type SourceTag, addAttr, attrOf, elementEnd, removeAttr, sourceTags, tagAround } from './sourceTags';
import { addRequired, specsOf } from './tagHelp';

export interface TagAction {
  title: string;
  change: CodeChange;
}

/** Not wrapped: they only work where they are. */
const FIXED = new Set(['head', 'body', 'html', 'title', 'meta', 'link', 'style', 'col', 'li', 'tr', 'td', 'th', 'thead', 'tbody', 'item', 'include']);

const indentAt = (src: string, at: number) => /^[ \t]*/.exec(src.slice(src.lastIndexOf('\n', at - 1) + 1))![0];
const unitOf = (src: string) => (/\n\t/.test(src) ? '\t' : '  ');

/** Puts lines around an element, which moves in one step. */
function wrap(src: string, tag: SourceTag, before: string, after: string): { change: CodeChange; bodyAt: number } {
  const end = elementEnd(tag);
  const lineStart = src.lastIndexOf('\n', tag.start - 1) + 1;
  const pad = indentAt(src, tag.start);
  const inner = src.slice(tag.start, end).replace(/\n(?=[^\n])/g, `\n${unitOf(src)}`);
  // Beside other things on its line: around it, on the line.
  const alone = !src.slice(lineStart, tag.start).trim();
  const text = alone ? `${before}\n${pad}${unitOf(src)}${inner}\n${pad}${after}` : `${before}${src.slice(tag.start, end)}${after}`;
  return { change: { changes: [{ start: tag.start, end, text }], select: [tag.start, tag.start] }, bodyAt: tag.start };
}

function addColumn(src: string, row: SourceTag, tags: SourceTag[]): CodeChange | null {
  if (!row.mate) return null;
  const cols = tags.filter((t) => t.name === 'col' && !t.closing && t.parent === row);
  const last = cols[cols.length - 1];
  const at = last ? elementEnd(last) : row.end;
  const onLine = !!last && !src.slice(src.lastIndexOf('\n', last.start - 1) + 1, last.start).trim();
  const lead = !last || onLine ? `\n${last ? indentAt(src, last.start) : indentAt(src, row.start) + unitOf(src)}` : '';
  const caret = at + lead.length + '<col>'.length;
  return { changes: [{ start: at, end: at, text: `${lead}<col></col>` }], select: [caret, caret] };
}

/** What can be done with the tag at `offset`. */
export function tagActions(src: string, offset: number, ctx: CompletionContext): TagAction[] {
  const tags = sourceTags(src);
  const tag = tagAround(tags, offset);
  if (!tag) return [];
  const out: TagAction[] = [];
  const add = (title: string, change: CodeChange | null) => change && out.push({ title, change });
  const known = ctx.components?.some((c) => c.name === tag.name);
  if (known) add('Add the props it needs', addRequired(src, tag, ctx));
  // In a column, its row's actions too.
  const row = tag.name === 'row' ? tag : tag.name === 'col' && tag.parent?.name === 'row' ? tag.parent : undefined;
  if (row) {
    add('Add a column', addColumn(src, row, tags));
    const fluid = attrOf(row, 'fluid');
    if (fluid) add('Stack with media queries only', removeAttr(src, fluid));
    else if (!attrOf(row, 'no-stack') && !attrOf(row, 'stack-on')) add('Stack without media queries (fluid)', { ...addAttr(src, row, 'fluid') });
    const dir = attrOf(row, 'dir');
    if (!dir) add('Show the last column first on desktop', addAttr(src, row, 'dir', 'rtl'));
    else if (dir.value === 'rtl') add('Show the columns in their order on desktop', removeAttr(src, dir));
  }
  const inHead = (t?: SourceTag): boolean => !!t && (t.name === 'head' || inHead(t.parent));
  if (!FIXED.has(tag.name) && !INLINE_TAGS.has(tag.name) && !inHead(tag) && (tag.mate || tag.alone) && tag.parent?.name !== 'row') {
    add('Wrap in <box>', wrap(src, tag, '<box>', '</box>').change);
    const { change, bodyAt } = wrap(src, tag, '#if()', '#end');
    const caret = bodyAt + '#if('.length;
    add('Wrap in #if', { ...change, select: [caret, caret], suggest: true });
  }
  return out;
}

/* ---------- misspelled names ---------- */

/** How many letters to change, add, take out or swap (more than `max`: `max + 1`). */
export function distance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + same);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

/** The name meant by `typed`: one letter off, or two in a long one. */
export function meant(typed: string, names: string[]): string | undefined {
  const max = typed.length > 5 ? 2 : typed.length > 2 ? 1 : 0;
  let best: string | undefined;
  let least = max + 1;
  for (const n of names) {
    const d = distance(typed.toLowerCase(), n.toLowerCase(), max);
    if (d < least) [best, least] = [n, d];
  }
  return best;
}

/** HTML attributes that are right as they are, though close to one of ours. */
const HTML_ATTRS = /^(data-|aria-|xmlns|on[a-z]+$|v:|o:|w:)|^(name|media|type|content|charset|bgcolor|border|background|cellpadding|cellspacing|color|face|size|summary|headers|abbr|axis|nowrap|hspace|vspace|usemap|ismap|download|tabindex|label|value|cite|start|scope|rel|rowspan|colspan|sizes|loading|items?|hidden|clear|alink|vlink|link|text|sizes|thumbnail|height|width|align|valign|alt|src|href|target|icon|title|class|style|id|dir|lang|role|into)$/;
/** HTML tags beyond those of the schema. */
const HTML_TAGS = new Set('html abbr acronym address area article aside base basefont bdi bdo big button caption center cite code col colgroup dd del details dfn dir dl dt embed fieldset figcaption figure font footer form frame h5 h6 header hgroup input ins kbd label legend main map mark nav noscript object option optgroup param picture pre q rp rt ruby samp script select source spacer strike summary svg template textarea tfoot time track tt var wbr audio canvas iframe path circle rect line g body menu video dialog data progress output meter search slot frame frameset noframes nobr noembed marquee blink bgsound applet center tt keygen isindex listing plaintext xmp dir image multicol nextid rb rtc portal picture math'.split(' '));

/** In a drawing or a formula, the names are its own. */
const inForeign = (tag: SourceTag): boolean => !!tag.parent && (tag.parent.name === 'svg' || tag.parent.name === 'math' || inForeign(tag.parent));

/** Attributes stand between Velocity (`<a #if($x) href="…"#end>`): which are there can't be told. */
export function conditionalAttrs(src: string, tag: SourceTag): boolean {
  let at = tag.nameTo;
  for (const a of [...tag.attrs, undefined]) {
    if (/[$#{]/.test(src.slice(at, a ? a.from : tag.end))) return true;
    if (!a) break;
    if (a.value !== undefined && a.valueFrom !== undefined && !/["']/.test(src[a.valueFrom - 1]) && /[$#{]/.test(a.value)) return true;
    at = a.to;
  }
  return false;
}

const listed = (names: string[]) => `${names.slice(0, 6).join(', ')}${names.length > 6 ? '…' : ''}`;

/**
 * Tags and props there aren't, and attributes one letter off a real one, with
 * the fix when it is clear. Every one on a `<row>`, as the compiler has it.
 */
export function nameDiagnostics(src: string, ctx: CompletionContext, tags = sourceTags(src)): Diagnostic[] {
  const out: Diagnostic[] = [];
  const components = (ctx.components || []).map((c) => c.name);
  const tagNames = Object.keys(TAGS);
  for (const tag of tags) {
    if (tag.closing) continue;
    const { name } = tag;
    const isUse = components.includes(name);
    if (!TAGS[name] && !isUse) {
      const isComponent = isComponentTag(name);
      const plain = name.toLowerCase();
      if (!isComponent && (/[:@.]/.test(name) || TAGS[plain] || HTML_TAGS.has(plain) || MAH_TAGS.has(plain) || inForeign(tag))) continue;
      const fix = isComponent ? meant(name, components) : meant(name, tagNames.filter((n) => n.length > 2));
      // Without a fix, the compiler says where it looked for the component.
      if (isComponent && !fix) continue;
      out.push({
        severity: isComponent ? 'error' : 'warning', code: isComponent ? 'mah/include-missing' : 'mah/unknown-tag', source: '.mah', start: tag.nameFrom, end: tag.nameTo,
        message: `There is no <${name}>${fix ? `. Did you mean <${fix}>?` : ' in email: inboxes show what is in it and skip the tag'}`,
        ...(fix ? { fix: { title: `Change to <${fix}>`, text: fix, ...(tag.mate ? { also: [{ start: tag.mate.nameFrom, end: tag.mate.nameTo, text: fix }] } : {}) } } : {}),
      });
      continue;
    }
    if (conditionalAttrs(src, tag)) continue;
    const { own } = specsOf(tag, ctx);
    const itemOf = name === 'item' ? tag.parent?.name : undefined;
    // `<item>` in something that isn't a component of the project: its props aren't known.
    if (name === 'item' && !components.includes(itemOf ?? '')) continue;
    const takesProps = isUse || !!itemOf;
    const names = name === 'row' ? [...ROW_ATTRS, 'hide-on', 'hide-at', 'into'] : [...Object.keys(own), ...(takesProps ? ['into'] : Object.keys(GLOBAL_ATTRS))];
    // Plain HTML tags take more than the schema lists: only ours are checked in full.
    const ours = isUse || MAH_TAGS.has(name) || name === 'section';
    for (const a of tag.attrs) {
      if (names.includes(a.name)) continue;
      const isRow = name === 'row' && !/^(data|aria)-/.test(a.name);
      if (!takesProps && !isRow && (HTML_ATTRS.test(a.name) || (!ours && a.name.length < 5))) continue;
      const near = meant(a.name, names);
      const fix = near && !attrOf(tag, near) ? near : undefined;
      if (!fix && !takesProps && !isRow) continue;
      const what = itemOf ? `An item of <${itemOf}>` : `<${name}>`;
      const props = Object.keys(own);
      out.push({
        severity: 'warning', code: takesProps ? 'mah/unknown-prop' : isRow ? 'mah/row-attr' : 'mah/unknown-attr', source: '.mah', start: a.from, end: a.from + a.name.length, tagStart: tag.start,
        message: `${what} has no ${takesProps ? 'prop ' : ''}${a.name}${fix ? `. Did you mean ${fix}?` : `: it does nothing${takesProps && props.length ? `. It takes ${listed(props)}` : ''}`}`,
        ...(fix ? { fix: { title: `Change to ${fix}`, text: fix } } : {}),
      });
    }
  }
  return out;
}
