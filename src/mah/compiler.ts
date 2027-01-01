/**
 * Compiling emails and stylesheets for the page: in a worker, so that neither
 * a long email nor loading Dart Sass (5 MB) holds up typing. Stylesheets come
 * back into this thread's cache (`styles.ts`), where the canvas reads them at
 * once (`compileStylesheet`): `prepareStyles` first, and Sass is never needed
 * here. Where there is no worker (tests), all of it runs on this thread.
 */
import { lazy } from '../core/lazy';
import { canUseWorker, createWorkerClient, WorkerGone } from '../core/workerClient';
import type { CompileResult } from './compile';
import { type CompileFile, compileHere, type Files, hostFor, originsHere, stylesHere } from './compileHere';
import type { CompileAnswers, CompileRequest } from './compileServer';
import { addStyles, type CssOrigins, hasSass, stylesheetCached } from './styles';
import { keepStyles, readKeptStyles } from './styleStore';

const client = createWorkerClient(() => new Worker(new URL('./compile.worker.ts', import.meta.url), { type: 'module' }));

/** Asks the worker; `here` where there is none, or when it is gone. */
async function ask<K extends keyof CompileAnswers>(msg: CompileRequest & { type: K }, here: () => Promise<CompileAnswers[K]>): Promise<CompileAnswers[K]> {
  if (canUseWorker() && !client.failed) {
    try {
      return (await client.connect().ask(msg)) as CompileAnswers[K];
    } catch (err) {
      if (!(err instanceof WorkerGone)) throw err;
    }
  }
  const out = await here();
  keepStyles();
  return out;
}

/** `src` compiled as `path`, with the project's `files`. */
export async function compileEmail(src: string, files: Files, opts: CompileFile): Promise<CompileResult> {
  const { result, styles } = await ask({ type: 'email', src, files: files, opts }, async () => ({ result: await compileHere(src, files, opts), styles: [] }));
  addStyles(styles);
  return result;
}

/** A file of `files` compiled. */
export const compileFile = (path: string, files: Files): Promise<CompileResult> => compileEmail(files[path] ?? '', files, { path });

const kept = lazy(readKeptStyles);

/** After it, `compileStylesheet` has these stylesheets at once. */
export async function prepareStyles(paths: string[], files: Files): Promise<void> {
  const missing = () => paths.filter((p) => !stylesheetCached(p, hostFor(files)));
  if (!missing().length || hasSass()) return;
  await kept();
  const wanted = missing();
  if (!wanted.length) return;
  const { styles } = await ask({ type: 'styles', paths: wanted, files: files }, async () => (await stylesHere(wanted, files), { styles: [] }));
  addStyles(styles);
}

/** A Sass stylesheet with where everything in it was written; null: it doesn't compile. */
export const styleOrigins = (path: string, files: Files): Promise<CssOrigins | null> => ask({ type: 'origins', path, files: files }, () => originsHere(path, files));
