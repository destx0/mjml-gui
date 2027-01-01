import { configureCssLint } from './cssLint';

let monacoPromise: Promise<any> | null = null;
const waiting: ((monaco: any) => void)[] = [];

/** Runs `fn` with Monaco once some page has loaded it (never loads it itself). */
export function whenMonaco(fn: (monaco: any) => void) {
  waiting.push(fn);
  monacoPromise?.then(() => runWaiting(), () => undefined);
}
let loaded: any = null;
const runWaiting = () => loaded && waiting.splice(0).forEach((fn) => fn(loaded));

/**
 * Monaco bundled with the app (its own chunk, loaded on first use), so the
 * editor works offline and on a packaged copy. Its language workers are
 * Vite `?worker` chunks too. Unused basic languages, the TS language service,
 * and unused editor contribs are left out at build time (tools/vite-slim.mjs).
 */
async function loadBundledMonaco(): Promise<any> {
  const [monaco, editorWorker, cssWorker, htmlWorker, jsonWorker] = await Promise.all([
    import('monaco-editor'),
    import('monaco-editor/esm/vs/editor/editor.worker.js?worker'),
    import('monaco-editor/esm/vs/language/css/css.worker.js?worker'),
    import('monaco-editor/esm/vs/language/html/html.worker.js?worker'),
    import('monaco-editor/esm/vs/language/json/json.worker.js?worker'),
  ]);
  (self as any).MonacoEnvironment = {
    getWorker(_id: string, label: string) {
      if (label === 'css' || label === 'scss' || label === 'less') return new cssWorker.default();
      if (label === 'html' || label === 'handlebars' || label === 'razor') return new htmlWorker.default();
      if (label === 'json') return new jsonWorker.default();
      return new editorWorker.default();
    },
  };
  return monaco;
}

/**
 * An editor that goes away mid-edit cancels what it was still working out
 * (highlights, folding, links), and Monaco leaves some of those promises
 * without a catch: nothing failed. Any other rejection is reported as ever.
 */
export function ignoreCanceled(e: PromiseRejectionEvent) {
  const { reason } = e;
  if (reason instanceof Error && reason.name === 'Canceled' && reason.message === 'Canceled') e.preventDefault();
}

/** Lazy-load Monaco. Resolves with the `monaco` namespace. */
export function loadMonaco(): Promise<any> {
  if (!monacoPromise) {
    // A failed load is retried next time, not cached.
    monacoPromise = loadBundledMonaco().then((monaco) => {
      configureCssLint(monaco);
      loaded = monaco;
      globalThis.addEventListener?.('unhandledrejection', ignoreCanceled);
      runWaiting();
      return monaco;
    }).catch((err: unknown) => {
      monacoPromise = null;
      throw err;
    });
  }
  return monacoPromise;
}
