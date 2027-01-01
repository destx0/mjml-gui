/**
 * Stylesheets: plain CSS. An email's CSS can't load another file or know a
 * custom property (Outlook, Gmail), so both are written out here: a local
 * `@import` is put where it stands, and `var(--name)` becomes the value
 * `:root` gives it. Files are read through the project host, so the same code
 * works on disk (the CLI) and in the editor's in-memory project.
 */
import type { MahDiagnostic } from './ast';
import type { CssAtRule, CssItem, Decl } from './css';
import { type MahHost, resolvePath } from './include';

/** A stylesheet of a project. Sass ones are from before v1.101 (`fromSass.ts` turns them into CSS). */
export const isStylePath = (path: string) => /\.(s[ac]ss|css)$/i.test(path);
export const isSassPath = (path: string) => /\.s[ac]ss$/i.test(path);

/** The file a link means: one that still says `.scss` means the CSS it became. */
export const styleFile = (path: string, has: (path: string) => boolean): string => {
  const css = path.replace(/\.s[ac]ss$/i, '.css');
  return !has(path) && has(css) ? css : path;
};

export interface CssImport {
  /** The whole `@import …;`. */
  start: number;
  end: number;
  /** A file of the project, as written. */
  target: string;
  /** `@import "x.css" (max-width: 600px)` */
  media: string;
}

/** The `@import`s of project files in `css`; ones from the web stay what they are. */
export function cssImports(css: string): CssImport[] {
  const text = css.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, (s) => s.replace(/[^\n]/g, ' '));
  const out: CssImport[] = [];
  for (const m of text.matchAll(/@import\s+(?:url\(\s*)?(?:"([^"\n]+)"|'([^'\n]+)'|([^\s"');]+))\s*\)?([^;{}]*)(?:;|$)/gi)) {
    const target = (m[1] ?? m[2] ?? m[3]).trim();
    if (!/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) out.push({ start: m.index, end: m.index + m[0].length, target, media: m[4].trim() });
  }
  return out;
}

/** A stretch of a stylesheet as it is written: `css` begins `at` into the file `path`. */
export interface StylePiece {
  path: string;
  at: number;
  css: string;
  /** What the `@import`s that brought it ask for. */
  media: string[];
}

/** A stylesheet and what it imports, in the order they count. */
export function stylePieces(path: string, host: MahHost, diagnostics: MahDiagnostic[] = [], from?: { file: string; line: number }, chain: string[] = [], media: string[] = []): StylePiece[] {
  const file = styleFile(path, (p) => host.readFile(p) !== undefined);
  const css = host.readFile(file);
  const say = (message: string, code: string) => void diagnostics.push({ level: 'error', code, message, file: from?.file ?? path, ...(from ? { line: from.line } : {}) });
  if (css === undefined) {
    say(`Stylesheet not found: ${path}`, 'mah/style-missing');
    return [];
  }
  if (isSassPath(file)) {
    say(`${file} is Sass: mahMail reads plain CSS. Turn the project’s styles into CSS (Ctrl+P, “Turn Sass into CSS”)`, 'mah/sass');
    return [];
  }
  if (chain.includes(file)) {
    say(`${file} imports itself`, 'mah/style-loop');
    return [];
  }
  const out: StylePiece[] = [];
  let at = 0;
  const own = (end: number) => css.slice(at, end).trim() && out.push({ path: file, at, css: css.slice(at, end), media });
  for (const i of cssImports(css)) {
    own(i.start);
    out.push(...stylePieces(resolvePath(file, i.target), host, diagnostics, { file, line: css.slice(0, i.start).split('\n').length }, [...chain, file], i.media ? [...media, i.media] : media));
    at = i.end;
  }
  own(css.length);
  return out;
}

/** One stylesheet with everything it imports. Problems become diagnostics. */
export const compileStylesheet = (path: string, host: MahHost, diagnostics: MahDiagnostic[]): string =>
  stylePieces(path, host, diagnostics)
    .map((p) => p.media.reduceRight((css, m) => `@media ${m} {\n${css}\n}`, p.css))
    .join('\n');

/* ---------------- custom properties ---------------- */

export type CssVars = ReadonlyMap<string, string>;

const ROOT = /(?:^|,)\s*(?::root|html|body|\*)\s*(?=,|$)/i;
const isVar = (d: Decl) => d.prop.startsWith('--');

/** After the bracket that closes the one before `i`. */
function closing(text: string, i: number): number {
  for (let depth = 1; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && !--depth) return i;
  }
  return -1;
}

/** `value` with every `var()` as what it stands for. One that nothing sets stays, and is told to `missing`. */
export function resolveVars(value: string, vars: CssVars, missing: (name: string) => void = () => undefined, seen: readonly string[] = []): string {
  let out = '';
  let from = 0;
  for (const m of value.matchAll(/\bvar\(\s*(--[\w-]+)\s*/gi)) {
    if (m.index < from) continue;
    const start = m.index + m[0].length;
    const end = closing(value, start);
    if (end < 0) break;
    const rest = value.slice(start, end);
    const fallback = rest.startsWith(',') ? rest.slice(1).trim() : undefined;
    const set = seen.includes(m[1]) ? undefined : vars.get(m[1]);
    out += value.slice(from, m.index);
    if (set !== undefined) out += resolveVars(set, vars, missing, [...seen, m[1]]);
    else if (fallback !== undefined) out += resolveVars(fallback, vars, missing, seen);
    else {
      missing(m[1]);
      out += value.slice(m.index, end + 1);
    }
    from = end + 1;
  }
  return out + value.slice(from);
}

/** What `:root` (or `html`, `body`, `*`) sets, whatever the device. */
export function rootVars(items: CssItem[]): Map<string, string> {
  const vars = new Map<string, string>();
  for (const it of items) if (it.type === 'rule' && !it.conditional && ROOT.test(it.selector)) it.decls.filter(isVar).forEach((d) => vars.set(d.prop, d.value));
  return vars;
}

/** `items` without custom properties: each `var()` is its value, and what only set them is gone. */
export function writeOutVars(items: CssItem[], diagnostics: MahDiagnostic[] = [], file?: string): { items: CssItem[]; vars: CssVars } {
  const vars = rootVars(items);
  const told = new Set<string>();
  const warn = (code: string, message: string) => void (!told.has(message) && told.add(message) && diagnostics.push({ level: 'warning', code, message, ...(file ? { file } : {}) }));
  const missing = (where: string) => (name: string) => warn('mah/css-var', `Nothing sets ${name} (${where}): give it a value in :root { … }`);
  const decls = (list: Decl[], where: string, media: boolean): Decl[] => {
    const own = list.filter(isVar);
    if (!own.length && !list.some((d) => d.value.includes('var('))) return list;
    let known = vars as Map<string, string>;
    if (own.length) {
      known = new Map(vars);
      own.forEach((d) => known.set(d.prop, d.value));
      if (media || !ROOT.test(where)) warn('mah/css-var-scope', `${own[0].prop} in ${where}${media ? ' in @media' : ''} only counts there: inboxes don’t know custom properties, and the values :root gives are written out`);
    }
    return list.filter((d) => !isVar(d)).map((d) => (d.value.includes('var(') ? { ...d, value: resolveVars(d.value, known, missing(where)) } : d));
  };
  const walk = (list: CssItem[], media: boolean): CssItem[] =>
    list.flatMap((it): CssItem[] => {
      if (it.type === 'rule') {
        const now = decls(it.decls, it.selector, media);
        return now === it.decls ? [it] : now.length ? [{ ...it, decls: now }] : [];
      }
      const next: CssAtRule = { ...it };
      const where = `@${it.name}`;
      if (it.prelude.includes('var(')) next.prelude = resolveVars(it.prelude, vars, missing(where));
      if (it.rules) next.rules = walk(it.rules, true);
      if (it.decls) next.decls = decls(it.decls, where, false);
      if (it.raw?.includes('var(')) next.raw = resolveVars(it.raw, vars, missing(where));
      return [next];
    });
  return { items: walk(items, false), vars };
}
