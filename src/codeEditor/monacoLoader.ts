import loader from '@monaco-editor/loader';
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
 * Vite `?worker` chunks too.
 */
async function loadBundledMonaco(): Promise<any> {
  const [monaco, editorWorker, cssWorker, htmlWorker, jsonWorker, tsWorker] = await Promise.all([
    import('monaco-editor'),
    import('monaco-editor/esm/vs/editor/editor.worker.js?worker'),
    import('monaco-editor/esm/vs/language/css/css.worker.js?worker'),
    import('monaco-editor/esm/vs/language/html/html.worker.js?worker'),
    import('monaco-editor/esm/vs/language/json/json.worker.js?worker'),
    import('monaco-editor/esm/vs/language/typescript/ts.worker.js?worker'),
  ]);
  (self as any).MonacoEnvironment = {
    getWorker(_id: string, label: string) {
      if (label === 'css' || label === 'scss' || label === 'less') return new cssWorker.default();
      if (label === 'html' || label === 'handlebars' || label === 'razor') return new htmlWorker.default();
      if (label === 'json') return new jsonWorker.default();
      if (label === 'typescript' || label === 'javascript') return new tsWorker.default();
      return new editorWorker.default();
    },
  };
  loader.config({ monaco });
  return loader.init();
}

/**
 * Lazy-load Monaco. Resolves with the `monaco` namespace. The bundled copy
 * by default; a `cdnUrl` (a `vs` base URL, e.g. a pinned CDN version or a
 * self-hosted mirror) loads that copy instead.
 */
export function loadMonaco(cdnUrl?: string): Promise<any> {
  if (!monacoPromise) {
    let load: Promise<any>;
    if (cdnUrl) {
      loader.config({ paths: { vs: cdnUrl } });
      load = loader.init() as Promise<any>;
    } else {
      load = loadBundledMonaco();
    }
    // A failed load is retried next time, not cached.
    monacoPromise = load.then((monaco) => {
      configureCssLint(monaco);
      loaded = monaco;
      runWaiting();
      return monaco;
    }).catch((err: unknown) => {
      monacoPromise = null;
      throw err;
    });
  }
  return monacoPromise;
}
