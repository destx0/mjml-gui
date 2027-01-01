/** The worker's side of `workerClient.ts`. */
import { type PlainError, READY, type WorkerAnswer } from './workerClient';

const plain = (err: any): PlainError => ({
  name: String(err?.name || 'Error'),
  message: String(err?.message ?? err),
  ...(typeof err?.code === 'string' ? { code: err.code } : {}),
  ...(err?.stack ? { stack: String(err.stack) } : {}),
});

/** Sends what `run` gives as the answer to the question `id`. */
export async function answer(send: (msg: WorkerAnswer) => void, id: number, run: () => unknown): Promise<void> {
  try {
    send({ id, ok: true, value: await run() });
  } catch (err) {
    send({ id, ok: false, error: plain(err) });
  }
}

/** Hands this worker's messages to `serve`, and says that it runs. */
export function serveWorker<T>(make: (send: (msg: WorkerAnswer) => void) => (msg: T) => void): void {
  const serve = make((msg) => postMessage(msg));
  addEventListener('message', (ev: MessageEvent<T>) => serve(ev.data));
  postMessage(READY);
}
