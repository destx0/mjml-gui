/**
 * Stylesheets: `.css` as is, `.scss`/`.sass` through Dart Sass. Every
 * `@use`/`@import`/`@forward` resolves through the project host, so the same
 * code works on disk (tests) and in the editor's in-memory project.
 *
 * Compiled Sass is cached by the contents of every file the compile read
 * (and every import candidate it found missing), in memory and, in the
 * browser, in localStorage: an unchanged project compiles without loading
 * Dart Sass at all (`stylesheetCached`).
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

/** Bump when the compile options or the output format change. */
const CACHE_VERSION = 1;
const STORE_KEY = 'mahmail-sass-cache';
const MAX_ENTRIES = 40;
const MAX_STORE_CHARS = 1_500_000;

interface CacheEntry {
  path: string;
  /** Every file read, with its hash ('-': looked for, missing). */
  deps: [string, string][];
  css: string;
  warnings: string[];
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

let entries: CacheEntry[] | null = null;
const storage = (): Storage | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};
function cacheEntries(): CacheEntry[] {
  if (entries) return entries;
  entries = [];
  try {
    const saved = JSON.parse(storage()?.getItem(STORE_KEY) || 'null');
    if (saved?.v === CACHE_VERSION && Array.isArray(saved.entries)) entries = saved.entries;
  } catch {
    // unreadable: start empty
  }
  return entries!;
}
let saveTimer: ReturnType<typeof setTimeout> | null = null;
function persist(): void {
  const store = storage();
  if (!store || saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    let list = cacheEntries().slice(-MAX_ENTRIES);
    let text = JSON.stringify({ v: CACHE_VERSION, entries: list });
    while (text.length > MAX_STORE_CHARS && list.length > 1) {
      list = list.slice(1);
      text = JSON.stringify({ v: CACHE_VERSION, entries: list });
    }
    try {
      store.setItem(STORE_KEY, text);
    } catch {
      // quota: memory cache only
    }
  }, 300);
}

const findEntry = (path: string, host: MahHost) =>
  cacheEntries().find((e) => e.path === path && e.deps.every(([p, h]) => hashOf(host.readFile(p)) === h));

/** Whether `path` compiles without Sass now: plain CSS, missing, or cached for the current files. */
export function stylesheetCached(path: string, host: MahHost): boolean {
  return syntaxOf(path) === 'css' || host.readFile(path) === undefined || !!findEntry(path, host);
}

/** Forget cached CSS (tests; a Sass upgrade). */
export function clearStylesheetCache(): void {
  entries = [];
  storage()?.removeItem(STORE_KEY);
}

/** Compile one stylesheet file to CSS. Errors become diagnostics and yield ''. */
export function compileStylesheet(path: string, host: MahHost, diagnostics: MahDiagnostic[]): string {
  const src = host.readFile(path);
  if (src === undefined) {
    diagnostics.push({ level: 'error', code: 'mah/style-missing', message: `Stylesheet not found: ${path}`, file: path });
    return '';
  }
  if (syntaxOf(path) === 'css') return src;
  const hit = findEntry(path, host);
  if (hit) {
    // Most recently used last (the store keeps the newest).
    const list = cacheEntries();
    list.splice(list.indexOf(hit), 1);
    list.push(hit);
    hit.warnings.forEach((message) => diagnostics.push({ level: 'warning', code: 'mah/sass', message, file: path }));
    return hit.css;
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
  const warnings: string[] = [];
  try {
    const out = sass.compileString(src, {
      syntax: syntaxOf(path),
      url: toUrl(path),
      style: 'expanded',
      importers: [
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
      ],
      logger: {
        warn(message: string) {
          warnings.push(message);
          diagnostics.push({ level: 'warning', code: 'mah/sass', message, file: path });
        },
        debug() {},
      },
    } as any);
    const list = cacheEntries();
    const stale = list.findIndex((e) => e.path === path && e.deps.length === deps.size && e.deps.every(([p]) => deps.has(p)));
    stale >= 0 && list.splice(stale, 1);
    list.push({ path, deps: Array.from(deps.entries()), css: out.css, warnings });
    list.length > MAX_ENTRIES * 2 && list.splice(0, list.length - MAX_ENTRIES);
    persist();
    return out.css;
  } catch (err: any) {
    diagnostics.push({ level: 'error', code: 'mah/sass', message: String(err?.message || err), file: path });
    return '';
  }
}
