/**
 * A folder's repository, for the app. Git itself (`gitRepo.ts`: isomorphic-git,
 * merges) runs in a worker, which gets the folder's handle and reads and writes
 * it there. Folders that aren't the browser's own (tests), and browsers where
 * the worker can't start, have it on this thread: the same calls either way.
 */
import { lazy } from '../core/lazy';
import { canUseWorker, WorkerGone } from '../core/workerClient';
import type { DirHandle } from './fsa';
import { createGitClient } from './gitClient';
import type { LocalRepo } from './gitRepo';
import { DEFAULT_AUTHOR, type RepoContext } from './gitTypes';

export * from './gitTypes';
export type Repo = LocalRepo;

const loadLocal = lazy(() => import('./gitRepo'));
const client = createGitClient(() => new Worker(new URL('./git.worker.ts', import.meta.url), { type: 'module' }));

const canSend = (root: DirHandle) => canUseWorker() && typeof FileSystemDirectoryHandle === 'function' && root instanceof FileSystemDirectoryHandle;

/** `context`: read at every call, so what is changed in Settings counts from the next one. */
export function createRepo(root: DirHandle, dir: string, context: () => RepoContext = () => ({ author: DEFAULT_AUTHOR })): Repo {
  let local: Promise<LocalRepo> | null = null;
  const here = () => (local ??= loadLocal().then((m) => m.openRepo(root, dir, context)).catch((err) => ((local = null), Promise.reject(err))));
  const calls: Record<string | symbol, unknown> = { dir };
  const inWorker = canSend(root) ? client.open(root, dir) : null;

  const call = async (method: string, args: unknown[]) => {
    if (inWorker && !client.failed) {
      try {
        return await inWorker(method, args, context());
      } catch (err) {
        if (!(err instanceof WorkerGone) || err.started) throw err;
      }
    }
    return ((await here()) as any)[method](...args);
  };

  return new Proxy(calls, {
    // `then`: a repository that is awaited isn't a promise.
    get: (target, name) => (name in target || typeof name === 'symbol' || name === 'then' ? target[name] : (target[name] = (...args: unknown[]) => call(name, args))),
  }) as unknown as Repo;
}
