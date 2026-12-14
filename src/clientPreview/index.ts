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
 */
import type { Editor } from 'grapesjs';
import { evDarkChange, isDarkPreview } from '../darkMode';
import { uiIcon } from '../icons';
import { CLIENT_VARIANTS, ClientVariant, DEFAULT_VARIANT, variantById } from './clients';
import { Findings, drawEmail } from './draw';
import { CapturedCheck, loadModels } from './models';
import { openClientPreviewPage } from './page';
import { previewHtml } from './source';
import { capturedChecks, ensureClientPreviewStyles, fitScale, statusOf } from './ui';

export { CLIENT_VARIANTS, CLIENT_GROUPS, variantById } from './clients';
export { capturedChecks, fitScale } from './ui';
export type { ClientVariant } from './clients';

/** The canvas preview turned on or off, or switched client. */
export const evClientPreview = 'mjml:client-preview';
/** A canvas preview finished drawing (its findings changed). */
export const evClientFindings = 'mjml:client-preview:findings';
/** Full-screen previews: `{ layout?: 'one' | 'grid', id?: string }`. */
export const cmdClientPreview = 'mjml-client-preview';

const LAST_KEY = 'mah-client-preview';
const REDRAW_MS = 700;

export type DrawStatus = 'loading' | 'drawing' | 'done' | 'error';

interface State {
  variant: ClientVariant;
  status: DrawStatus;
  findings: Findings | null;
  checks: CapturedCheck[];
  error: string | null;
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
    if (id && variantById(id)) return id;
  } catch {
    // storage unavailable
  }
  return DEFAULT_VARIANT;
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
    if (prev.status !== 'loading') prev.status = 'drawing';
    prev.stage?.redraw(true);
  } else {
    const state: State = { variant, status: 'loading', findings: null, checks: [], error: null };
    states.set(editor, state);
    state.stage = mountStage(editor, state);
  }
  editor.trigger(evClientPreview, variant);
}

/** Previous/next client (keyboard). */
function stepClient(editor: Editor, step: number) {
  const cur = getClientPreview(editor);
  if (!cur) return;
  const i = CLIENT_VARIANTS.indexOf(cur);
  setClientPreview(editor, CLIENT_VARIANTS[(i + step + CLIENT_VARIANTS.length) % CLIENT_VARIANTS.length].id);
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

  root.addEventListener('click', (ev) => {
    const act = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'edit') setClientPreview(editor, null);
    else if (act === 'full' || act === 'grid') editor.runCommand(cmdClientPreview, { layout: act === 'full' ? 'one' : 'grid', id: state.variant.id });
  });

  let gen = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let current: { layer: HTMLElement; frame: HTMLIFrameElement | null } | null = null;
  let destroyed = false;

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
    if (dark) parts.push(v.dark ? 'Dark' : 'Light (dark not modeled)');
    meta.textContent = parts.join(' · ');
    const st = statusOf(state.status, state.findings, state.error);
    status.className = `mjcp-status is-${st.level}`;
    status.innerHTML = `<i></i><span></span>`;
    (status.lastChild as HTMLElement).textContent = st.text;
    status.title = st.title;
    root.setAttribute('aria-label', `${v.name} preview`);
  };

  const draw = async () => {
    timer = null;
    const my = ++gen;
    const stale = () => destroyed || my !== gen;
    state.status = state.status === 'done' || state.status === 'error' ? 'drawing' : state.status;
    paintBar();
    root.setAttribute('aria-busy', 'true');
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
      current = { layer, frame: drawn.frame };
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

  const redraw = (now = false) => {
    if (destroyed) return;
    if (timer) clearTimeout(timer);
    paintBar();
    timer = setTimeout(draw, now ? 0 : REDRAW_MS);
  };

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
      ro?.disconnect();
      editor.off('update', onChange);
      editor.off(evDarkChange, onDark);
      document.removeEventListener('keydown', onKey);
      root.remove();
    },
  };
}

export default function loadClientPreview(editor: Editor) {
  editor.Commands.add(cmdClientPreview, (ed: Editor, _sender: unknown, opts: { layout?: 'one' | 'grid'; id?: string } = {}) =>
    openClientPreviewPage(ed, { ...(opts || {}), onPick: (id) => setClientPreview(ed, id) }),
  );
  editor.on('destroy', () => setClientPreview(editor, null));
}
