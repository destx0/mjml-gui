/** Compiling on this thread, with Dart Sass loaded when a stylesheet needs it: in the worker, and on the page where there is none. */
import { type CompileOptions, type CompileResult, compileMahSource } from './compile';
import type { MahHost } from './include';
import { ensureSass } from './sass';
import { compileStylesheet, compileWithOrigins, type CssOrigins, hasSass, stylesheetCached } from './styles';

export type Files = Record<string, string>;
export type CompileFile = CompileOptions & { path: string };

export const hostFor = (files: Files): MahHost => ({ readFile: (p) => files[p] });

export async function compileHere(src: string, files: Files, opts: CompileFile): Promise<CompileResult> {
  const run = () => compileMahSource(src, { ...opts, host: hostFor(files) });
  const res = run();
  if (hasSass() || !res.diagnostics.some((d) => d.code === 'mah/sass-unavailable')) return res;
  await ensureSass();
  return run();
}

/** Compiles the stylesheets that aren't in the cache. */
export async function stylesHere(paths: string[], files: Files): Promise<void> {
  const host = hostFor(files);
  const missing = paths.filter((p) => !stylesheetCached(p, host));
  if (!missing.length) return;
  await ensureSass();
  missing.forEach((p) => compileStylesheet(p, host, []));
}

/** A stylesheet with where everything in it was written; null: it doesn't compile. */
export async function originsHere(path: string, files: Files): Promise<CssOrigins | null> {
  await ensureSass();
  return compileWithOrigins(path, hostFor(files));
}
