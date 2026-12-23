/**
 * Off-main-thread runner for `runTools()`: uses a dedicated Web Worker in the
 * browser and falls back cleanly to main-thread execution where Workers aren't
 * available (tests / older environments).
 *
 * A superseded run is dropped by its id. The worker itself is only killed when
 * that run has already gone on for a while (a multi-second pass): starting a
 * new one means loading and compiling the tools again, which costs more on a
 * slow computer than letting a short run finish.
 */
import { lazy } from '../core/lazy';
import type { CharOptions, ToolProgress, ToolRun, ToolState } from './toolsInfo';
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

/** A superseded run older than this gets its worker killed rather than waited for. */
const KILL_AFTER_MS = 900;

/** The tools on this thread, where there is no worker: loaded on the first run, called directly after it. */
let tools: typeof import('./tools') | null = null;
const loadTools = lazy(() => import('./tools').then((mod) => (tools = mod)));
const runHere = (...args: Parameters<typeof import('./tools').runTools>): Promise<ToolRun | null> =>
  tools ? Promise.resolve(tools.runTools(...args)) : loadTools().then((mod) => mod.runTools(...args));

const canUseWorker = () =>
  typeof Worker === 'function' &&
  typeof navigator !== 'undefined' &&
  !/happy-dom|jsdom/i.test(navigator.userAgent || '');

export function createToolsRunner(): ToolsRunner {
  let worker: Worker | null = null;
  let workerFailed = !canUseWorker();
  /** Runs posted to the worker and not answered yet (a superseded one may still be finishing). */
  let queued = 0;
  let nextId = 0;
  let activeId = 0;
  let activeResolve: ((r: ToolRun | null) => void) | null = null;
  let activeProgress: ((p: ToolProgress) => void) | null = null;
  /** The run in flight, to redo on the main thread if the worker dies. */
  let activeArgs: [string, ToolState, CharOptions] | null = null;
  /** When the worker started the run it is on. */
  let busySince = 0;

  const dropWorker = () => {
    if (!worker) return;
    try {
      worker.terminate();
    } catch {
      // already terminated
    }
    worker = null;
    queued = 0;
  };

  const settle = (value: ToolRun | null) => {
    const res = activeResolve;
    activeResolve = null;
    activeProgress = null;
    activeArgs = null;
    res?.(value);
  };

  const ensureWorker = (): Worker | null => {
    if (workerFailed) return null;
    if (worker) return worker;
    try {
      const w = new Worker(new URL('./tools.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (ev: MessageEvent<WorkerRunResponse>) => {
        const msg = ev.data;
        if (msg && msg.type !== 'progress') {
          queued = Math.max(0, queued - 1);
          busySince = Date.now();
        }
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
        if (!args) return settle(null);
        const runId = activeId;
        const done = (run: ToolRun | null) => runId === activeId && settle(run);
        runHere(args[0], args[1], args[2], progress || undefined).then(done, () => done(null));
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
    if (queued > 1 || (queued > 0 && Date.now() - busySince > KILL_AFTER_MS)) {
      // A long pass (or one already waiting behind it): terminating interrupts it now instead of queueing behind it.
      dropWorker();
    }
    // A short run finishes in the warm worker; its answer is ignored (stale id).
    settle(null);
  };

  const run = (
    html: string,
    tools: ToolState,
    options: CharOptions,
    onProgress?: (p: ToolProgress) => void,
  ): Promise<ToolRun | null> => {
    cancel();
    // Copies: they may change before the run ends, and a worker can't be sent Studio's live settings.
    const state = { ...tools };
    const chars = { ...options };
    const runId = ++nextId;
    activeId = runId;
    const w = ensureWorker();
    if (!w) {
      return runHere(html, state, chars, onProgress);
    }
    return new Promise<ToolRun | null>((resolve) => {
      if (!queued) busySince = Date.now();
      activeResolve = resolve;
      activeProgress = onProgress || null;
      activeArgs = [html, state, chars];
      const req: WorkerRunRequest = { runId, html, state, chars };
      try {
        w.postMessage(req);
        queued++;
      } catch {
        workerFailed = true;
        dropWorker();
        activeResolve = null;
        activeProgress = null;
        runHere(html, state, chars, onProgress).then(resolve, () => resolve(null));
      }
    });
  };

  const dispose = () => {
    cancel();
    dropWorker();
  };

  return { run, cancel, dispose };
}
