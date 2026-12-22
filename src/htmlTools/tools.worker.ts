/**
 * Web Worker for Studio's HTML tool pipeline: runs `runTools()` off the main
 * thread so 10k-line inputs never freeze the UI or stall loading animations,
 * posting per-step progress as each pass starts.
 */
import { runTools } from './tools';
import type { CharOptions, ToolProgress, ToolRun, ToolState } from './toolsInfo';

export interface WorkerRunRequest {
  runId: number;
  html: string;
  state: ToolState;
  chars: CharOptions;
}

export type WorkerRunResponse =
  | { type: 'progress'; runId: number; progress: ToolProgress }
  | { type: 'done'; runId: number; result: ToolRun }
  | { type: 'error'; runId: number; message: string };

const scope = self as unknown as {
  onmessage: ((ev: MessageEvent<WorkerRunRequest>) => void) | null;
  postMessage: (msg: WorkerRunResponse) => void;
};

scope.onmessage = (ev) => {
  const { runId, html, state, chars } = ev.data;
  try {
    const result = runTools(html, state, chars, (progress) => {
      scope.postMessage({ type: 'progress', runId, progress });
    });
    scope.postMessage({ type: 'done', runId, result });
  } catch (err) {
    scope.postMessage({ type: 'error', runId, message: err instanceof Error ? err.message : String(err) });
  }
};
