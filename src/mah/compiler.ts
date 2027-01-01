/**
 * Compiling emails for the page: in a worker, so that a long email doesn't
 * hold up typing. Where there is no worker (tests), it runs on this thread.
 */
import { canUseWorker, createWorkerClient, WorkerGone } from '../core/workerClient';
import type { CompileResult } from './compile';
import { type CompileFile, compileHere, type Files } from './compileHere';
import type { CompileRequest } from './compileServer';

const client = createWorkerClient(() => new Worker(new URL('./compile.worker.ts', import.meta.url), { type: 'module' }));

/** `src` compiled as `path`, with the project's `files`. */
export async function compileEmail(src: string, files: Files, opts: CompileFile): Promise<CompileResult> {
  if (canUseWorker() && !client.failed) {
    try {
      return (await client.connect().ask({ src, files, opts } satisfies CompileRequest)) as CompileResult;
    } catch (err) {
      if (!(err instanceof WorkerGone)) throw err;
    }
  }
  return compileHere(src, files, opts);
}

/** A file of `files` compiled. */
export const compileFile = (path: string, files: Files): Promise<CompileResult> => compileEmail(files[path] ?? '', files, { path });
