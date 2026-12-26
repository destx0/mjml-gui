/** Taking a class out of a stylesheet, and which classes only look unused. */
import { type Files, isStyles } from './nameUses';

/** Comments and texts blanked out, same length. */
const plainOf = (css: string) => css.replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|url\([^)]*\)/g, (m) => m.replace(/[^\n]/g, ' '));

interface Block {
  /** Of its selector, without the space before it. */
  start: number;
  open: number;
  /** After its `}`. */
  end: number;
  blocks: Block[];
}

function blocksOf(plain: string): Block[] {
  const root: Block[] = [];
  const stack: Block[] = [];
  let from = 0;
  for (let i = 0; i < plain.length; i++) {
    const ch = plain[i];
    if (ch === '#' && plain[i + 1] === '{') {
      const close = plain.indexOf('}', i);
      if (close < 0) break;
      i = close;
    } else if (ch === '{') {
      const start = from + (/^\s*/.exec(plain.slice(from, i))?.[0].length ?? 0);
      const block: Block = { start, open: i, end: plain.length, blocks: [] };
      (stack[stack.length - 1]?.blocks ?? root).push(block);
      stack.push(block);
      from = i + 1;
    } else if (ch === '}') {
      const block = stack.pop();
      if (block) block.end = i + 1;
      from = i + 1;
    } else if (ch === ';') from = i + 1;
  }
  return root;
}

/** The parts between commas, not those inside brackets. */
function partsOf(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    if ('(['.includes(text[i])) depth++;
    else if (')]'.includes(text[i])) depth--;
    else if (text[i] === ',' && !depth) {
      out.push(text.slice(from, i));
      from = i + 1;
    }
  }
  return [...out, text.slice(from)];
}

/** `css` without the rules for `.name`: whole rules, or its part of a list of selectors. */
export function removeClass(css: string, name: string): string {
  const plain = plainOf(css);
  // `:not(.name)` is about the others.
  const about = (part: string) => new RegExp(`\\.${name}(?![\\w-])`).test(part.replace(/:not\([^)]*\)/g, ''));
  const cuts: { from: number; to: number; by: string }[] = [];
  const cutBlock = (b: Block) => {
    let [from, to] = [b.start, b.end];
    while (from > 0 && /[ \t]/.test(css[from - 1])) from--;
    const line = /^[ \t]*\n/.exec(css.slice(to));
    if (line) to += line[0].length;
    // The space before it goes too, unless something else follows close.
    const above = /\n[ \t]*\n$/.exec(css.slice(0, from));
    const below = /^[ \t]*(\n|$)/.test(css.slice(to));
    if (above && below) from -= above[0].length - 1;
    cuts.push({ from, to, by: '' });
  };
  /** Whether nothing is left of it. */
  const visit = (b: Block): boolean => {
    const says = plain.slice(b.start, b.open);
    if (!says.startsWith('@')) {
      const parts = partsOf(says);
      const kept = parts.filter((p) => !about(p));
      if (!kept.length) return true;
      if (kept.length < parts.length) {
        const written = partsOf(css.slice(b.start, b.open));
        // A comma in a comment: the parts don't match, leave it.
        if (written.length === parts.length) cuts.push({ from: b.start, to: b.open, by: `${written.filter((_, i) => !about(parts[i])).map((p) => p.trim()).join(/\n/.test(says.trim()) ? ',\n' : ', ')} ` });
      }
    }
    const gone = b.blocks.filter(visit);
    // `@media` with nothing else in it.
    const rest = gone.reduce((text, g) => text.replace(plain.slice(g.start, g.end), ''), plain.slice(b.open + 1, b.end - 1));
    if (gone.length && gone.length === b.blocks.length && !rest.trim()) return true;
    gone.forEach(cutBlock);
    return false;
  };
  blocksOf(plain).filter(visit).forEach(cutBlock);
  return cuts.sort((a, b) => b.from - a.from).reduce((text, c) => text.slice(0, c.from) + c.by + text.slice(c.to), css);
}

/** `src` of a `.mah` file, without the rules in its own `<style>`. */
export const removeOwnClass = (src: string, name: string): string => src.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style\s*>)/gi, (_, open: string, css: string, close: string) => open + removeClass(css, name) + close);

/** The files that change without `names`. */
export function withoutClasses(files: Files, names: string[]): Files {
  const out: Files = {};
  Object.keys(files).forEach((path) => {
    const next = names.reduce((text, name) => (isStyles(path) ? removeClass(text, name) : path.endsWith('.mah') ? removeOwnClass(text, name) : text), files[path]);
    if (next !== files[path]) out[path] = next;
  });
  return out;
}

/** A class nothing names in full, but that may be used: half of it is written beside a variable, a condition says it, or another rule extends it. */
export function maybeUsed(files: Files): (name: string) => boolean {
  const starts = new Set<string>();
  const ends = new Set<string>();
  const said = new Set<string>();
  Object.keys(files).forEach((path) => {
    const src = files[path];
    if (isStyles(path)) {
      for (const m of plainOf(src).matchAll(/@extend\s+([^;}]+)/g)) for (const c of m[1].matchAll(/\.([\w-]+)/g)) said.add(c[1]);
      return;
    }
    for (const m of src.matchAll(/\b[\w-]+\s*=\s*"([^"]*(?:\$|\{\{)[^"]*)"/g)) {
      for (const s of m[1].matchAll(/([\w-]+)(?=\$[!{\w]|\{\{)/g)) starts.add(s[1]);
      for (const s of m[1].matchAll(/\}([\w-]+)/g)) ends.add(s[1]);
    }
    for (const m of src.matchAll(/#(?:set|if|elseif)\s*\([^\n]*/g)) for (const t of m[0].matchAll(/["']([^"'\n]*)["']/g)) t[1].split(/\s+/).forEach((w) => w && said.add(w));
  });
  return (name) => said.has(name) || [...starts].some((s) => name.startsWith(s)) || [...ends].some((e) => name.endsWith(e));
}
