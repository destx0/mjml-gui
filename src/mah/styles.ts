/**
 * Stylesheets: `.css` as is, `.scss`/`.sass` through Dart Sass. Every
 * `@use`/`@import`/`@forward` resolves through the project host, so the same
 * code works on disk (tests) and in the editor's in-memory project.
 *
 * Compiled Sass is cached by the contents of every file the compile read
 * (and every import candidate it found missing), what doesn't compile too. In
 * the browser a worker compiles it and keeps it in IndexedDB (`compiler.ts`):
 * an unchanged project never loads Dart Sass (`stylesheetCached`).
 */
import type * as SassApi from 'sass';
import { MahDiagnostic } from './ast';
import { MahHost, resolvePath } from './include';

const toUrl = (path: string) => new URL('mah:' + encodeURI(path));
const fromUrl = (url: URL) => decodeURI(url.pathname);
const syntaxOf = (path: string): 'scss' | 'indented' | 'css' => (/\.sass$/i.test(path) ? 'indented' : /\.css$/i.test(path) ? 'css' : 'scss');

/** Candidate files for a Sass import like `tokens` from `styles/system.scss`. */
export function importCandidates(path: string): string[] {
  if (/\.(s[ac]ss|css)$/i.test(path)) {
    const slash = path.lastIndexOf('/');
    return [path, `${path.slice(0, slash + 1)}_${path.slice(slash + 1)}`];
  }
  const slash = path.lastIndexOf('/');
  const dir = path.slice(0, slash + 1);
  const base = path.slice(slash + 1);
  return [`${path}.scss`, `${dir}_${base}.scss`, `${path}.sass`, `${dir}_${base}.sass`, `${path}.css`, `${path}/_index.scss`, `${path}/index.scss`];
}

type Sass = Pick<typeof SassApi, 'compileString'>;
let sassImpl: Sass | null = null;

/**
 * Dart Sass is large (≈5 MB): it is passed in rather than imported, so the
 * browser can load it on demand. Node callers: `registerSass(require('sass'))`.
 */
export function registerSass(impl: Sass): void {
  sassImpl = impl;
}

export const hasSass = () => !!sassImpl;

// ---------------------------------------------------------------- cache

const MAX_ENTRIES = 80;

/** One stylesheet as it was compiled. */
export interface CacheEntry {
  path: string;
  /** Every file read, with its hash ('-': looked for, missing). */
  deps: [string, string][];
  css: string;
  warnings: string[];
  /** Why it doesn't compile. */
  error?: string;
}

/** 64-bit-ish content hash (two 32-bit FNV-1a variants) and the length. */
function hashOf(text: string | undefined): string {
  if (text === undefined) return '-';
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995) ^ (b >>> 15);
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}.${text.length}`;
}

/** The one used last comes last. */
let entries: CacheEntry[] = [];
let onCompiled: ((entry: CacheEntry) => void) | null = null;

/** Called with everything compiled here from now on. */
export const watchStyles = (fn: typeof onCompiled) => void (onCompiled = fn);

/** Puts in what was compiled elsewhere, or kept. */
export function addStyles(list: CacheEntry[]): void {
  const sameDeps = (a: CacheEntry, b: CacheEntry) => a.deps.length === b.deps.length && a.deps.every(([p, h], i) => b.deps[i][0] === p && b.deps[i][1] === h);
  const fresh = list.filter((e) => !entries.some((had) => had.path === e.path && sameDeps(had, e)));
  entries = [...entries, ...fresh].slice(-MAX_ENTRIES);
}

/** What is worth keeping for the next visit: each stylesheet as it last compiled. */
export function stylesToKeep(): CacheEntry[] {
  const kept = new Map<string, CacheEntry>();
  entries.forEach((e) => {
    if (e.error !== undefined) return;
    const key = [e.path, ...e.deps.map(([p]) => p).sort()].join('\n');
    kept.delete(key);
    kept.set(key, e);
  });
  return [...kept.values()];
}

/** The entry of `path` for the files as they are. */
export const styleOf = (path: string, host: MahHost) => entries.find((e) => e.path === path && e.deps.every(([p, h]) => hashOf(host.readFile(p)) === h));

/** Whether `path` compiles without Sass now: plain CSS, missing, or cached for the current files. */
export function stylesheetCached(path: string, host: MahHost): boolean {
  return syntaxOf(path) === 'css' || host.readFile(path) === undefined || !!styleOf(path, host);
}

/** Forget cached CSS. */
export function clearStylesheetCache(): void {
  entries = [];
}

/** Every `@use`/`@import`/`@forward` from `path`, read through `read`. */
const importersFor = (path: string, read: (p: string) => string | undefined): any[] =>
  [
    {
      canonicalize(url: string, context: { containingUrl: URL | null }) {
        const base = context.containingUrl ? fromUrl(context.containingUrl) : path;
        const target = url.startsWith('mah:') ? fromUrl(new URL(url)) : resolvePath(base, url);
        const found = importCandidates(target).find((p) => read(p) !== undefined);
        return found ? toUrl(found) : null;
      },
      load(url: URL) {
        const p = fromUrl(url);
        const contents = read(p);
        return contents === undefined ? null : { contents, syntax: syntaxOf(p) };
      },
    },
  ];

/** Where each part of a compiled stylesheet was written: generated line, column → file, line, column (all from 0). */
export interface CssOrigins {
  css: string;
  /** Sorted by place in the CSS. */
  marks: { line: number; col: number; path: string; srcLine: number; srcCol: number }[];
}

const VLQ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeMap(map: { sources: string[]; mappings: string }): CssOrigins['marks'] {
  const out: CssOrigins['marks'] = [];
  const paths = map.sources.map((s) => {
    try {
      return fromUrl(new URL(s));
    } catch {
      return s;
    }
  });
  let [source, srcLine, srcCol] = [0, 0, 0];
  map.mappings.split(';').forEach((segments, line) => {
    let col = 0;
    segments.split(',').forEach((segment) => {
      if (!segment) return;
      const nums: number[] = [];
      let [value, shift] = [0, 0];
      for (const ch of segment) {
        const digit = VLQ.indexOf(ch);
        value |= (digit & 31) << shift;
        if (digit & 32) shift += 5;
        else {
          nums.push(value & 1 ? -(value >> 1) : value >> 1);
          [value, shift] = [0, 0];
        }
      }
      col += nums[0];
      if (nums.length < 4) return;
      source += nums[1];
      srcLine += nums[2];
      srcCol += nums[3];
      out.push({ line, col, path: paths[source], srcLine, srcCol });
    });
  });
  return out;
}

/** `path` compiled with where everything in it was written; null: it doesn't compile, or Sass isn't loaded. Never cached: ask when the files changed. */
export function compileWithOrigins(path: string, host: MahHost): CssOrigins | null {
  const src = host.readFile(path);
  if (src === undefined || !sassImpl) return null;
  try {
    const out = sassImpl.compileString(src, {
      syntax: syntaxOf(path),
      url: toUrl(path),
      style: 'expanded',
      sourceMap: true,
      importers: importersFor(path, (p) => host.readFile(p)),
      logger: { warn() {}, debug() {} },
    } as any);
    return { css: out.css, marks: decodeMap(out.sourceMap as any) };
  } catch {
    return null;
  }
}

/** A compiled stylesheet's CSS, with what Sass said about it. */
function said({ path, css, warnings, error }: CacheEntry, diagnostics: MahDiagnostic[]): string {
  warnings.forEach((message) => diagnostics.push({ level: 'warning', code: 'mah/sass', message, file: path }));
  if (error !== undefined) diagnostics.push({ level: 'error', code: 'mah/sass', message: error, file: path });
  return css;
}

/** Compile one stylesheet file to CSS. Errors become diagnostics and yield ''. */
export function compileStylesheet(path: string, host: MahHost, diagnostics: MahDiagnostic[]): string {
  const src = host.readFile(path);
  if (src === undefined) {
    diagnostics.push({ level: 'error', code: 'mah/style-missing', message: `Stylesheet not found: ${path}`, file: path });
    return '';
  }
  if (syntaxOf(path) === 'css') return src;
  const hit = styleOf(path, host);
  if (hit) {
    entries.splice(entries.indexOf(hit), 1);
    entries.push(hit);
    return said(hit, diagnostics);
  }
  const sass = sassImpl;
  if (!sass) {
    diagnostics.push({ level: 'error', code: 'mah/sass-unavailable', message: `Sass is not loaded; cannot compile ${path}`, file: path });
    return '';
  }
  const deps = new Map<string, string>([[path, hashOf(src)]]);
  const read = (p: string) => {
    const text = host.readFile(p);
    deps.set(p, hashOf(text));
    return text;
  };
  const made: CacheEntry = { path, deps: [], css: '', warnings: [] };
  try {
    made.css = sass.compileString(src, {
      syntax: syntaxOf(path),
      url: toUrl(path),
      style: 'expanded',
      importers: importersFor(path, read),
      logger: { warn: (message: string) => void made.warnings.push(message), debug() {} },
    } as any).css;
  } catch (err: any) {
    made.error = String(err?.message || err);
  }
  made.deps = Array.from(deps.entries());
  entries = [...entries, made].slice(-MAX_ENTRIES);
  onCompiled?.(made);
  return said(made, diagnostics);
}
