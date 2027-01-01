/** Answers the page's asks to compile (`compiler.ts`), in `compile.worker.ts`. */
import type { WorkerAnswer } from '../core/workerClient';
import { answer } from '../core/workerServer';
import type { CompileResult } from './compile';
import { type CompileFile, compileHere, type Files, hostFor, originsHere, stylesHere } from './compileHere';
import { type CacheEntry, type CssOrigins, styleOf, watchStyles } from './styles';
import { keepStyles, readKeptStyles } from './styleStore';

export type CompileRequest = { files: Files } & (
  | { type: 'email'; src: string; opts: CompileFile }
  | { type: 'styles'; paths: string[] }
  | { type: 'origins'; path: string }
);

/** `styles`: stylesheets the page may not have yet. */
export interface CompileAnswers {
  email: { result: CompileResult; styles: CacheEntry[] };
  styles: { styles: CacheEntry[] };
  origins: CssOrigins | null;
}

export function createCompileServer(send: (msg: WorkerAnswer) => void) {
  const fresh: CacheEntry[] = [];
  watchStyles((entry) => {
    fresh.push(entry);
    keepStyles();
  });
  const taken = () => fresh.splice(0);

  return (msg: CompileRequest & { id: number }): void =>
    void answer(send, msg.id, async (): Promise<CompileAnswers[keyof CompileAnswers]> => {
      await readKeptStyles();
      const { files } = msg;
      if (msg.type === 'origins') return originsHere(msg.path, files);
      if (msg.type === 'email') {
        const result = await compileHere(msg.src, files, msg.opts);
        return { result, styles: taken() };
      }
      await stylesHere(msg.paths, files);
      const asked = msg.paths.flatMap((p) => styleOf(p, hostFor(files)) ?? []);
      return { styles: [...taken(), ...asked] };
    });
}
