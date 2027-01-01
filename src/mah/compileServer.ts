/** Answers the page's asks to compile (`compiler.ts`), in `compile.worker.ts`. */
import type { WorkerAnswer } from '../core/workerClient';
import { answer } from '../core/workerServer';
import { type CompileFile, compileHere, type Files } from './compileHere';

export interface CompileRequest {
  src: string;
  files: Files;
  opts: CompileFile;
}

export const createCompileServer =
  (send: (msg: WorkerAnswer) => void) =>
  (msg: CompileRequest & { id: number }): void =>
    void answer(send, msg.id, async () => compileHere(msg.src, msg.files, msg.opts));
