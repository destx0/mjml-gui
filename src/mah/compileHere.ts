/** Compiling on this thread: in the worker, and on the page where there is none. */
import { type CompileOptions, type CompileResult, compileMahSource } from './compile';
import type { MahHost } from './include';

export type Files = Record<string, string>;
export type CompileFile = CompileOptions & { path: string };

export const hostFor = (files: Files): MahHost => ({ readFile: (p) => files[p] });

export const compileHere = (src: string, files: Files, opts: CompileFile): CompileResult => compileMahSource(src, { ...opts, host: hostFor(files) });
