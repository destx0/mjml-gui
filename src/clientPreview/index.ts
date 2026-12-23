/**
 * Email client previews: the email as Classic Outlook, Outlook.com, Gmail,
 * Apple Mail, Yahoo and AOL draw it, from the Hyper Elements client models.
 *
 * - On the canvas (the default): picking a client in the viewport dock lays a
 *   read-only render of the compiled email over the canvas. It redraws after
 *   each edit; the dark toggle draws the client's dark mode where it was
 *   measured. Edit (or Esc) goes back to the editable canvas.
 * - Full screen (`cmdClientPreview`): one client at a time, or all of them
 *   side by side (page.ts).
 * - What the client removed or changed, and what the render found, are in
 *   the Design panel (panel.ts).
 * - Classic Outlook can also be a real render (Word or Outlook on a Windows
 *   worker, realOutlook.ts) where the server has one.
 */
import type { Editor } from 'grapesjs';
import { evDarkChange, isDarkPreview } from '../darkMode';
import { uiIcon } from '../icons';
import { CLIENT_VARIANTS, ClientVariant, DEFAULT_VARIANT, variantById } from './clients';
import { arrange, shownId } from './emulators';
import './workerHost';
import { Findings, drawEmail } from './draw';
import { CapturedCheck, loadModels } from './models';
import { openClientPreviewPage } from './page';
import {
  EngineControl, OutlookOfflineError, OutlookStatus, RealMode, RealRender, engineControl, fetchOutlookStatus, isAbort, offlineNotice, outlookEngine,
  realFindings, realStatusLine, renderRealOutlook, setOutlookEngine, showRender,
} from './realOutlook';
import { previewHtml } from './source';
import { capturedChecks, ensureClientPreviewStyles, fitScale, statusOf } from './ui';

export { CLIENT_VARIANTS, CLIENT_GROUPS, variantById } from './clients';
export { capturedChecks, fitScale } from './ui';
export type { ClientVariant } from './clients';

import { cmdClientPreview, cmdSettings, evClientFindings, evClientPreview } from '../core/contracts';
export { cmdClientPreview, evClientFindings, evClientPreview };

const LAST_KEY = 'mah-client-preview';
const REDRAW_MS = 700;
/** Real Outlook renders take a worker round trip: wait for a pause in editing. */
const REAL_REDRAW_MS = 1500;
const STATUS_POLL_MS = 15e3;

export type DrawStatus = 'loading' | 'drawing' | 'done' | 'error';

interface State {
  variant: ClientVariant;
  status: DrawStatus;
  findings: Findings | null;
  checks: CapturedCheck[];
  error: string | null;
  /** The last draw was a real Outlook render (Windows worker), not the model. */
  real: Omit<RealRender, 'url'> | null;
  stage?: Stage;
}

const states = new WeakMap<Editor, State>();

export const isClientPreview = (editor: Editor) => states.has(editor);
export const getClientPreview = (editor: Editor): ClientVariant | null => states.get(editor)?.variant ?? null;
export const getClientPreviewState = (editor: Editor): Readonly<Omit<State, 'stage'>> | null => states.get(editor) ?? null;

/** The client last previewed (the dock's quick pick). */
export function lastClientId(): string {
  try {
    const id = globalThis.localStorage?.getItem(LAST_KEY);
    if (id && variantById(id)) return shownId(CLIENT_VARIANTS, id);
  } catch {
    // storage unavailable
  }
  return shownId(CLIENT_VARIANTS, DEFAULT_VARIANT);
}

function storeLast(id: string) {
  try {
    globalThis.localStorage?.setItem(LAST_KEY, id);
  } catch {
    // storage unavailable
  }
}

/** Turn the canvas preview on with `id`, switch client, or turn it off (`null`). */
export function setClientPreview(editor: Editor, id: string | null) {
  const prev = states.get(editor);
  if (!id) {
    if (!prev) return;
    prev.stage?.destroy();
    states.delete(editor);
    editor.trigger(evClientPreview, null);
    return;
  }
  const variant = variantById(id);
  if (!variant) return;
  storeLast(id);
  if (prev) {
    if (prev.variant.id === id) return;
    prev.variant = variant;
    prev.findings = null;
    prev.checks = [];
    prev.error = null;
    prev.real = null;
    if (prev.status !== 'loading') prev.status = 'drawing';
    prev.stage?.redraw(true);
  } else {
    const state: State = { variant, status: 'loading', findings: null, checks: [], error: null, real: null };
    states.set(editor, state);
    state.stage = mountStage(editor, state);
  }
  editor.trigger(evClientPreview, variant);
}

/** Previous/next client (keyboard). */
function stepClient(editor: Editor, step: number) {
  const cur = getClientPreview(editor);
  if (!cur) return;
  const shown = arrange(CLIENT_VARIANTS);
  setClientPreview(editor, shown[(Math.max(0, shown.indexOf(cur)) + step + shown.length) % shown.length].id);
}

interface Stage {
  redraw(now?: boolean): void;
  destroy(): void;
}

/** The read-only render over the canvas. */
function mountStage(editor: Editor, state: State): Stage {
  ensureClientPreviewStyles();
  const canvasEl = editor.Canvas?.getElement?.() as HTMLElement | undefined;
  const root = document.createElement('div');
  root.className = 'mjcp-stage';
  root.setAttribute('role', 'region');
  root.innerHTML = `
    <div class="mjcp-bar">
      <span class="mjcp-name"></span>
      <span class="mjcp-meta"></span>
      <span class="mjcp-status" aria-live="polite"></span>
      <span class="mjcp-grow"></span>
      <button type="button" class="mjcp-btn" data-act="full" title="Open this client full screen">${uiIcon('fullscreen')}</button>
      <button type="button" class="mjcp-btn" data-act="grid" title="Compare every client side by side">${uiIcon('grid')}</button>
      <button type="button" class="mjcp-btn mjcp-btn-text" data-act="edit" title="Back to the editable canvas (Esc)">${uiIcon('close')}<span>Edit</span></button>
    </div>
    <div class="mjcp-scroll"><div class="mjcp-sheet"></div></div>`;
  const name = root.querySelector('.mjcp-name') as HTMLElement;
  const meta = root.querySelector('.mjcp-meta') as HTMLElement;
  const status = root.querySelector('.mjcp-status') as HTMLElement;
  const scroll = root.querySelector('.mjcp-scroll') as HTMLElement;
  const sheet = root.querySelector('.mjcp-sheet') as HTMLElement;
  (canvasEl || document.body).appendChild(root);
  editor.trigger('mjml:layout');

  // Classic Outlook: Model · Word · Outlook (real renders, when the server has a worker).
  let outlookStatus: OutlookStatus | null = null;
  const engine: EngineControl = engineControl({
    onPick: (e) => {
      if (e === outlookEngine()) return;
      setOutlookEngine(e);
      notice?.remove();
      redraw(true);
    },
    onRefresh: () => redraw(true, true),
  });
  root.querySelector('[data-act="full"]')!.before(engine.el);
  let notice: HTMLElement | null = null;
  const isOutlook = () => state.variant.id === 'outlook';
  const realMode = (): RealMode | null => {
    const e = outlookEngine();
    return isOutlook() && e !== 'model' ? e : null;
  };

  root.addEventListener('click', (ev) => {
    const act = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'edit') setClientPreview(editor, null);
    else if (act === 'full' || act === 'grid') editor.runCommand(cmdClientPreview, { layout: act === 'full' ? 'one' : 'grid', id: state.variant.id });
  });

  let gen = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** `frame`: the model's iframe or the real render's image; `url`: the image's blob URL. */
  let current: { layer: HTMLElement; frame: HTMLElement | null; url?: string } | null = null;
  let abort: AbortController | null = null;
  let destroyed = false;
  const setCurrent = (next: typeof current) => {
    if (current?.url && current.url !== next?.url) URL.revokeObjectURL(current.url);
    current = next;
  };

  const layout = () => {
    if (!current?.frame) return;
    const s = fitScale(state.variant.width, scroll.clientWidth - 32);
    current.layer.style.transform = s === 1 ? '' : `scale(${s})`;
    sheet.style.width = `${Math.round(state.variant.width * s)}px`;
    sheet.style.height = `${Math.round(current.frame.offsetHeight * s)}px`;
  };

  const paintBar = () => {
    const v = state.variant;
    const dark = isDarkPreview(editor);
    name.textContent = v.name;
    const parts = [`${v.width}px`];
    const real = state.status === 'done' ? state.real : null;
    if (dark && real) parts.push(real.dark === 'on' ? 'Dark' : real.mode === 'outlook' ? 'Light (the worker’s Office theme)' : 'Light (Word has no dark mode)');
    else if (dark) parts.push(v.dark ? 'Dark' : 'Light (dark not modeled)');
    meta.textContent = parts.join(' · ');
    engine.update(outlookEngine(), outlookStatus);
    if (!isOutlook()) engine.el.hidden = true;
    const st = real ? realStatusLine(real) : statusOf(state.status, state.findings, state.error);
    status.className = `mjcp-status is-${st.level}`;
    status.innerHTML = `<i></i><span></span>`;
    (status.lastChild as HTMLElement).textContent = st.text;
    status.title = st.title;
    root.setAttribute('aria-label', `${v.name} preview`);
  };

  const draw = async (fresh = false) => {
    timer = null;
    const my = ++gen;
    const stale = () => destroyed || my !== gen;
    abort?.abort();
    abort = null;
    state.status = state.status === 'done' || state.status === 'error' ? 'drawing' : state.status;
    paintBar();
    root.setAttribute('aria-busy', 'true');
    // The worker is only asked once a real render is picked.
    if (isOutlook() && outlookEngine() !== 'model') {
      outlookStatus = await fetchOutlookStatus();
      if (stale()) return;
    }
    const mode = realMode();
    if (mode) return drawReal(mode, fresh, stale);
    notice?.remove();
    try {
      const [models, html] = await Promise.all([loadModels(), previewHtml(editor)]);
      if (stale()) return;
      state.status = 'drawing';
      paintBar();
      if (!html) throw new Error('The email does not compile yet');
      const layer = document.createElement('div');
      layer.className = 'mjcp-layer is-pending';
      layer.style.width = `${state.variant.width}px`;
      sheet.appendChild(layer);
      const variant = state.variant;
      const [drawn, checks] = await Promise.all([drawEmail(models, layer, html, variant, isDarkPreview(editor), stale), capturedChecks(html, variant.client).catch(() => [])]);
      if (stale()) return layer.remove();
      current?.layer.remove();
      layer.classList.remove('is-pending');
      setCurrent({ layer, frame: drawn.frame });
      state.real = null;
      state.findings = drawn.findings;
      state.checks = checks;
      state.error = drawn.findings.error;
      state.status = drawn.findings.ready === 'error' ? 'error' : 'done';
      layout();
    } catch (err) {
      if (stale()) return;
      state.status = 'error';
      state.error = err instanceof Error ? err.message : String(err);
    } finally {
      if (!stale()) {
        root.removeAttribute('aria-busy');
        paintBar();
        editor.trigger(evClientFindings, state);
      }
    }
  };

  /** A real render: the email goes to the Windows worker; the PNG comes back. */
  const drawReal = async (mode: RealMode, fresh: boolean, stale: () => boolean) => {
    const variant = state.variant;
    const ac = new AbortController();
    abort = ac;
    state.status = 'drawing';
    state.real = null;
    paintBar();
    try {
      const checks = previewHtml(editor).then((html) => (html ? capturedChecks(html, variant.client) : [])).catch(() => [] as CapturedCheck[]);
      const r = await renderRealOutlook(editor, { mode, width: variant.width, dark: isDarkPreview(editor), fresh }, ac.signal);
      if (stale()) return URL.revokeObjectURL(r.url);
      const shown = await showRender(sheet, r, variant.width, stale);
      if (!shown) return URL.revokeObjectURL(r.url);
      notice?.remove();
      setCurrent({ layer: shown.layer, frame: shown.img, url: r.url });
      const { url: _url, ...info } = r;
      state.real = info;
      state.findings = realFindings(variant, isDarkPreview(editor));
      state.checks = await checks;
      state.error = null;
      state.status = 'done';
      layout();
    } catch (err) {
      if (isAbort(err) || stale()) return;
      state.status = 'error';
      state.real = null;
      state.findings = null;
      state.error = err instanceof Error ? err.message : String(err);
      if (err instanceof OutlookOfflineError) {
        outlookStatus = await fetchOutlookStatus(true);
        if (stale()) return;
        notice?.remove();
        notice = offlineNotice('The Outlook worker isn’t running on this PC.', () => engine.el.querySelector<HTMLElement>('[data-engine="model"]')?.click(), undefined, undefined, () => void editor.runCommand(cmdSettings, { section: 'emulators', setting: 'outlookWorker' }));
        scroll.prepend(notice);
      }
    } finally {
      if (abort === ac) abort = null;
      if (!stale()) {
        root.removeAttribute('aria-busy');
        paintBar();
        editor.trigger(evClientFindings, state);
      }
    }
  };

  const redraw = (now = false, fresh = false) => {
    if (destroyed) return;
    if (timer) clearTimeout(timer);
    paintBar();
    timer = setTimeout(() => draw(fresh), now ? 0 : realMode() ? REAL_REDRAW_MS : REDRAW_MS);
  };
  // The worker's online dot.
  const statusPoll = setInterval(async () => {
    if (!isOutlook() || destroyed || outlookEngine() === 'model') return;
    outlookStatus = await fetchOutlookStatus();
    if (!destroyed) paintBar();
  }, STATUS_POLL_MS);

  const onChange = () => redraw();
  const onDark = () => redraw(true);
  const onKey = (ev: KeyboardEvent) => {
    if (ev.defaultPrevented || (ev.target as HTMLElement)?.closest?.('input, textarea, [contenteditable="true"], .monaco-editor')) return;
    if (document.querySelector('.mjcp-page')) return;
    if (ev.key === 'Escape') setClientPreview(editor, null);
    else if (ev.altKey && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) {
      ev.preventDefault();
      stepClient(editor, ev.key === 'ArrowRight' ? 1 : -1);
    }
  };
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => layout()) : null;
  ro?.observe(scroll);
  editor.on('update', onChange);
  editor.on(evDarkChange, onDark);
  document.addEventListener('keydown', onKey);
  redraw(true);

  return {
    redraw,
    destroy() {
      destroyed = true;
      gen++;
      if (timer) clearTimeout(timer);
      clearInterval(statusPoll);
      abort?.abort();
      setCurrent(null);
      ro?.disconnect();
      editor.off('update', onChange);
      editor.off(evDarkChange, onDark);
      document.removeEventListener('keydown', onKey);
      root.remove();
      editor.trigger('mjml:layout');
    },
  };
}

export default function loadClientPreview(editor: Editor) {
  editor.Commands.add(cmdClientPreview, (ed: Editor, _sender: unknown, opts: { layout?: 'one' | 'grid'; id?: string } = {}) =>
    openClientPreviewPage(ed, { ...(opts || {}), onPick: (id) => setClientPreview(ed, id) }),
  );
  editor.on('destroy', () => setClientPreview(editor, null));
}
