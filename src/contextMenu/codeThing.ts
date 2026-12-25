/** What a place in the code is: a tag, a class, a variable, a CSS property, a color, an address. */
export type ThingKind = 'color' | 'url' | 'variable' | 'directive' | 'class' | 'property' | 'tag' | 'attribute';
export interface CodeThing {
  kind: ThingKind;
  /** As it's written, to look for it elsewhere. */
  text: string;
  /** Its name alone. */
  name: string;
}

const isCss = (language: string) => /^(css|scss|sass|less)$/.test(language);

/** Everything on the line that has a name; of two in one place, the first of these. */
const FINDERS: { kind: ThingKind; re: RegExp; name?: (m: RegExpExecArray) => string; css?: boolean }[] = [
  { kind: 'url', re: /\b(?:https?:\/\/|mailto:|tel:)[^\s"'<>)]+/gi },
  { kind: 'color', re: /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})\b(?![\w-]*\s*[({])|\b(?:rgb|hsl)a?\([^)]*\)/gi },
  { kind: 'variable', re: /\$!?\{[\w.()"' -]+\}|\$!?[a-z_][\w-]*(?:\.[a-z_]\w*(?:\([^)]*\))?)*/gi, name: (m) => m[0].replace(/[!{}]/g, '') },
  { kind: 'directive', re: /#\{?(?:if|elseif|else|end|foreach|set|macro|parse|include|stop|break)\b\}?/g, name: (m) => m[0].replace(/[{}]/g, '') },
  { kind: 'tag', re: /<\/?([a-z][\w:-]*)/gi, name: (m) => m[1] },
];

/** Classes in `class="…"`, and in the selectors of a stylesheet. */
function classes(line: string, css: boolean): { at: number; name: string }[] {
  const out: { at: number; name: string }[] = [];
  for (const m of line.matchAll(/\bclass\s*=\s*(["'])(.*?)\1/gi)) {
    const start = m.index + m[0].indexOf(m[1]) + 1;
    for (const c of m[2].matchAll(/[a-z_-][\w-]*/gi)) out.push({ at: start + c.index, name: c[0] });
  }
  // `.a.b > .c {`: not a file's ending in a value.
  if (css || /^\s*[.&].*[{,]\s*$/.test(line)) for (const m of line.split('{')[0].matchAll(/\.(-?[a-z_][\w-]*)/gi)) if (!line.slice(0, m.index).includes(':') || line.includes('{')) out.push({ at: m.index, name: m[1] });
  return out;
}

/** `prop: value` in a stylesheet, a `style="…"`, or a line that is nothing else. */
function property(line: string, at: number, css: boolean): string | null {
  const inStyle = Array.from(line.matchAll(/\bstyle\s*=\s*(["'])(.*?)\1/gi)).find((m) => at >= m.index && at <= m.index + m[0].length);
  if (!css && !inStyle && !/^\s*[a-z-]+\s*:[^;<>]+;/i.test(line)) return null;
  const [text, from] = inStyle ? [inStyle[2], inStyle.index + inStyle[0].indexOf(inStyle[1]) + 1] : [line, 0];
  let start = 0;
  // Each declaration, its value included: about the property.
  for (const part of text.split(/[;{}]/)) {
    const m = /^\s*(-?[a-z][a-z-]*)\s*:/i.exec(part);
    if (m && at - from >= start && at - from <= start + part.length) return m[1].toLowerCase();
    start += part.length + 1;
  }
  return null;
}

/** What is at `column` (counted from 0) of a line. */
export function thingAt(line: string, column: number, language = 'html'): CodeThing | null {
  const css = isCss(language);
  for (const { kind, re, name } of FINDERS) {
    if (css && (kind === 'tag' || kind === 'variable' || kind === 'directive')) continue;
    for (const m of line.matchAll(re)) if (column >= m.index && column <= m.index + m[0].length) return { kind, text: m[0], name: name ? name(m) : m[0] };
  }
  const cls = classes(line, css).find((c) => column >= c.at && column <= c.at + c.name.length + (line[c.at] === '.' ? 1 : 0));
  if (cls) return { kind: 'class', text: cls.name, name: cls.name };
  const prop = property(line, column, css);
  if (prop) return { kind: 'property', text: prop, name: prop };
  for (const m of line.matchAll(/([a-z_:@][\w:.-]*)\s*=\s*(?:"[^"]*"|'[^']*')/gi)) if (column >= m.index && column <= m.index + m[0].length && line.lastIndexOf('<', m.index) > line.lastIndexOf('>', m.index)) return { kind: 'attribute', text: m[1], name: m[1] };
  return null;
}
