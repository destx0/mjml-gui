/**
 * The page's side of a worker that answers calls (`workerServer.ts` is the
 * other): questions by number, answers as promises. The worker starts with the
 * first call. One that can't start here leaves `failed` set, and the page does
 * the work itself; one that crashes later takes its running calls with it, and
 * the next call starts another.
 */

/** What is needed of a `Worker`. */
export type WorkerPort = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror'>;

/** An error as plain data: a copied one loses its `code`, and what it is called. */
export interface PlainError {
  name: string;
  message: string;
  code?: string;
  stack?: string;
}

export type WorkerAnswer = { id: number; ok: true; value: unknown } | { id: number; ok: false; error: PlainError };
/** Sent once the worker has loaded. */
export const READY = 'ready';

/** The worker is gone with what it was doing. Not `started`: it never ran, so nothing was done. */
export class WorkerGone extends Error {
  started: boolean;
  constructor(started: boolean) {
    super('This stopped working in the background. Try again.');
    this.started = started;
  }
}

/** One run of the worker. */
export interface WorkerLink {
  /** Still the one that runs. */
  readonly alive: boolean;
  /** Sends `msg` with a number (`id`); resolves with the answer to it. */
  ask(msg: object): Promise<unknown>;
  /** Sends `msg`: no answer comes. */
  tell(msg: object): void;
}

export const canUseWorker = () => typeof Worker === 'function' && typeof navigator !== 'undefined' && !/happy-dom|jsdom/i.test(navigator.userAgent || '');

export function createWorkerClient(start: () => WorkerPort) {
  let link: WorkerLink | null = null;
  let failed = false;
  let nextId = 0;

  const open = (): WorkerLink => {
    let port: WorkerPort;
    try {
      port = start();
    } catch {
      failed = true;
      throw new WorkerGone(false);
    }
    const waiting = new Map<number, { resolve(value: unknown): void; reject(err: unknown): void }>();
    let ready = false;
    let alive = true;
    const self: WorkerLink = {
      get alive() {
        return alive;
      },
      ask: (msg) =>
        new Promise((resolve, reject) => {
          if (!alive) return reject(new WorkerGone(ready));
          const id = ++nextId;
          // First: what can't be sent throws, and isn't waited for.
          port.postMessage({ ...msg, id });
          waiting.set(id, { resolve, reject });
        }),
      tell: (msg) => void (alive && port.postMessage(msg)),
    };
    port.onmessage = ({ data }: MessageEvent<WorkerAnswer | typeof READY>) => {
      ready = true;
      if (data === READY) return;
      const call = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.ok) call?.resolve(data.value);
      else call?.reject(Object.assign(new Error(data.error.message), data.error));
    };
    port.onerror = (ev) => {
      ev.preventDefault?.();
      alive = false;
      if (link === self) link = null;
      if (!ready) failed = true;
      port.terminate();
      waiting.forEach((call) => call.reject(new WorkerGone(ready)));
      waiting.clear();
    };
    return self;
  };

  return {
    /** It can't run here: the page does the work. */
    get failed() {
      return failed;
    },
    connect: (): WorkerLink => (link ??= open()),
  };
}
