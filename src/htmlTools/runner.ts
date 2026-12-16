/**
 * Off-main-thread runner for `runTools()`: uses a dedicated Web Worker in the
 * browser (cancelling superseded heavy runs by terminating the busy worker)
 * and falls back cleanly to main-thread execution where Workers aren't
 * available (tests / older environments).
 */
import { CharOptions, ToolProgress, ToolRun, ToolState, runTools } from './tools';
import type { WorkerRunRequest, WorkerRunResponse } from './tools.worker';

export interface ToolsRunner {
  run: (
    html: string,
    state: ToolState,
    chars: CharOptions,
    onProgress?: (p: ToolProgress) => void,
  ) => Promise<ToolRun | null>;
  cancel: () => void;
  dispose: () => void;
}

const canUseWorker = () =>
  typeof Worker === 'function' &&
  typeof navigator !== 'undefined' &&
  !/happy-dom|jsdom/i.test(navigator.userAgent || '');

export function createToolsRunner(): ToolsRunner {
  let worker: Worker | null = null;
  let workerFailed = !canUseWorker();
  let busy = false;
  let nextId = 0;
  let activeId = 0;
  let activeResolve: ((r: ToolRun | null) => void) | null = null;
  let activeProgress: ((p: ToolProgress) => void) | null = null;
  /** The run in flight, to redo on the main thread if the worker dies. */
  let activeArgs: [string, ToolState, CharOptions] | null = null;

  const dropWorker = () => {
    if (!worker) return;
    try {
      worker.terminate();
    } catch {
      // already terminated
    }
    worker = null;
    busy = false;
  };

  const settle = (value: ToolRun | null) => {
    const res = activeResolve;
    activeResolve = null;
    activeProgress = null;
    activeArgs = null;
    busy = false;
    res?.(value);
  };

  const ensureWorker = (): Worker | null => {
    if (workerFailed) return null;
    if (worker) return worker;
    try {
      const w = new Worker(new URL('./tools.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (ev: MessageEvent<WorkerRunResponse>) => {
        const msg = ev.data;
        if (!msg || msg.runId !== activeId) return;
        if (msg.type === 'progress') activeProgress?.(msg.progress);
        else if (msg.type === 'done') settle(msg.result);
        else settle(null);
      };
      w.onerror = (ev) => {
        // The worker can't start or crashed: finish this run here, and every later one.
        ev.preventDefault?.();
        workerFailed = true;
        const args = activeArgs;
        const progress = activeProgress;
        dropWorker();
        settle(args ? runTools(args[0], args[1], args[2], progress || undefined) : null);
      };
      worker = w;
      return w;
    } catch {
      workerFailed = true;
      return null;
    }
  };

  const cancel = () => {
    activeId++;
    if (busy) {
      // Terminating interrupts a multi-second pass immediately instead of queueing behind it.
      dropWorker();
    }
    settle(null);
  };

  const run = (
    html: string,
    state: ToolState,
    chars: CharOptions,
    onProgress?: (p: ToolProgress) => void,
  ): Promise<ToolRun | null> => {
    cancel();
    const runId = ++nextId;
    activeId = runId;
    const w = ensureWorker();
    if (!w) {
      return Promise.resolve(runTools(html, state, chars, onProgress));
    }
    return new Promise<ToolRun | null>((resolve) => {
      busy = true;
      activeResolve = resolve;
      activeProgress = onProgress || null;
      activeArgs = [html, state, chars];
      const req: WorkerRunRequest = { runId, html, state, chars };
      try {
        w.postMessage(req);
      } catch {
        workerFailed = true;
        dropWorker();
        busy = false;
        activeResolve = null;
        activeProgress = null;
        resolve(runTools(html, state, chars, onProgress));
      }
    });
  };

  const dispose = () => {
    cancel();
    dropWorker();
  };

  return { run, cancel, dispose };
}
