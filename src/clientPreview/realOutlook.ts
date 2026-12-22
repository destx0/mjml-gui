/**
 * Real Classic Outlook renders: the email as Word (Outlook's HTML engine) or
 * Outlook itself draws it, made by the mahMail render worker on this Windows
 * PC (tools/windows-outlook-worker). The browser talks to it directly at
 * http://127.0.0.1:24818; it answers only the app's own pages, and no server
 * or token is involved.
 *
 * The models stay the instant default; Classic Outlook can switch to a real
 * render ("Word" or "Outlook"). The worker is only asked once one is picked.
 * The render is a PNG, shown where the model's frame would be.
 *
 * The app's own server can render too: Classic Outlook under Wine on Linux
 * (`/api/outlook-render`, tools/outlook-render-api.js), same request and
 * answer, no Windows PC needed. Its backend is `wine`; the PC's is `worker`.
 */
import type { Editor } from 'grapesjs';
import { cmdGetHtml } from '../core/contracts';
import type { ClientVariant } from './clients';
import type { Findings } from './draw';
import { inlineParts, InlinePart, resolveCidRefs, toCidImages } from '../exportImages';
import { uiIcon } from '../icons';
import { loadProduction } from '../loadProduction';
import { missingCidRefs, packImages, placeholderSize } from './packImages';
import { renderTemplateOutput } from '../templating/renderExport';

/** Where the worker listens (this PC only). `mah-outlook-worker` in localStorage overrides it. */
export const DEFAULT_WORKER_URL = 'http://127.0.0.1:24818';
const WORKER_KEY = 'mah-outlook-worker';
/** The worker, one .bat file, as the app build ships it (tools/build-app.js). */
export const WORKER_DOWNLOAD = '/outlook-worker/mahmail-outlook-worker.bat';

/** Where this PC's own server found it, when that isn't the usual port (see workerHost.ts). */
let found = '';
export const setFoundWorker = (url: string) => {
  if (found !== url) statusCache = null;
  found = url;
};

/** The address set in Settings, or ''. */
export function ownWorkerUrl(): string {
  try {
    const v = (globalThis.localStorage?.getItem(WORKER_KEY) || '').trim().replace(/\/+$/, '');
    if (/^https?:\/\/[^/]+$/i.test(v)) return v;
  } catch {
    // storage unavailable
  }
  return '';
}

export function workerUrl(): string {
  return ownWorkerUrl() || found || DEFAULT_WORKER_URL;
}

/** Where the worker listens; empty (or the default) for the default. */
export function setWorkerUrl(url: string) {
  const v = url.trim().replace(/\/+$/, '');
  try {
    if (!v || v === DEFAULT_WORKER_URL) globalThis.localStorage?.removeItem(WORKER_KEY);
    else if (/^https?:\/\/[^/]+$/i.test(v)) globalThis.localStorage?.setItem(WORKER_KEY, v);
  } catch {
    // storage unavailable
  }
}

/** `model`: the Hyper Elements model (instant). `word` / `outlook`: a real render from the worker. */
export type OutlookEngine = 'model' | 'word' | 'outlook';
export type RealMode = Exclude<OutlookEngine, 'model'>;

const ENGINE_KEY = 'mah-outlook-engine';
const ENGINES: OutlookEngine[] = ['model', 'word', 'outlook'];

/** How Classic Outlook is previewed (per browser). */
export function outlookEngine(): OutlookEngine {
  try {
    const v = globalThis.localStorage?.getItem(ENGINE_KEY) as OutlookEngine | null;
    if (v && ENGINES.includes(v)) return v;
  } catch {
    // storage unavailable
  }
  return 'model';
}

export function setOutlookEngine(engine: OutlookEngine) {
  try {
    globalThis.localStorage?.setItem(ENGINE_KEY, ENGINES.includes(engine) ? engine : 'model');
  } catch {
    // in memory only: nothing to keep
  }
}

/** What starts the worker (tooltips). */
export const WORKER_HINT = 'Real renders come from the mahMail worker on this Windows PC (Office needed). Settings → Emulators starts it, or says how.';

export interface OutlookStatus {
  online: boolean;
  engines: { word: boolean; outlook: boolean };
  /** The worker's version and how many Word instances it runs (when online). */
  version?: string;
  wordSlots?: number;
  /** Word copies open now. */
  wordOpen?: number;
  /** Emails waiting. */
  waiting?: number;
  /** Why an engine last failed (worker 1.5 and later). */
  errors?: { word?: string; outlook?: string };
  /** A page of the app may stop it (worker 1.5 and later). */
  canStop?: boolean;
}

const OFF: OutlookStatus = { online: false, engines: { word: false, outlook: false } };
const STATUS_TTL = 15e3;
let statusCache: { at: number; value: Promise<OutlookStatus> } | null = null;

/** The worker's status, cached for 15 s (`refresh` asks again). */
export function fetchOutlookStatus(refresh = false, now = Date.now()): Promise<OutlookStatus> {
  if (!refresh && statusCache && now - statusCache.at < STATUS_TTL) return statusCache.value;
  /** Not on the usual port: this PC's server may know where it is. */
  const elsewhere = async (again: boolean): Promise<OutlookStatus> => {
    if (!again || !finder) return OFF;
    const before = workerUrl();
    await finder();
    return workerUrl() === before ? OFF : ask(false);
  };
  const ask = async (again: boolean): Promise<OutlookStatus> => {
    try {
      if (typeof fetch !== 'function') return OFF;
      const res = await fetch(`${workerUrl()}/status`, { headers: { Accept: 'application/json' } });
      if (!res.ok) return elsewhere(again);
      const d = await res.json();
      if (d?.app !== 'mahmail-worker') return elsewhere(again);
      return {
        online: true,
        engines: { word: Boolean(d?.engines?.word), outlook: Boolean(d?.engines?.outlook) },
        version: typeof d?.version === 'string' ? d.version : undefined,
        wordSlots: Number(d?.slots?.word) || undefined,
        wordOpen: Number(d?.slots?.wordOpen) || undefined,
        waiting: (Number(d?.queue?.word) || 0) + (Number(d?.queue?.outlook) || 0) || undefined,
        errors: d?.errors && typeof d.errors === 'object' ? d.errors : undefined,
        canStop: d?.canStop ? true : undefined,
      };
    } catch {
      return elsewhere(again);
    }
  };
  const value = ask(true);
  statusCache = { at: now, value };
  return value;
}

/** Asks this PC's server where the worker is (set by workerHost.ts). */
let finder: (() => Promise<unknown>) | null = null;
export const setWorkerFinder = (fn: () => Promise<unknown>) => (finder = fn);

export function resetOutlookStatus() {
  statusCache = null;
}

/** The worker in one line (Studio): `null` status means not asked yet. */
export function workerSummary(status: OutlookStatus | null): { state: 'unknown' | 'on' | 'off'; text: string; title: string } {
  if (!status) return { state: 'unknown', text: 'Not checked', title: `Check whether the mahMail worker is running on this PC. ${WORKER_HINT}` };
  if (!status.online)
    return {
      state: 'off',
      text: 'Not running',
      title: `No answer from ${workerUrl()}. ${WORKER_HINT} If it is running, allow this site to reach your local network (the icon in the address bar) and check again.`,
    };
  const engines = status.engines.outlook ? 'Word + Outlook' : 'Word only';
  const detail = [status.version && `Version ${status.version}`, status.wordSlots && `${status.wordSlots} Word instance${status.wordSlots === 1 ? '' : 's'}`, !status.engines.outlook && 'Outlook isn’t installed (or was turned off) on that PC'];
  return { state: 'on', text: `Running · ${engines}`, title: [`The mahMail worker answers at ${workerUrl()}.`, ...detail.filter(Boolean)].join('\n') };
}

/** The worker isn't running (or the browser may not reach it): the UI offers the model instead. */
export class OutlookOfflineError extends Error {
  readonly offline = true;
  constructor(message = 'The Outlook worker isn’t running on this PC') {
    super(message);
    this.name = 'OutlookOfflineError';
    // Compiled to ES5, Error subclasses lose their prototype: `instanceof` needs it back.
    Object.setPrototypeOf(this, OutlookOfflineError.prototype);
  }
}

/** Where a real render is made: the Windows worker on this PC, or Outlook under Wine on the app's server. */
export type RealBackend = 'worker' | 'wine';

/** The app server's render endpoint (Wine farm). */
export const WINE_API = '/api/outlook-render';

/** What sets up the server's renders (tooltips). */
export const WINE_HINT = 'Real renders made by Classic Outlook running under Wine on the mahMail server (no Windows PC needed). Office is set up once on the server with tools/wine-outlook/setup-golden.sh.';

/** The Wine farm can't render (not set up, or the server is unreachable). */
export class WineUnavailableError extends Error {
  readonly unavailable = true;
  constructor(message = 'Outlook under Wine isn’t set up on this server') {
    super(message);
    this.name = 'WineUnavailableError';
    // Compiled to ES5, Error subclasses lose their prototype: `instanceof` needs it back.
    Object.setPrototypeOf(this, WineUnavailableError.prototype);
  }
}

export interface WineStatus {
  /** The server answered. */
  reachable: boolean;
  /** Office is set up and the farm can render. */
  ready: boolean;
  /** Why it can't render (when not ready). */
  reason: string;
  engines: { word: boolean; outlook: boolean };
  activeSlots: number;
  busySlots: number;
  maxSlots: number;
  queueDepth: number;
}

const WINE_OFF: WineStatus = { reachable: false, ready: false, reason: 'The server didn’t answer', engines: { word: false, outlook: false }, activeSlots: 0, busySlots: 0, maxSlots: 0, queueDepth: 0 };
let wineCache: { at: number; value: Promise<WineStatus> } | null = null;

/** The Wine farm's status, cached for 15 s (`refresh` asks again). */
export function fetchWineStatus(refresh = false, now = Date.now()): Promise<WineStatus> {
  if (!refresh && wineCache && now - wineCache.at < STATUS_TTL) return wineCache.value;
  const value = (async (): Promise<WineStatus> => {
    try {
      if (typeof fetch !== 'function') return WINE_OFF;
      const res = await fetch(`${WINE_API}/status`, { headers: { Accept: 'application/json' } });
      if (!res.ok) return WINE_OFF;
      const d = await res.json();
      if (d?.app !== 'mahmail-wine') return WINE_OFF;
      const n = (v: unknown) => Number(v) || 0;
      return {
        reachable: true,
        ready: Boolean(d.online),
        reason: String(d.reason || ''),
        engines: { word: Boolean(d?.engines?.word), outlook: Boolean(d?.engines?.outlook) },
        activeSlots: n(d.activeSlots),
        busySlots: n(d.busySlots),
        maxSlots: n(d.maxSlots),
        queueDepth: n(d.queueDepth),
      };
    } catch {
      return WINE_OFF;
    }
  })();
  wineCache = { at: now, value };
  return value;
}

export function resetWineStatus() {
  wineCache = null;
}

/** The Wine farm in one line (Studio): `null` status means not asked yet. */
export function wineSummary(status: WineStatus | null): { state: 'unknown' | 'on' | 'off'; text: string; title: string } {
  if (!status) return { state: 'unknown', text: 'Not checked', title: `Check whether this server can render in Outlook under Wine. ${WINE_HINT}` };
  if (!status.reachable) return { state: 'off', text: 'No answer', title: `The mahMail server didn’t answer ${WINE_API}/status. ${WINE_HINT}` };
  if (!status.ready) return { state: 'off', text: 'Setup needed', title: `${status.reason || 'Not set up'}. ${WINE_HINT}` };
  const running = status.activeSlots ? `${status.activeSlots} of ${status.maxSlots} running` : 'Idle';
  const detail = [
    `Up to ${status.maxSlots} Outlook${status.maxSlots === 1 ? '' : 's'} in parallel; each starts on demand and stops after a few idle minutes.`,
    status.busySlots ? `${status.busySlots} drawing now.` : '',
    status.queueDepth ? `${status.queueDepth} waiting.` : '',
    !status.engines.outlook ? 'Outlook isn’t installed there: Word only.' : '',
  ].filter(Boolean);
  return { state: 'on', text: `Ready · ${running}`, title: `${detail.join(' ')}\n${WINE_HINT}` };
}

export interface RealRender {
  /** `blob:` URL of the PNG; the caller revokes it. */
  url: string;
  mode: RealMode;
  /** Who drew it: the Windows worker, or Outlook under Wine on the server. */
  backend: RealBackend;
  /** The server's Wine slot that drew it (0 for the worker). */
  slot: number;
  /** Time the worker took (0 when cached). */
  ms: number;
  cached: boolean;
  /** `word-editor-pdf` when Outlook's window couldn't be captured and its body was printed. */
  fallback: string;
  /** Outlook's dark mode on the worker PC: 'on', 'off', or '' (Word ignores it). */
  dark: string;
  /** Device pixels per CSS pixel of the PNG. */
  scale: number;
  /** Images the server couldn't fetch. */
  missing: number;
}

export interface RealOptions {
  mode: RealMode;
  width: number;
  dpi?: number;
  dark?: boolean;
  /** Skip the server's cache (Refresh). */
  fresh?: boolean;
  /** Default `worker` (the Windows PC). */
  backend?: RealBackend;
}

/** POST an email (HTML + its `cid:` parts) to the worker (or the server's Wine farm) for a real render. */
export async function requestRealOutlook(payload: { html: string; inline: InlinePart[] }, opts: RealOptions, signal?: AbortSignal): Promise<RealRender> {
  const backend: RealBackend = opts.backend === 'wine' ? 'wine' : 'worker';
  let res: Response;
  try {
    res = await fetch(backend === 'wine' ? WINE_API : `${workerUrl()}/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'image/png' },
      body: JSON.stringify({ ...payload, mode: opts.mode, width: opts.width, dpi: opts.dpi ?? 96, dark: Boolean(opts.dark), fresh: Boolean(opts.fresh) }),
      signal,
    });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    if (backend === 'wine') {
      resetWineStatus();
      throw new WineUnavailableError('The mahMail server didn’t answer');
    }
    // Not running, or the browser blocked the local request.
    resetOutlookStatus();
    throw new OutlookOfflineError();
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}) as Record<string, unknown>);
    if (backend === 'wine' && (data?.setup || res.status === 404)) {
      resetWineStatus();
      throw new WineUnavailableError(String(data?.error || 'Outlook under Wine isn’t set up on this server'));
    }
    throw new Error(String(data?.error || `The render failed (${res.status})`));
  }
  const blob = await res.blob();
  const h = (name: string) => res.headers.get(name) || '';
  return {
    url: URL.createObjectURL(blob),
    mode: h('X-Outlook-Mode') === 'outlook' ? 'outlook' : opts.mode,
    backend,
    slot: Number(h('X-Outlook-Slot')) || 0,
    ms: Number(h('X-Outlook-Ms')) || 0,
    cached: h('X-Outlook-Cache') === 'hit',
    fallback: h('X-Outlook-Fallback'),
    dark: h('X-Outlook-Dark'),
    scale: Number(h('X-Outlook-Scale')) || (opts.dpi ?? 96) / 96,
    missing: Number(h('X-Outlook-Missing')) || 0,
  };
}

/**
 * `cid:` references with no image yet, and the size their placeholder takes
 * (as the canvas draws it): an `<img>`'s own width and height; a missing
 * height is 3:2 (a small icon stays square); no size at all is 600×300.
 */
export function missingCids(html: string, have: Set<string>): Array<{ cid: string; width: number; height: number }> {
  return missingCidRefs(html, new Set(Array.from(have, (c) => c.toLowerCase()))).map(({ cid, width, height }) => ({ cid, ...placeholderSize(width, height) }));
}

/**
 * The email as it's sent (template rendered with the data preview, production
 * pass), with every project image as an inline `cid:` part.
 */
export async function outlookPayload(editor: Editor): Promise<{ html: string; inline: InlinePart[] }> {
  const raw = String(((await editor.Commands.run(cmdGetHtml)) ?? {}).html ?? '');
  if (!raw.trim()) throw new Error('The email does not compile yet');
  let html = raw;
  try {
    html = (await renderTemplateOutput(editor, raw)).html;
  } catch {
    // Template errors: render the code as written.
  }
  html = (await loadProduction()).productionHtml(html);
  // Always as parts (whatever the export setting): the worker can't reach the project folder.
  const cidHtml = toCidImages(html, 'clean');
  const own = cidHtml.images.length ? await inlineParts(cidHtml.images, editor, cidHtml.cids) : { parts: [], missing: [] };
  const named = resolveCidRefs(cidHtml.html, editor).found.filter(({ cid }) => !own.parts.some((p) => p.cid === cid));
  const more = await Promise.all(named.map(({ cid, path }) => inlineParts([path], editor, { [path]: cid })));
  // This app's own images (placeholders, data: and blob: URLs) and placeholders for images with no
  // file go as parts too: the worker can't reach this app.
  return packImages(cidHtml.html, [...own.parts, ...more.flatMap((r) => r.parts)]);
}

/**
 * Any email HTML (Studio's files), best as the canvas shows it (project
 * images resolved): every image this tab can read goes as a part, SVG drawn
 * to PNG, and `cid:` images with no file as the canvas's placeholders.
 */
export async function htmlPayload(html: string): Promise<{ html: string; inline: InlinePart[] }> {
  return packImages(html);
}

/** Render the editor's email in real Classic Outlook. */
export async function renderRealOutlook(editor: Editor, opts: RealOptions, signal?: AbortSignal): Promise<RealRender> {
  const payload = await outlookPayload(editor);
  if (signal?.aborted) throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
  return requestRealOutlook(payload, opts, signal);
}

export const isAbort = (err: unknown) => (err as Error)?.name === 'AbortError';

/**
 * Lays a render into `sheet` as an image at the client's width, once it has
 * loaded (so the old one stays until then). Returns the new layer.
 */
export async function showRender(sheet: HTMLElement, render: RealRender, width: number, isStale: () => boolean): Promise<{ layer: HTMLElement; img: HTMLImageElement } | null> {
  const layer = document.createElement('div');
  layer.className = 'mjcp-layer is-pending';
  layer.style.width = `${width}px`;
  const img = document.createElement('img');
  img.className = 'mjcp-img';
  img.alt = 'The email as Classic Outlook draws it';
  img.style.width = `${width}px`;
  img.src = render.url;
  layer.appendChild(img);
  sheet.appendChild(layer);
  // Decoded before it replaces the old render, so the swap doesn't flash.
  if (typeof img.decode === 'function') await img.decode().catch(() => undefined);
  if (isStale()) {
    layer.remove();
    return null;
  }
  sheet.querySelectorAll('.mjcp-layer').forEach((l) => l !== layer && l.remove());
  layer.classList.remove('is-pending');
  return { layer, img };
}

/** Findings of a real render: nothing modeled (the picture is the finding); the captured checks still apply. */
export function realFindings(variant: ClientVariant, dark: boolean): Findings {
  return { variant: variant.id, dark, width: variant.width, ready: 'ok', approximate: false, removed: [], missing: [], fonts: [], diagnostics: [], error: null };
}

/** One line about a real render (status line, Design panel). */
export function realStatusLine(r: Pick<RealRender, 'mode' | 'ms' | 'cached' | 'fallback' | 'missing'> & { backend?: RealBackend; slot?: number }): { level: 'ok' | 'warn'; text: string; title: string } {
  const engine = r.mode === 'outlook' ? 'Outlook' : 'Word';
  const wine = r.backend === 'wine';
  const parts = [`Real ${engine}${wine ? ' (Wine)' : ''}`, r.cached ? 'cached' : `${(r.ms / 1000).toFixed(1)} s`];
  if (r.missing) parts.push(`${r.missing} image${r.missing === 1 ? '' : 's'} missing`);
  const where = wine ? `under Wine on the mahMail server${r.slot ? ` (slot ${r.slot})` : ''}` : 'on this PC (mahMail worker)';
  const title = [
    r.mode === 'outlook' ? `Drawn by Classic Outlook ${where}.` : `Drawn by Word, Classic Outlook’s HTML engine, ${where}.`,
    r.fallback ? 'Outlook’s window could not be captured, so its message body was printed instead.' : '',
    r.missing ? 'Some images could not be loaded and show as broken.' : '',
  ].filter(Boolean).join(' ');
  return { level: r.fallback || r.missing ? 'warn' : 'ok', text: parts.join(' · '), title };
}

export interface EngineControl {
  el: HTMLElement;
  /** Repaint: the chosen engine, the worker's status, whether a refresh makes sense. */
  update(engine: OutlookEngine, status: OutlookStatus | null): void;
}

/**
 * Model · Word · Outlook, with the worker's online dot and Refresh (both only
 * for a real render: the model never asks the worker).
 */
export function engineControl(opts: { onPick(engine: OutlookEngine): void; onRefresh(): void }): EngineControl {
  const el = document.createElement('span');
  el.className = 'mjcp-engine';
  el.hidden = true;
  el.innerHTML = `
    <span class="mjcp-seg" role="radiogroup" aria-label="Classic Outlook render">
      <button type="button" role="radio" data-engine="model" title="Model: instant, redrawn as you edit (approximate)">Model</button>
      <button type="button" role="radio" data-engine="word" title="Real render by Word, Classic Outlook’s HTML engine, on this Windows PC (about 2 s; needs the mahMail worker)">Word</button>
      <button type="button" role="radio" data-engine="outlook" title="Real render in Classic Outlook itself on this Windows PC (slower; needs the mahMail worker)">Outlook</button>
    </span>
    <i class="mjcp-dot" role="img"></i>
    <button type="button" class="mjcp-btn" data-act="refresh" title="Render again, skipping the server’s cache">${uiIcon('reset')}</button>`;
  const dot = el.querySelector('.mjcp-dot') as HTMLElement;
  const refresh = el.querySelector('[data-act="refresh"]') as HTMLButtonElement;
  el.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    const pick = t.closest<HTMLElement>('[data-engine]')?.dataset.engine as OutlookEngine | undefined;
    if (pick) opts.onPick(pick);
    else if (t.closest('[data-act="refresh"]')) opts.onRefresh();
  });
  return {
    el,
    update(engine, status) {
      el.hidden = false;
      el.querySelectorAll<HTMLElement>('[data-engine]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.engine === engine)));
      const online = engine !== 'model' && Boolean(status?.engines[engine]);
      dot.hidden = engine === 'model';
      dot.classList.toggle('is-on', online);
      const label = online
        ? `The mahMail worker is running on this PC (${engine === 'word' ? 'Word' : 'Outlook'})`
        : status?.online
          ? 'The worker is running, but Outlook isn’t installed on this PC: use Word'
          : `The mahMail worker isn’t running on this PC. ${WORKER_HINT}`;
      dot.title = label;
      dot.setAttribute('aria-label', label);
      refresh.hidden = engine === 'model';
    },
  };
}

/** The notice shown in place of the render when the worker isn't running. */
export function offlineNotice(message: string, onModel: () => void, modelLabel = 'Use model', backend: RealBackend = 'worker', onSetup?: () => void): HTMLElement {
  const box = document.createElement('div');
  box.className = 'mjcp-notice';
  box.title = backend === 'wine' ? WINE_HINT : WORKER_HINT;
  const download =
    backend === 'wine'
      ? ''
      : onSetup
        ? `<button type="button" class="mjcp-btn mjcp-btn-text" data-setup title="Start it, or see why it doesn’t (Settings → Emulators)">Set up</button>`
        : `<a class="mjcp-btn" href="${WORKER_DOWNLOAD}" download title="The worker for Windows: one file, nothing to install. Run mahmail-outlook-worker.bat.">${uiIcon('import')}<span>Worker</span></a>`;
  box.innerHTML = `${uiIcon('alert')}<span></span>${download}<button type="button" class="mjcp-btn mjcp-btn-text">Use model</button>`;
  (box.children[1] as HTMLElement).textContent = message;
  const model = box.lastElementChild as HTMLElement;
  model.textContent = modelLabel;
  model.addEventListener('click', onModel);
  box.querySelector('[data-setup]')?.addEventListener('click', () => onSetup?.());
  return box;
}
