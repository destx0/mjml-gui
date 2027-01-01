/**
 * Answers the page's calls to its repositories where Git runs (`git.worker.ts`).
 * Apart from the worker itself, so that tests can talk to it directly.
 */
import type { WorkerAnswer } from '../core/workerClient';
import { answer } from '../core/workerServer';
import type { DirHandle } from './fsa';
import { openRepo, type LocalRepo } from './gitRepo';
import type { RepoContext } from './gitTypes';

export type GitRequest =
  | { type: 'open'; repo: number; root: DirHandle; dir: string; context: RepoContext }
  | { type: 'call'; repo: number; method: string; args: unknown[]; context: RepoContext }
  /** Runs a way back (`keepFiles`, `discard`). */
  | { type: 'back'; back: number }
  | { type: 'forget'; repo?: number; back?: number };

/** What a call gives. A function stays here, and is called by its number (`back`). */
export type GitResult = { value: unknown } | { back: number };

export function createGitServer(send: (msg: WorkerAnswer) => void) {
  const repos = new Map<number, { repo: LocalRepo; context: RepoContext }>();
  const backs = new Map<number, () => Promise<void>>();
  let nextBack = 0;

  return (msg: GitRequest & { id?: number }): void => {
    if (msg.type === 'open') {
      const held = { context: msg.context } as { repo: LocalRepo; context: RepoContext };
      held.repo = openRepo(msg.root, msg.dir, () => held.context);
      repos.set(msg.repo, held);
    } else if (msg.type === 'call') {
      void answer(send, msg.id!, async (): Promise<GitResult> => {
        const held = repos.get(msg.repo);
        if (!held) throw new Error('This repository isn’t open.');
        held.context = msg.context;
        const value = await (held.repo as any)[msg.method](...msg.args);
        if (typeof value !== 'function') return { value };
        backs.set(++nextBack, value);
        return { back: nextBack };
      });
    } else if (msg.type === 'back') {
      void answer(send, msg.id!, async () => {
        const back = backs.get(msg.back);
        if (!back) throw new Error('What was there before is no longer known.');
        await back();
      });
    } else {
      if (msg.repo !== undefined) repos.delete(msg.repo);
      if (msg.back !== undefined) backs.delete(msg.back);
    }
  };
}
