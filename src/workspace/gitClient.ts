/**
 * The page's side of the worker Git runs in: calls by number, answers as
 * promises. The worker starts with the first call and is shared by every
 * repository. One that can't start here (`failed`) leaves Git to the page; one
 * that crashes later takes its running calls with it, and the next call starts
 * another. Calls aren't repeated: one may have written half of its files.
 */
import type { DirHandle } from './fsa';
import type { GitRequest, GitResponse } from './gitServer';
import type { RepoContext } from './gitTypes';

/** What the client needs of a `Worker`. */
export type GitPort = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror'>;

/** The worker never started: nothing was done, the call can run on the page. */
export class NoWorker extends Error {}

type Waiting = { resolve: (value: unknown) => void; reject: (err: unknown) => void };
type Ask = (GitRequest & { type: 'call' | 'back' }) extends infer R ? (R extends unknown ? Omit<R, 'id'> : never) : never;
type Link = { port: GitPort; ready: boolean; waiting: Map<number, Waiting>; repos: Set<number> };

export function createGitClient(start: () => GitPort) {
  let link: Link | null = null;
  let failed = false;
  let nextId = 0;
  const gone = typeof FinalizationRegistry === 'function' ? new FinalizationRegistry<() => void>((forget) => forget()) : null;

  const end = (l: Link, err: unknown) => {
    if (link === l) link = null;
    l.port.terminate();
    l.waiting.forEach((w) => w.reject(err));
    l.waiting.clear();
  };

  const connect = (): Link => {
    if (link) return link;
    let port: GitPort;
    try {
      port = start();
    } catch {
      failed = true;
      throw new NoWorker();
    }
    const l: Link = { port, ready: false, waiting: new Map(), repos: new Set() };
    port.onmessage = ({ data }: MessageEvent<GitResponse | 'ready'>) => {
      l.ready = true;
      if (data === 'ready') return;
      const w = l.waiting.get(data.id);
      l.waiting.delete(data.id);
      if (!w) return;
      if (!data.ok) return w.reject(Object.assign(new Error(data.error.message), data.error));
      if (!('back' in data)) return w.resolve(data.value);
      const { back } = data;
      const run = () => ask(l, { type: 'back', back });
      // Not held by what forgets it: that would keep it for good.
      gone?.register(run, () => link === l && l.port.postMessage({ type: 'forget', back } satisfies GitRequest));
      w.resolve(run);
    };
    port.onerror = (ev) => {
      ev.preventDefault?.();
      if (!l.ready) failed = true;
      end(l, l.ready ? new Error('Git stopped working. Try again.') : new NoWorker());
    };
    return (link = l);
  };

  const ask = (l: Link, msg: Ask) =>
    new Promise<unknown>((resolve, reject) => {
      if (link !== l) return reject(new Error('Git was started again since: what was there before is no longer known.'));
      const id = ++nextId;
      l.waiting.set(id, { resolve, reject });
      try {
        l.port.postMessage({ ...msg, id } as GitRequest);
      } catch (err) {
        l.waiting.delete(id);
        reject(err);
      }
    });

  return {
    get failed() {
      return failed;
    },
    /** A repository in the worker. `owner`: whoever uses it; when it is gone, the worker forgets the repository. */
    open(owner: object, root: DirHandle, dir: string) {
      const repo = ++nextId;
      gone?.register(owner, () => link?.repos.delete(repo) && link.port.postMessage({ type: 'forget', repo } satisfies GitRequest));
      return async (method: string, args: unknown[], context: RepoContext) => {
        const l = connect();
        if (!l.repos.has(repo)) {
          l.port.postMessage({ type: 'open', repo, root, dir, context } satisfies GitRequest);
          l.repos.add(repo);
        }
        return ask(l, { type: 'call', repo, method, args, context });
      };
    },
  };
}
