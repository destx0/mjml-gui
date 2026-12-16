/**
 * @hyper-elements/email-client-models, loaded on first use (its own file,
 * about 1 MB). Closed, free to use and to bundle unmodified (see its
 * LICENSE); this file only calls its public API.
 *
 * - The package's entry (`node.js`, plain ES, no Node APIs): the fonts each
 *   client draws with, and the captured checks on a whole email's HTML.
 * - Its browser script (`SCRIPT`, sets `EmailClientModels`): what each client
 *   does to the email, run here in the editor's window, once.
 */
import type { ModelClient } from './clients';
// Emitted as a file of its own, byte for byte as published (its licence allows it bundled unmodified).
import modelsUrl from '@hyper-elements/email-client-models?url';

/** The models' message format this code reads. */
export const MODELS_PROTOCOL = 1;

/** Where the open stand-in fonts are served (copied from @hyper-elements/email-clients/fonts). */
export const FONT_PATH = '/email-client-fonts/';
export const fontUrl = (file: string) => (typeof location !== 'undefined' ? new URL(`${FONT_PATH}${file}`, location.href).href : `${FONT_PATH}${file}`);

export interface CapturedCheck {
  code: string;
  severity: 'info' | 'warning';
  message: string;
  clients: string[];
  fix?: string;
  line: number | null;
}

/** The package entry's API (it ships no types). */
export interface ModelsPackage {
  PROTOCOL: number;
  ready(): Promise<void>;
  check(input: { html: string }): CapturedCheck[];
  fontFiles(client: string, computer?: 'windows' | 'mac'): string[];
  facesToLoad(client: string, computer?: 'windows' | 'mac'): string[];
  standIns(client: string, computer?: 'windows' | 'mac'): string[];
  SCRIPT: string;
}

/** A diagnostic found in what a client drew. */
export interface DrawnFinding {
  code: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  path?: string;
  fix?: string;
  clients?: string[];
  selector?: string;
}

export interface Processed {
  /** The client's version of the email. */
  html: string;
  /** What it removed or changed, by kind: `{ "position": 2 }`. */
  removed: Record<string, number>;
  /** Gmail's clip: the UTF-8 byte offset it cut at, and the email's size. */
  cut: number | null;
  size?: number;
  /** Runs on the loaded frame (classic Outlook's line breaks); its report goes to `findings`. */
  frameStep: (win: Window) => Record<string, unknown>;
}

/** The browser script's API (`EmailClientModels`). */
export interface BrowserModels {
  PROTOCOL: number;
  ready(): Promise<void>;
  process(client: ModelClient, html: string, options: { mark: (html: string, limit?: number) => string; dark?: boolean; fonts?: Record<string, string>; computer?: 'windows' | 'mac' }): Processed;
  findings(client: ModelClient, options: { shown: Document; baseline: Document; report?: Record<string, unknown>; types: ReadonlyMap<string, string>; dark?: boolean }): DrawnFinding[];
  fontCss(client: ModelClient, sources: Record<string, string>): string;
  checkSystemFonts(doc: Document, options: { loaded: Iterable<string>; standIns?: Iterable<string>; webFonts?: Iterable<string> }): {
    missing: Array<{ kind: 'font' | 'substituted'; family: string }>;
    fonts: Array<{ family: string; verified: 'present' | 'widths' }>;
  };
}

export interface Models {
  pkg: ModelsPackage;
  browser: BrowserModels;
}

let loading: Promise<Models> | undefined;

/** The models, compiled (once per page; a failed load is tried again next time). */
export function loadModels(): Promise<Models> {
  loading ??= (async () => {
    const pkg = (await import(/* @vite-ignore */ modelsUrl)) as unknown as ModelsPackage;
    if (pkg.PROTOCOL !== MODELS_PROTOCOL) throw new Error(`The email client models speak protocol ${pkg.PROTOCOL}; this editor reads ${MODELS_PROTOCOL}`);
    const g = globalThis as { EmailClientModels?: BrowserModels };
    if (!g.EmailClientModels) {
      // A classic script: its top-level `var EmailClientModels` is the global.
      const script = document.createElement('script');
      script.textContent = pkg.SCRIPT;
      document.head.appendChild(script);
      script.remove();
    }
    const browser = g.EmailClientModels;
    if (!browser) throw new Error("The email client models' browser script didn't run");
    if (browser.PROTOCOL !== MODELS_PROTOCOL) throw new Error(`The email client models speak protocol ${browser.PROTOCOL}; this editor reads ${MODELS_PROTOCOL}`);
    await Promise.all([pkg.ready(), browser.ready()]);
    return { pkg, browser };
  })().catch((err) => {
    loading = undefined;
    throw err;
  });
  return loading;
}
