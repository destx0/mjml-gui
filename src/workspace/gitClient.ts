/**
 * Repositories in the worker Git runs in, for the page. Calls aren't repeated
 * when the worker crashes: one may have written half of its files.
 */
import { createWorkerClient, type WorkerLink, type WorkerPort } from '../core/workerClient';
import type { DirHandle } from './fsa';
import type { GitRequest, GitResult } from './gitServer';
import type { RepoContext } from './gitTypes';

export function createGitClient(start: () => WorkerPort) {
  const client = createWorkerClient(start);
  const gone = typeof FinalizationRegistry === 'function' ? new FinalizationRegistry<() => void>((forget) => forget()) : null;
  let nextRepo = 0;

  const wayBack = (link: WorkerLink, back: number) => {
    const run = async () => void (await link.ask({ type: 'back', back } satisfies GitRequest));
    gone?.register(run, () => link.tell({ type: 'forget', back } satisfies GitRequest));
    return run;
  };

  return {
    get failed() {
      return client.failed;
    },
    /** Calls to one repository. Once nobody has this any more, the worker forgets the repository. */
    open(root: DirHandle, dir: string) {
      const repo = ++nextRepo;
      const held: { link?: WorkerLink } = {};
      const call = async (method: string, args: unknown[], context: RepoContext) => {
        const link = client.connect();
        if (held.link !== link) {
          link.tell({ type: 'open', repo, root, dir, context } satisfies GitRequest);
          held.link = link;
        }
        const result = (await link.ask({ type: 'call', repo, method, args, context } satisfies GitRequest)) as GitResult;
        return 'back' in result ? wayBack(link, result.back) : result.value;
      };
      gone?.register(call, () => held.link?.tell({ type: 'forget', repo } satisfies GitRequest));
      return call;
    },
  };
}
