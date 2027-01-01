/**
 * Answers the page's calls to its repositories where Git runs (`git.worker.ts`).
 * Apart from the worker itself, so that tests can talk to it directly.
 */
import type { DirHandle } from './fsa';
import { openRepo, type LocalRepo } from './gitRepo';
import type { RepoContext } from './gitTypes';

export type GitRequest =
  | { type: 'open'; repo: number; root: DirHandle; dir: string; context: RepoContext }
  | { type: 'call'; id: number; repo: number; method: string; args: unknown[]; context: RepoContext }
  /** Runs a way back (`keepFiles`, `discard`). */
  | { type: 'back'; id: number; back: number }
  | { type: 'forget'; repo?: number; back?: number };

/** An error as plain data: a copied one loses its `code`, and what it is called. */
export interface GitError {
  name: string;
  message: string;
  code?: string;
  stack?: string;
}

export type GitResponse =
  | { id: number; ok: true; value: unknown }
  /** The result is a function: it stays here, and is called by this number. */
  | { id: number; ok: true; back: number }
  | { id: number; ok: false; error: GitError };

const plain = (err: any): GitError => ({
  name: String(err?.name || 'Error'),
  message: String(err?.message ?? err),
  ...(typeof err?.code === 'string' ? { code: err.code } : {}),
  ...(err?.stack ? { stack: String(err.stack) } : {}),
});

export function createGitServer(send: (msg: GitResponse) => void) {
  const repos = new Map<number, { repo: LocalRepo; context: RepoContext }>();
  const backs = new Map<number, () => Promise<void>>();
  let nextBack = 0;

  const answer = async (id: number, run: () => Promise<unknown>) => {
    try {
      const value = await run();
      if (typeof value === 'function') {
        backs.set(++nextBack, value as () => Promise<void>);
        send({ id, ok: true, back: nextBack });
      } else send({ id, ok: true, value });
    } catch (err) {
      send({ id, ok: false, error: plain(err) });
    }
  };

  return (msg: GitRequest): void => {
    if (msg.type === 'open') {
      const held = { context: msg.context } as { repo: LocalRepo; context: RepoContext };
      held.repo = openRepo(msg.root, msg.dir, () => held.context);
      repos.set(msg.repo, held);
    } else if (msg.type === 'call') {
      void answer(msg.id, async () => {
        const held = repos.get(msg.repo);
        if (!held) throw new Error('This repository isn’t open.');
        held.context = msg.context;
        return (held.repo as any)[msg.method](...msg.args);
      });
    } else if (msg.type === 'back') {
      void answer(msg.id, async () => {
        const back = backs.get(msg.back);
        if (!back) throw new Error('What was there before is no longer known.');
        return back();
      });
    } else {
      if (msg.repo !== undefined) repos.delete(msg.repo);
      if (msg.back !== undefined) backs.delete(msg.back);
    }
  };
}
