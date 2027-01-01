/**
 * Off-main-thread runner for `runTools()`: in Web Workers in the browser, on
 * the main thread where there are none (tests / older environments).
 *
 * The workers are shared: each has the tools loaded (a few MB once compiled),
 * and every open Studio has several runners. There are at most `LANES`, so the
 * email and its Inspector copy still run side by side. A runner has one run at a
 * time: a new one supersedes the one before it. A worker is given one run at
 * a time, so what is superseded while it waits costs nothing. One that has begun
 * is left to finish, unless it has gone on for a while (a multi-second pass):
 * then its worker is killed. Starting one means loading and compiling the tools
 * again, which costs more on a slow computer than letting a short run finish.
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
const LANES = 2;

/** The tools on this thread, where there is no worker: loaded on the first run, called directly after it. */
let tools: typeof import('./tools') | null = null;
const loadTools = lazy(() => import('./tools').then((mod) => (tools = mod)));
type RunArgs = [html: string, state: ToolState, chars: CharOptions, onProgress?: (p: ToolProgress) => void];
const runHere = (...args: RunArgs): Promise<ToolRun | null> => (tools ? Promise.resolve(tools.runTools(...args)) : loadTools().then((mod) => mod.runTools(...args)));

const canUseWorker = () =>
  typeof Worker === 'function' &&
  typeof navigator !== 'undefined' &&
  !/happy-dom|jsdom/i.test(navigator.userAgent || '');

/* ---------------- the shared workers ---------------- */

interface Job {
  id: number;
  args: RunArgs;
  /** Nobody looks at it while it runs: what is being edited goes first. */
  background: boolean;
  /** Nobody waits for it any more. */
  over: boolean;
  settle: (run: ToolRun | null) => void;
}

interface Lane {
  worker: Worker;
  job: Job | null;
  since: number;
}

let workerFailed = !canUseWorker();
let lanes: Lane[] = [];
let waiting: Job[] = [];
let nextId = 0;
/** Runners in use: without any, the workers go. */
let users = 0;
let killTimer: ReturnType<typeof setTimeout> | undefined;

function drop(lane: Lane) {
  lanes = lanes.filter((l) => l !== lane);
  lane.worker.terminate();
}

function finish(job: Job, run: ToolRun | null) {
  if (job.over) return;
  job.over = true;
  job.settle(run);
}

const finishHere = (job: Job) => runHere(...job.args).then((run) => finish(job, run), () => finish(job, null));

/** Workers can't start or crash here: everything runs on this thread from now on. */
function giveUp() {
  workerFailed = true;
  const jobs = [...lanes.map((l) => l.job), ...waiting].filter((j): j is Job => !!j && !j.over);
  waiting = [];
  lanes.forEach(drop);
  jobs.forEach(finishHere);
}

function openLane(): Lane | null {
  try {
    const lane: Lane = { worker: new Worker(new URL('./tools.worker.ts', import.meta.url), { type: 'module' }), job: null, since: 0 };
    lane.worker.onmessage = (ev: MessageEvent<WorkerRunResponse>) => {
      const msg = ev.data;
      const { job } = lane;
      if (!msg || !job || msg.runId !== job.id) return;
      if (msg.type === 'progress') return void (job.over || job.args[3]?.(msg.progress));
      lane.job = null;
      finish(job, msg.type === 'done' ? msg.result : null);
      next();
    };
    lane.worker.onerror = (ev) => {
      ev.preventDefault?.();
      // A worker killed meanwhile has no say.
      if (lanes.includes(lane)) giveUp();
    };
    lanes.push(lane);
    return lane;
  } catch {
    giveUp();
    return null;
  }
}

/** Gives what waits to a worker that has nothing to do. */
function next() {
  clearTimeout(killTimer);
  while (waiting.length) {
    // One of them at a time: the other worker stays free for what is being edited.
    const busyBehind = lanes.some((l) => l.job?.background && !l.job.over);
    const job = waiting.find((j) => !j.background) ?? (busyBehind ? undefined : waiting[0]);
    if (!job) return;
    const lane = lanes.find((l) => !l.job) ?? (lanes.length < LANES ? openLane() : null);
    if (workerFailed) return;
    if (!lane) return killSoon();
    waiting = waiting.filter((j) => j !== job);
    lane.job = job;
    lane.since = Date.now();
    const [html, state, chars] = job.args;
    try {
      lane.worker.postMessage({ runId: job.id, html, state, chars } satisfies WorkerRunRequest);
    } catch {
      return giveUp();
    }
  }
}

/** All are busy. One with a run nobody waits for is waited for a while only. */
function killSoon() {
  const [stale] = lanes.filter((l) => l.job?.over).sort((a, b) => a.since - b.since);
  if (!stale) return;
  killTimer = setTimeout(() => {
    if (stale.job?.over) drop(stale);
    next();
  }, Math.max(0, stale.since + KILL_AFTER_MS - Date.now()));
}

function supersede(job: Job) {
  waiting = waiting.filter((j) => j !== job);
  finish(job, null);
  const lane = lanes.find((l) => l.job === job);
  if (lane && Date.now() - lane.since > KILL_AFTER_MS) drop(lane);
  next();
}

/* ---------------- one runner ---------------- */

/** `background`: what it runs can wait for what is being edited (an export of many files). */
export function createToolsRunner({ background = false } = {}): ToolsRunner {
  let current: Job | null = null;
  let inUse = false;

  const cancel = () => {
    const job = current;
    current = null;
    if (job && !job.over) supersede(job);
  };

  const run: ToolsRunner['run'] = (html, state, chars, onProgress) => {
    cancel();
    // Copies: they may change before the run ends, and a worker can't be sent Studio's live settings.
    const args: RunArgs = [html, { ...state }, { ...chars }, onProgress];
    if (workerFailed) return runHere(...args);
    if (!inUse) users++;
    inUse = true;
    return new Promise((settle) => {
      current = { id: ++nextId, args, background, over: false, settle };
      waiting.push(current);
      next();
    });
  };

  const dispose = () => {
    cancel();
    if (inUse) users--;
    inUse = false;
    if (!users) lanes.forEach(drop);
  };

  return { run, cancel, dispose };
}
