/**
 * A project's Sass stylesheets as plain CSS, once (mahMail compiled Sass until
 * v1.101): variables become custom properties, `@use` an `@import`, nested
 * rules are written out, `//` notes become CSS ones. What has no CSS of its
 * own (mixins, loops, functions, sums) is told, and nothing is changed then.
 */
import { resolvePath } from './include';
import { isSassPath } from './styles';

export interface Converted {
  /** By new path. */
  files: Record<string, string>;
  /** Old path → new path. */
  moved: Record<string, string>;
  /** `styles/a.scss:12: …`: what has to be done by hand first. */
  problems: string[];
}

/** Where `target` is, as Sass looks for it. */
export function sassImport(from: string, target: string, has: (path: string) => boolean): string | undefined {
  const at = resolvePath(from, target);
  const slash = at.lastIndexOf('/') + 1;
  const [dir, name] = [at.slice(0, slash), at.slice(slash)];
  const names = /\.(s[ac]ss|css)$/i.test(name) ? [name, `_${name}`] : [`${name}.scss`, `_${name}.scss`, `${name}.css`, `${name}.sass`, `_${name}.sass`, `${name}/_index.scss`, `${name}/index.scss`];
  return names.map((n) => dir + n).find(has);
}

const NO_CSS = /^@(mixin|include|extend|function|return|if|else|each|for|while|debug|warn|error|at-root|content)\b/;
const FUNCS = /(?:^|[^\w-])((?:darken|lighten|saturate|desaturate|adjust-hue|mix|transparentize|fade-in|fade-out|opacify|percentage|round|ceil|floor|map-[a-z-]+|nth|index|length|append|join|unquote|quote|if)|(?:math|color|map|list|string|meta|selector)\.[\w-]+)\(/;

interface Ctx {
  path: string;
  text: string;
  /** What a variable is here: its own, one of a file this one uses, else any. Its value is for where CSS has no `var()`. */
  find(name: string): { css: string; value: string } | undefined;
  say(at: number, message: string): void;
  has(path: string): boolean;
  newPath(path: string): string;
}

type Part = { kind: 'note'; text: string } | { kind: 'decl'; text: string; at: number } | { kind: 'block'; head: string; at: number; from: number; to: number } | { kind: 'gap' };

/** What a block holds, in order. */
function partsOf(text: string, from: number, to: number): Part[] {
  const out: Part[] = [];
  let start = from;
  let lines = 0;
  const begun = () => text.slice(start, i).trim() !== '';
  let i = from;
  for (; i < to; i++) {
    const c = text[i];
    if (!begun()) {
      if (c === '\n' && ++lines === 2 && out.length) out.push({ kind: 'gap' });
      if (/\s/.test(c)) {
        start = i + 1;
        continue;
      }
      lines = 0;
      start = i;
    }
    if (c === '"' || c === "'") {
      for (i++; i < to && text[i] !== c; i++) if (text[i] === '\\') i++;
    } else if (c === '(') {
      for (let depth = 0; i < to; i++) {
        if (text[i] === '(') depth++;
        else if (text[i] === ')' && !--depth) break;
      }
    } else if (c === '#' && text[i + 1] === '{') i = text.indexOf('}', i);
    else if (c === '/' && (text[i + 1] === '/' || text[i + 1] === '*')) {
      const line = text[i + 1] === '/';
      const end = line ? text.indexOf('\n', i) : text.indexOf('*/', i + 2) + 2;
      const stop = end < (line ? 0 : 2) ? to : end;
      const note = (line ? text.slice(i + 2, stop) : text.slice(i + 2, stop - 2)).replace(/\*\//g, '* /').replace(/\b([\w-]+)\.scss\b/g, '$1.css');
      if (start === i) {
        out.push({ kind: 'note', text: line ? `/*${note.trimEnd().replace(/^(?=\S)/, ' ')} */` : `/*${note}*/` });
        start = stop;
      } else text = text.slice(0, i) + ' '.repeat(stop - i) + text.slice(stop);
      i = stop - 1;
    } else if (c === ';') {
      out.push({ kind: 'decl', text: text.slice(start, i).trim(), at: start });
      start = i + 1;
    } else if (c === '{') {
      let depth = 0;
      let j = i;
      for (; j < to; j++) {
        if (text[j] === '"' || text[j] === "'") {
          const q = text[j];
          for (j++; j < to && text[j] !== q; j++) if (text[j] === '\\') j++;
        } else if (text[j] === '/' && text[j + 1] === '/' && text[j - 1] !== ':') j = Math.max(j, (text.indexOf('\n', j) + 1 || to) - 1);
        else if (text[j] === '/' && text[j + 1] === '*') j = (text.indexOf('*/', j + 2) + 2 || to) - 1;
        else if (text[j] === '{') depth++;
        else if (text[j] === '}' && !--depth) break;
      }
      out.push({ kind: 'block', head: text.slice(start, i).trim(), at: start, from: i + 1, to: j });
      start = j + 1;
      i = j;
    }
  }
  if (text.slice(start, to).trim()) out.push({ kind: 'decl', text: text.slice(start, to).trim(), at: start });
  return out;
}

const VAR = /(?:[\w-]+\.)?\$([\w-]+)/g;

/** `$x` where CSS takes `var()`. */
function valueOf(raw: string, at: number, ctx: Ctx): string {
  const fn = FUNCS.exec(raw);
  if (fn) ctx.say(at, `${fn[1]}() is Sass’s own: write its result`);
  if (/\b(?:rgba?|hsla?)\(\s*(?:[\w-]+\.)?\$[\w-]+\s*,/.test(raw)) ctx.say(at, 'a colour variable inside rgba(): write the colour');
  // `$a * 2`, `10px + $b`; not `-$a` in a list, which is told too.
  const sums = raw.replace(/"[^"]*"|'[^']*'|calc\((?:[^()]|\([^()]*\))*\)/g, '');
  if (/[\w)]\s*[*+%]\s*[\w$(]|\$[\w-]+\s+[-/]\s|\s[-/]\s+(?:[\w-]+\.)?\$|(?:^|[\s(])-(?:[\w-]+\.)?\$/.test(sums)) ctx.say(at, 'a sum with a variable: write its result');
  return raw.replace(/\s*!(?:default|global)\b/g, '').replace(/#\{\s*([^}]*?)\s*\}/g, '$1').replace(VAR, (_m, n: string) => `var(${ctx.find(n)?.css ?? `--${n}`})`);
}

/** `$x` where CSS has no `var()` (a selector, a media query): its value. */
function literal(raw: string, at: number, ctx: Ctx): string {
  const value = (name: string, depth = 0): string => {
    const v = ctx.find(name)?.value;
    if (v === undefined || depth > 8) {
      ctx.say(at, `nothing sets $${name}`);
      return `$${name}`;
    }
    return v.replace(VAR, (_m, n: string) => value(n, depth + 1));
  };
  return raw.replace(/#\{\s*([^}]*?)\s*\}/g, '$1').replace(VAR, (_m, n: string) => value(n)).replace(/\s+/g, ' ');
}

const commas = (s: string) => s.split(/,(?![^([]*[)\]])/).map((x) => x.trim()).filter(Boolean);
const within = (parents: string[], head: string) =>
  commas(head).flatMap((s) => (parents.length ? parents.map((p) => (s.includes('&') ? s.replace(/&/g, p) : `${p} ${s}`)) : [s]));

function convertFile(ctx: Ctx): string {
  const imports: string[] = [];
  const out: string[] = [];
  let root: string[] | null = null;
  const closeRoot = () => {
    if (!root) return;
    // Notes and gaps after the last variable belong to what comes next.
    const last = root.findLastIndex((l) => l.startsWith('  --'));
    out.push(':root {', ...root.slice(0, last + 1), '}', ...root.slice(last + 1).map((l) => l.trim()));
    root = null;
  };
  const pieces = (text: string, at: number, name: string) => {
    const targets = [...text.matchAll(/["']([^"']+)["']/g)].map((m) => m[1]);
    for (const target of targets) {
      if (/^sass:/.test(target)) ctx.say(at, `@use "${target}" is Sass’s own`);
      else if (/^(https?:)?\/\//.test(target)) imports.push(`@import url("${target}");`);
      else {
        const found = sassImport(ctx.path, target, ctx.has);
        if (!found) ctx.say(at, `@${name} "${target}": no such file`);
        else imports.push(`@import "${relative(ctx.path, ctx.newPath(found))}";`);
      }
    }
    if (/\bwith\s*\(/.test(text)) ctx.say(at, '@use … with (…) has no CSS of its own');
  };

  /** Rules in `parents`, `pad` deep; `medias` around them so far. */
  const block = (from: number, to: number, parents: string[], pad: string): string[] => {
    const lines: string[] = [];
    let decls: string[] = [];
    let first = true;
    const flush = () => {
      if (!decls.length) return;
      const body = ctx.text.slice(from, to);
      const head = `${pad}${parents.join(', ')} {`;
      // As it was: on one line, or on more.
      if (!body.includes('\n') && first) lines.push(`${head} ${decls.join(' ')} }`);
      else lines.push(head, ...decls.map((d) => `${pad}  ${d}`), `${pad}}`);
      decls = [];
      first = false;
    };
    for (const p of partsOf(ctx.text, from, to)) {
      if (p.kind === 'gap') {
        if (!parents.length) lines.push('');
      } else if (p.kind === 'note') parents.length ? decls.push(p.text) : lines.push(pad + p.text);
      else if (p.kind === 'decl') {
        if (NO_CSS.test(p.text)) ctx.say(p.at, `${/^@[\w-]+/.exec(p.text)![0]} has no CSS of its own`);
        else if (p.text.startsWith('$')) ctx.say(p.at, `${/^\$[\w-]+/.exec(p.text)![0]} is set inside a rule: set it at the top of the file`);
        else {
          const colon = p.text.indexOf(':');
          decls.push(colon < 0 ? `${p.text};` : `${literal(p.text.slice(0, colon).trim(), p.at, ctx)}: ${valueOf(p.text.slice(colon + 1).trim(), p.at, ctx)};`);
        }
      } else if (NO_CSS.test(p.head) || p.head.includes('%') && /(^|[\s,])%[\w-]/.test(p.head)) ctx.say(p.at, `${p.head.split(/[\s(]/)[0]} has no CSS of its own`);
      else if (/^@(media|supports|container|layer)\b/.test(p.head)) {
        flush();
        const inner = block(p.from, p.to, parents, `${pad}  `);
        lines.push(`${pad}${literal(p.head, p.at, ctx)} {`, ...trimmed(inner), `${pad}}`);
      } else if (p.head.startsWith('@')) {
        flush();
        lines.push(`${pad}${literal(p.head, p.at, ctx)} {${valueOf(ctx.text.slice(p.from, p.to), p.at, ctx)}}`);
      } else if (/:$/.test(p.head)) ctx.say(p.at, `${p.head} { … }: write each property by itself`);
      else {
        flush();
        lines.push(...block(p.from, p.to, within(parents, literal(p.head, p.at, ctx)), pad));
      }
    }
    flush();
    return lines;
  };

  for (const p of partsOf(ctx.text, 0, ctx.text.length)) {
    if (p.kind === 'decl' && p.text.startsWith('$')) {
      const m = /^\$([\w-]+)\s*:\s*([\s\S]+)$/.exec(p.text);
      // Notes right above it are about it.
      if (!root) {
        let n = out.length;
        while (n > 0 && /^\/\*(?! -{5})/.test(out[n - 1])) n--;
        root = out.splice(n).map((l) => `  ${l}`);
      }
      if (/^\(/.test(m?.[2] ?? '')) ctx.say(p.at, `$${m![1]} is a list or map`);
      if (m) root.push(`  ${ctx.find(m[1])?.css ?? `--${m[1]}`}: ${valueOf(m[2], p.at, ctx)};`);
    } else if (p.kind === 'gap') (root ?? out).push('');
    else if (p.kind === 'note' && root && !/^\/\* -{5}/.test(p.text)) root.push(`  ${p.text}`);
    else if (p.kind === 'note') (closeRoot(), out.push(p.text));
    else if (p.kind === 'decl' && /^@(use|forward|import)\b/.test(p.text)) pieces(p.text, p.at, /^@(\w+)/.exec(p.text)![1]);
    else {
      closeRoot();
      if (p.kind === 'decl') {
        if (NO_CSS.test(p.text)) ctx.say(p.at, `${/^@[\w-]+/.exec(p.text)![0]} has no CSS of its own`);
        else out.push(`${p.text};`);
      } else out.push(...block(p.at, p.to + 1, [], ''));
    }
  }
  closeRoot();
  // `@import` goes before everything but notes.
  const top = out.findIndex((l) => l !== '' && !l.startsWith('/*'));
  const gap = out.findIndex((l, i) => l === '' && i < (top < 0 ? out.length : top));
  const at = gap >= 0 ? gap : Math.max(0, top);
  if (imports.length) out.splice(at, 0, ...imports, ...(out[at] === '' ? [] : ['']));
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

const trimmed = (lines: string[]) => {
  while (lines[0] === '') lines.shift();
  while (lines[lines.length - 1] === '') lines.pop();
  return lines;
};

/** `to` as a link in `from`. */
function relative(from: string, to: string): string {
  const a = from.split('/').slice(0, -1);
  const b = to.split('/');
  let n = 0;
  while (n < a.length && n < b.length - 1 && a[n] === b[n]) n++;
  return [...a.slice(n).map(() => '..'), ...b.slice(n)].join('/');
}

/** Every Sass file of `files` as CSS. */
export function sassToCss(files: Record<string, string>): Converted {
  const sass = Object.keys(files).filter(isSassPath).sort();
  const has = (p: string) => files[p] !== undefined;
  const problems: string[] = [];
  const moved: Record<string, string> = {};
  for (const path of sass) {
    const css = path.replace(/\.s[ac]ss$/i, '.css').replace(/(^|\/)_(?=[^/]+$)/, '$1');
    if (has(css) || Object.values(moved).includes(css)) problems.push(`${path}: there is a ${css} already`);
    if (/\.sass$/i.test(path)) problems.push(`${path}: indented Sass has to be written as CSS by hand`);
    moved[path] = css;
  }
  /** What each file sets itself. */
  const sets = new Map(sass.map((path) => [path, new Map(Array.from(files[path].replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/^[ \t]*\$([\w-]+)\s*:\s*([^;]+);/gm), (m) => [m[1], m[2].replace(/\s*!(?:default|global)\b/g, '').trim()]))]));
  const uses = (path: string) => Array.from((files[path] || '').matchAll(/^[ \t]*@(?:use|forward|import)\s+([^;]+);/gm)).flatMap((m) => [...m[1].matchAll(/["']([^"']+)["']/g)].flatMap((t) => sassImport(path, t[1], has) ?? []));
  // Sass kept a file's variables to itself; in CSS the last `:root` wins. Two that differ get their file's name.
  const differs = (name: string) => new Set([...sets.values()].flatMap((m) => m.get(name) ?? [])).size > 1;
  const cssName = (path: string, name: string) => {
    const stem = path.replace(/^.*\/_?|\.\w+$/g, '');
    return `--${differs(name) && !/tokens/i.test(stem) ? `${stem}-` : ''}${name}`;
  };
  const find = (from: string) => (name: string) => {
    const queue = new Set([from]);
    // A Set visits what is added while it is walked.
    for (const path of queue) {
      if (sets.get(path)?.has(name)) return { css: cssName(path, name), value: sets.get(path)!.get(name)! };
      uses(path).forEach((p) => queue.add(p));
    }
    const other = sass.find((p) => sets.get(p)!.has(name));
    return other === undefined ? undefined : { css: cssName(other, name), value: sets.get(other)!.get(name)! };
  };
  const out: Record<string, string> = {};
  for (const path of sass.filter((p) => !/\.sass$/i.test(p))) {
    const text = files[path].replace(/\r\n/g, '\n');
    const say = (at: number, message: string) => void problems.push(`${path}:${text.slice(0, at).split('\n').length}: ${message}`);
    out[moved[path]] = convertFile({ path, text, find: find(path), say, has, newPath: (p) => moved[p] ?? p });
  }
  return { files: out, moved, problems: [...new Set(problems)] };
}
