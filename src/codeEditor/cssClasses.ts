/**
 * The email's own CSS, mapped to its markup: every rule of its `<style>`
 * blocks (with the `@media` / `@supports` it sits in) and every class name
 * of its `class` attributes, by offset. Studio's editor uses it for
 * Ctrl+Click on a class (its rules), Shift+F12 (every use) and the hovers
 * (a class's rules; how many elements a selector matches).
 *
 * Velocity-tolerant: directives inside `<style>` (`#if(…)`, `#end`) are not
 * taken for selectors, and neither they nor `$refs` in a `class` value for names.
 */
import { scanSource } from '../htmlTools/devtools/sourceTag';
import { classWords, hasVelocity, ruleVelocity } from '../mah/cssVelocity';
import { velocityEnd } from '../mah/velocityText';

export interface CssSelectorPart {
  /** One selector of the rule's comma list, trimmed. */
  text: string;
  start: number;
  end: number;
}

export interface CssRule {
  /** The selector list as written, trimmed. */
  selector: string;
  selStart: number;
  selEnd: number;
  parts: CssSelectorPart[];
  /** The whole rule: selector to `}`. */
  start: number;
  end: number;
  /** The at-rules it sits in, outermost first (`@media only screen and (max-width:600px)`). */
  media: string[];
}

export interface ClassName {
  name: string;
  start: number;
  end: number;
}

export interface SelectorClass extends ClassName {
  rule: CssRule;
}

export interface CssIndex {
  rules: CssRule[];
  /** `.name` in a selector (start/end cover the name, without the dot). */
  selectorClasses: SelectorClass[];
  /** A name in a `class="…"` attribute. */
  uses: ClassName[];
}

/** At-rules whose block holds rules (the others, `@font-face`, `@keyframes`, are skipped whole). */
const GROUPING = /^@(-[a-z]+-)?(media|supports|document|layer|container)\b/i;
const CLASS_TOKEN = /^-?[_a-zA-Z][\w-]*$/;

/** End (exclusive) of the comment or Velocity at `i` (`${size}` has a brace of its own), or `i` when there is none. */
function skipCssJunk(css: string, i: number): number {
  if (css.startsWith('/*', i)) {
    const e = css.indexOf('*/', i + 2);
    return e < 0 ? css.length : e + 2;
  }
  if (css.startsWith('<!--', i)) return i + 4;
  if (css.startsWith('-->', i)) return i + 3;
  return css[i] === '$' || css[i] === '#' ? Math.max(i, velocityEnd(css, i)) : i;
}

/** End (exclusive) of the `{…}` block at `open`, quotes and comments honoured. */
function blockEnd(css: string, open: number, limit: number): number {
  let depth = 0;
  for (let i = open; i < limit; i++) {
    const j = skipCssJunk(css, i);
    if (j !== i) {
      i = j - 1;
      continue;
    }
    const c = css[i];
    if (c === '"' || c === "'") {
      const e = css.indexOf(c, i + 1);
      i = e < 0 ? limit : e;
    } else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i + 1;
  }
  return limit;
}

/** Where the next `{`, `;` or `}` is at top level (strings, brackets, comments skipped). */
function preludeEnd(css: string, i: number, limit: number): number {
  let paren = 0;
  for (; i < limit; i++) {
    const j = skipCssJunk(css, i);
    if (j !== i) {
      i = j - 1;
      continue;
    }
    const c = css[i];
    if (c === '"' || c === "'") {
      const e = css.indexOf(c, i + 1);
      i = e < 0 ? limit : e;
    } else if (c === '(' || c === '[') paren++;
    else if (c === ')' || c === ']') paren = Math.max(0, paren - 1);
    else if (!paren && (c === '{' || c === ';' || c === '}')) return i;
  }
  return limit;
}

/** Velocity before a selector (`#if($x)\n.a`, `$css`): its end, so the selector starts after it. */
function skipVelocity(text: string, i: number, limit: number): number {
  for (;;) {
    while (i < limit && /\s/.test(text[i])) i++;
    const code = i < limit ? ruleVelocity(text, i, 0) : undefined;
    if (!code) return i;
    i = Math.min(limit, code.end);
  }
}

function splitParts(text: string, start: number, end: number): CssSelectorPart[] {
  const parts: CssSelectorPart[] = [];
  let depth = 0;
  let from = start;
  const push = (a: number, b: number) => {
    while (a < b && /\s/.test(text[a])) a++;
    while (b > a && /\s/.test(text[b - 1])) b--;
    if (b > a) parts.push({ text: text.slice(a, b), start: a, end: b });
  };
  for (let i = start; i < end; i++) {
    const c = text[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth = Math.max(0, depth - 1);
    else if (c === ',' && !depth) {
      push(from, i);
      from = i + 1;
    }
  }
  push(from, end);
  return parts;
}

/** The rules of the CSS between `start` and `end` of `text`. */
function parseCss(text: string, start: number, end: number, rules: CssRule[]) {
  const media: string[] = [];
  const closes: number[] = [];
  let i = start;
  while (i < end) {
    if (closes.length && i >= closes[closes.length - 1]) {
      closes.pop();
      media.pop();
      continue;
    }
    const limit = closes.length ? closes[closes.length - 1] - 1 : end;
    const j = skipCssJunk(text, i);
    if (j !== i) {
      i = j;
      continue;
    }
    const c = text[i];
    if (/\s/.test(c) || c === '}' || c === ';') {
      i++;
      continue;
    }
    if (c === '@') {
      const p = preludeEnd(text, i, limit);
      if (text[p] !== '{') {
        i = p + 1;
        continue;
      }
      const close = blockEnd(text, p, limit + 1);
      const prelude = text.slice(i, p).replace(/\s+/g, ' ').trim();
      if (GROUPING.test(prelude)) {
        media.push(prelude);
        closes.push(close);
        i = p + 1;
      } else i = close;
      continue;
    }
    const selStart = skipVelocity(text, i, limit);
    if (selStart !== i) {
      i = selStart;
      continue;
    }
    const p = preludeEnd(text, i, limit);
    if (text[p] !== '{') {
      i = p + 1;
      continue;
    }
    let selEnd = p;
    while (selEnd > i && /\s/.test(text[selEnd - 1])) selEnd--;
    const close = blockEnd(text, p, limit + 1);
    if (selEnd > i) {
      rules.push({
        selector: text.slice(i, selEnd),
        selStart: i,
        selEnd,
        parts: splitParts(text, i, selEnd),
        start: i,
        end: close,
        media: media.slice(),
      });
    }
    i = close;
  }
}

/** `.name` occurrences in a selector, outside `[attr]` brackets, strings and `:not(…)` stays in. */
function classesOf(text: string, rule: CssRule, out: SelectorClass[]) {
  let bracket = 0;
  for (let i = rule.selStart; i < rule.selEnd; i++) {
    const c = text[i];
    const code = skipCssJunk(text, i);
    if (code > i) {
      i = code - 1;
      continue;
    }
    if (c === '[') bracket++;
    else if (c === ']') bracket = Math.max(0, bracket - 1);
    else if (c === '"' || c === "'") {
      const e = text.indexOf(c, i + 1);
      i = e < 0 || e > rule.selEnd ? rule.selEnd : e;
    } else if (c === '.' && !bracket) {
      const m = /^-?[_a-zA-Z][\w-]*/.exec(text.slice(i + 1, rule.selEnd));
      if (m && !/\d/.test(text[i - 1] || '')) {
        // `.btn-$size` is half a name.
        if (velocityEnd(text, i + 1 + m[0].length) < 0) out.push({ name: m[0], start: i + 1, end: i + 1 + m[0].length, rule });
        i += m[0].length;
      }
    }
  }
}

let last: { text: string; index: CssIndex } | null = null;

/** The CSS index of `text` (the last one is kept: hovers and lookups ask often). */
export function cssIndex(text: string): CssIndex {
  if (last && last.text === text) return last.index;
  const rules: CssRule[] = [];
  const STYLE = /<style\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = STYLE.exec(text))) {
    const start = m.index + m[0].length;
    const close = text.toLowerCase().indexOf('</style', start);
    const end = close < 0 ? text.length : close;
    parseCss(text, start, end, rules);
    STYLE.lastIndex = end;
  }
  const selectorClasses: SelectorClass[] = [];
  rules.forEach((r) => classesOf(text, r, selectorClasses));
  const uses: ClassName[] = [];
  for (const tag of scanSource(text).tags) {
    const a = tag.attrs.class;
    if (!a || a.valueEnd <= a.valueStart) continue;
    for (const { name, start } of classWords(a.rawValue)) {
      if (!CLASS_TOKEN.test(name)) continue;
      const s = a.valueStart + start;
      uses.push({ name, start: s, end: s + name.length });
    }
  }
  const index = { rules, selectorClasses, uses };
  last = { text, index };
  return index;
}

/** The class name at `offset` (in a `class` value or a selector), or null. */
export function classAt(index: CssIndex, offset: number): (ClassName & { where: 'attr' | 'selector' }) | null {
  const u = index.uses.find((c) => c.start <= offset && offset <= c.end);
  if (u) return { ...u, where: 'attr' };
  const s = index.selectorClasses.find((c) => c.start <= offset && offset <= c.end);
  return s ? { name: s.name, start: s.start, end: s.end, where: 'selector' } : null;
}

/** Every place a class is named, in selectors and in `class` attributes, in order. */
export const usesOfClass = (index: CssIndex, name: string): ClassName[] =>
  [...index.selectorClasses, ...index.uses].filter((u) => u.name === name).sort((a, b) => a.start - b.start);

/** Why the class `from` can't be called `to`; undefined when it can. */
export function classRenameProblem(index: CssIndex, from: string, to: string): string | undefined {
  if (!to) return 'A class needs a name';
  if (/\s/.test(to)) return `“${to}” is more than one class: a name has no spaces`;
  if (!CLASS_TOKEN.test(to)) return `“${to}” can’t be a class name: letters, digits, - and _, not starting with a digit`;
  return to !== from && usesOfClass(index, to).length ? `There is a class ${to} already` : undefined;
}

/** The rule whose selector `offset` is in, and the selector of its list under it. */
export function selectorAt(index: CssIndex, offset: number): { rule: CssRule; part: CssSelectorPart } | null {
  for (const rule of index.rules) {
    if (offset < rule.selStart || offset > rule.selEnd) continue;
    const part = rule.parts.find((p) => p.start <= offset && offset <= p.end) ?? rule.parts[0];
    return part ? { rule, part } : null;
  }
  return null;
}

/** The rules a class name appears in (each once). */
export function rulesOfClass(index: CssIndex, name: string): CssRule[] {
  const out: CssRule[] = [];
  for (const s of index.selectorClasses) if (s.name === name && out[out.length - 1] !== s.rule) out.push(s.rule);
  return out;
}

/** States and pseudo-elements no static page has: left out to ask which elements a selector is about. */
const DYNAMIC = /::?(hover|active|focus|focus-within|focus-visible|visited|link|target|checked|before|after|first-line|first-letter|placeholder|selection|marker|-webkit-[\w-]+|-moz-[\w-]+|-ms-[\w-]+)\b(\([^)]*\))?/gi;

/**
 * A selector `querySelectorAll` can answer: dynamic states and
 * pseudo-elements dropped (`a:hover` asks about `a`). `ignored` names what
 * was dropped; null when nothing is left to ask.
 */
export function queryable(selector: string): { query: string; ignored: string[] } | null {
  if (hasVelocity(selector)) return null;
  const ignored: string[] = [];
  const query = selector
    .replace(DYNAMIC, (m) => {
      ignored.push(m.replace(/\(.*$/, ''));
      return '';
    })
    .trim();
  if (!query || /[>+~]\s*$/.test(query)) return null;
  return { query, ignored };
}

/** The rule as written, its at-rules around it, indentation tidied (for a hover). */
export function ruleSource(text: string, rule: CssRule, maxLines = 14): string {
  const body = text.slice(rule.start, rule.end).replace(/\r\n?/g, '\n');
  const lines = body.split('\n');
  // The selector's column: the lines under it lose as much.
  const lineStart = text.lastIndexOf('\n', rule.start - 1) + 1;
  const col = /^[ \t]*/.exec(text.slice(lineStart, rule.start))![0].length;
  const tidy = lines.map((l, i) => (i ? l.replace(new RegExp(`^[ \\t]{0,${col}}`), '') : l).replace(/\s+$/, ''));
  let out = tidy.length > maxLines ? [...tidy.slice(0, maxLines - 1), '  …', tidy[tidy.length - 1].trim()] : tidy;
  for (let d = rule.media.length - 1; d >= 0; d--) out = [`${rule.media[d]} {`, ...out.map((l) => `  ${l}`), '}'];
  return out.join('\n');
}
