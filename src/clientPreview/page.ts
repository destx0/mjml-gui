/**
 * Full-screen client previews: one client at a time (the clients on the
 * left, its render, what it changed on the right), or every client side by
 * side to compare. The email is compiled once when the page opens.
 */
import type { Editor } from 'grapesjs';
import { cmdSettings } from '../core/contracts';
import { mountComponent } from '../ui/kit/mount';
import { floatingLayerOpen } from '../ui/kit/layers';
import { setCovered } from '../ui/cover';
import { appHeaderLinks } from '../workspace/ui/appMenu';
import PageHead from './PageHead.svelte';
import { evDarkChange, isDarkPreview, setDarkPreview } from '../darkMode';
import { CLIENT_VARIANTS, ClientVariant, DEFAULT_VARIANT, variantById } from './clients';
import { arrange } from './emulators';
import { Drawn, drawEmail } from './draw';
import { CapturedCheck, Models, loadModels } from './models';
import {
  OutlookOfflineError, OutlookStatus, RealMode, engineControl, fetchOutlookStatus, isAbort, offlineNotice, outlookEngine, realFindings, realStatusLine,
  renderRealOutlook, setOutlookEngine, showRender,
} from './realOutlook';
import { previewHtml } from './source';
import { capturedChecks, clientList, destroyClientList, ensureClientPreviewStyles, findingsList, fitScale, markCurrent, statusOf } from './ui';
import { spaced } from '../ui/spacing/scale';

export interface PageOptions {
  layout?: 'one' | 'grid';
  id?: string;
  /** "Show on canvas": preview this client over the canvas. */
  onPick?: (id: string) => void;
}

/** Thumbnails in the grid draw every client at this scale (true relative sizes). */
const GRID_SCALE = 0.42;
/** Clients drawn at once in the grid. */
const GRID_CONCURRENCY = 2;

const CSS = `
.mjcp-page {
  position: fixed; inset: 0; z-index: 900; display: grid; grid-template-rows: auto minmax(0, 1fr);
  background: var(--mj-canvas, #181d20); color: var(--mj-fg); font: 12px/1.3 var(--mj-font-ui, sans-serif);
}
.mjcp-page-body { min-height: 0; }
.mjcp-one { display: grid; grid-template-columns: 200px minmax(0, 1fr) 248px; height: 100%; }
.mjcp-one > aside { min-height: 0; overflow: auto; padding: 8px 6px; background: var(--mj-bg); }
.mjcp-one > aside.mjcp-side { padding: 12px 12px 24px; box-shadow: -1px 0 0 var(--mj-line); }
.mjcp-one > aside:first-child { box-shadow: 1px 0 0 var(--mj-line); }
.mjcp-side-name { font-size: 13px; font-weight: 600; }
.mjcp-side-meta { margin: 3px 0 10px; color: var(--mj-fg-3); font-variant-numeric: tabular-nums; }
.mjcp-side .mjcp-status { margin-bottom: 10px; }
.mjcp-grid { height: 100%; overflow: auto; padding: 18px 18px 40px; }
.mjcp-cards { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 18px; }
.mjcp-card { display: flex; flex-direction: column; gap: 7px; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.mjcp-thumb > .mjcp-sheet { display: block; }
.mjcp-card-head { display: flex; align-items: center; gap: 8px; }
.mjcp-card-name { font-weight: 600; white-space: nowrap; }
.mjcp-card-px { color: var(--mj-fg-3); font-variant-numeric: tabular-nums; }
.mjcp-card .mjcp-status { font-size: 12px; }
.mjcp-thumb { display: block; position: relative; overflow: hidden; max-height: 560px; min-height: 80px; background: #fff; border-radius: var(--ds-r-in); box-shadow: var(--mj-frame-shadow); transition: box-shadow .15s; }
.mjcp-thumb::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 40px; background: linear-gradient(transparent, rgba(0,0,0,.18)); opacity: 0; pointer-events: none; }
.mjcp-thumb[data-cut]::after { opacity: 1; }
.mjcp-card:hover .mjcp-thumb, .mjcp-card:focus-visible .mjcp-thumb { outline: var(--ds-focus); outline-offset: 2px; }
.mjcp-card:focus-visible { outline: none !important; }
.mjcp-thumb .mjcp-layer { pointer-events: none; }
`;

function ensureCss() {
  ensureClientPreviewStyles();
  if (document.head.querySelector('style[data-mjcp-page]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-mjcp-page', '');
  style.textContent = spaced(CSS);
  document.head.appendChild(style);
}

let closeOpen: (() => void) | null = null;

export function openClientPreviewPage(editor: Editor, opts: PageOptions = {}) {
  closeOpen?.();
  ensureCss();
  let layout: 'one' | 'grid' = opts.layout === 'grid' ? 'grid' : 'one';
  let current: ClientVariant = variantById(opts.id) || variantById(DEFAULT_VARIANT)!;
  let closed = false;
  let gen = 0;

  const root = document.createElement('div');
  root.className = 'mjcp-page';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Inbox previews');
  const body = document.createElement('div');
  body.className = 'mjcp-page-body';
  root.appendChild(body);
  document.body.appendChild(root);
  setCovered(editor, 'clients', true);

  // Classic Outlook: Model · Word · Outlook (real renders from the Windows worker).
  let olStatus: OutlookStatus | null = null;
  let redrawOne: (fresh?: boolean) => void = () => undefined;
  const engine = engineControl({
    onPick: (e) => {
      if (e === outlookEngine()) return;
      setOutlookEngine(e);
      redrawOne();
    },
    onRefresh: () => redrawOne(true),
  });
  const links = appHeaderLinks(editor, () => close());
  const headState = () => ({ layout, dark: isDarkPreview(editor), canvas: layout === 'one' && !!opts.onPick });
  const head = mountComponent(
    PageHead,
    {
      start: headState(),
      engine: engine.el,
      onLayout: (next: 'one' | 'grid') => {
        layout = next;
        render();
      },
      onDark: () => setDarkPreview(editor, !isDarkPreview(editor)),
      onCanvas: () => {
        const id = current.id;
        close();
        opts.onPick?.(id);
      },
      onClose: () => close(),
      onHome: links.onHome,
      onMenu: links.onMenu,
    },
    root,
    { anchor: body },
  );
  const paintEngine = () => {
    engine.update(outlookEngine(), olStatus);
    if (layout !== 'one' || current.id !== 'outlook') engine.el.hidden = true;
  };

  const paintHead = () => {
    head.exports.set(headState());
    paintEngine();
  };

  // The email, compiled once; the models, loaded once.
  const ready: Promise<{ models: Models; html: string }> = Promise.all([loadModels(), previewHtml(editor)]).then(([models, html]) => {
    if (!html) throw new Error('The email does not compile yet');
    return { models, html };
  });

  /** Draws `variant` into a new layer of `sheet`, replacing what was there. */
  const drawInto = async (sheet: HTMLElement, variant: ClientVariant, isStale: () => boolean): Promise<{ drawn: Drawn; checks: CapturedCheck[] } | null> => {
    const { models, html } = await ready;
    if (isStale()) return null;
    const layer = document.createElement('div');
    layer.className = 'mjcp-layer is-pending';
    layer.style.width = `${variant.width}px`;
    sheet.appendChild(layer);
    const [drawn, checks] = await Promise.all([drawEmail(models, layer, html, variant, isDarkPreview(editor), isStale), capturedChecks(html, variant.client).catch(() => [] as CapturedCheck[])]);
    if (isStale()) {
      layer.remove();
      return null;
    }
    sheet.querySelectorAll('.mjcp-layer').forEach((l) => l !== layer && l.remove());
    layer.classList.remove('is-pending');
    return { drawn, checks };
  };

  const setStatus = (el: HTMLElement, st: ReturnType<typeof statusOf>) => {
    el.className = `mjcp-status is-${st.level}`;
    el.innerHTML = '<i></i><span></span>';
    (el.lastChild as HTMLElement).textContent = st.text;
    el.title = st.title.replace(/ are in the Design panel \(nothing selected\)\./, ' are listed with each inbox.');
  };

  /* --- One client --- */
  const renderOne = () => {
    const my = ++gen;
    const stale = () => closed || my !== gen;
    body.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'mjcp-one';
    const list = clientList({ current: current.id, onPick: (v) => ((current = v), markCurrent(list, v.id), drawOne()) });
    const left = document.createElement('aside');
    left.appendChild(list);
    const main = document.createElement('div');
    main.className = 'mjcp-scroll';
    const sheet = document.createElement('div');
    sheet.className = 'mjcp-sheet';
    main.appendChild(sheet);
    const side = document.createElement('aside');
    side.className = 'mjcp-side';
    wrap.append(left, main, side);
    body.appendChild(wrap);

    /** `frame`: the model's iframe or a real render's image (`url`: its blob URL). */
    let shown: { layer: HTMLElement; frame: HTMLElement | null; width: number; url?: string } | null = null;
    const show = (next: typeof shown) => {
      if (shown?.url && shown.url !== next?.url) URL.revokeObjectURL(shown.url);
      shown = next;
    };
    let abort: AbortController | null = null;
    const fit = () => {
      if (!shown?.frame) return;
      const s = fitScale(shown.width, main.clientWidth - 32);
      shown.layer.style.transform = s === 1 ? '' : `scale(${s})`;
      sheet.style.width = `${Math.round(shown.width * s)}px`;
      sheet.style.height = `${Math.round(shown.frame.offsetHeight * s)}px`;
    };
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    ro?.observe(main);

    let drawGen = 0;
    const drawOne = async (fresh = false) => {
      const mine = ++drawGen;
      const isStale = () => stale() || mine !== drawGen;
      abort?.abort();
      abort = null;
      const v = current;
      side.innerHTML = `<div class="mjcp-side-name"></div><div class="mjcp-side-meta"></div><div class="mjcp-status"></div>`;
      (side.firstChild as HTMLElement).textContent = v.name;
      const dark = isDarkPreview(editor);
      (side.children[1] as HTMLElement).textContent = [`${v.width}px`, dark ? (v.dark ? 'Dark' : 'Light (dark not modeled)') : ''].filter(Boolean).join(' · ');
      const status = side.children[2] as HTMLElement;
      setStatus(status, statusOf('drawing', null, null));
      if (v.id === 'outlook' && outlookEngine() !== 'model') {
        olStatus = await fetchOutlookStatus();
        if (isStale()) return;
      }
      paintEngine();
      const e = outlookEngine();
      if (v.id === 'outlook' && e !== 'model') return drawReal(v, e, fresh, isStale, status);
      try {
        const res = await drawInto(sheet, v, isStale);
        if (!res) return;
        show({ layer: sheet.querySelector('.mjcp-layer') as HTMLElement, frame: res.drawn.frame, width: v.width });
        fit();
        setStatus(status, statusOf(res.drawn.findings.ready === 'error' ? 'error' : 'done', res.drawn.findings, res.drawn.findings.error));
        side.appendChild(findingsList(res.drawn.findings, res.checks));
      } catch (err) {
        if (isStale()) return;
        setStatus(status, statusOf('error', null, err instanceof Error ? err.message : String(err)));
      }
    };
    /** A real Classic Outlook render from the Windows worker. */
    const drawReal = async (v: ClientVariant, mode: RealMode, fresh: boolean, isStale: () => boolean, status: HTMLElement) => {
      const ac = new AbortController();
      abort = ac;
      const dark = isDarkPreview(editor);
      try {
        const html = ready.then((r) => r.html).catch(() => '');
        const r = await renderRealOutlook(editor, { mode, width: v.width, dark, fresh }, ac.signal);
        if (isStale()) return URL.revokeObjectURL(r.url);
        const s = await showRender(sheet, r, v.width, isStale);
        if (!s) return URL.revokeObjectURL(r.url);
        show({ layer: s.layer, frame: s.img, width: v.width, url: r.url });
        fit();
        setStatus(status, realStatusLine(r));
        if (dark) (side.children[1] as HTMLElement).textContent = `${v.width}px · ${r.dark === 'on' ? 'Dark' : mode === 'outlook' ? 'Light (the worker’s Office theme)' : 'Light (Word has no dark mode)'}`;
        const source = await html;
        const checks = source ? await capturedChecks(source, v.client).catch(() => [] as CapturedCheck[]) : [];
        if (!isStale() && checks.length) side.appendChild(findingsList(realFindings(v, dark), checks));
      } catch (err) {
        if (isAbort(err) || isStale()) return;
        setStatus(status, statusOf('error', null, err instanceof Error ? err.message : String(err)));
        if (err instanceof OutlookOfflineError) {
          olStatus = await fetchOutlookStatus(true);
          paintEngine();
          side.appendChild(offlineNotice('The Outlook worker isn’t running on this PC.', () => engine.el.querySelector<HTMLElement>('[data-engine="model"]')?.click(), undefined, undefined, () => void editor.runCommand(cmdSettings, { section: 'emulators', setting: 'outlookWorker' })));
        }
      } finally {
        if (abort === ac) abort = null;
      }
    };
    drawOne();
    redrawOne = drawOne;
    cleanupLayout = () => {
      destroyClientList(list);
      ro?.disconnect();
      abort?.abort();
      show(null);
      redrawOne = () => undefined;
    };
    redrawLayout = drawOne;
    (list.querySelector('[aria-checked="true"]') as HTMLElement | null)?.focus();
    list.addEventListener('keydown', (ev) => {
      const step = ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowUp' ? -1 : 0;
      if (!step) return;
      ev.preventDefault();
      const shown = arrange(CLIENT_VARIANTS);
      current = shown[(Math.max(0, shown.indexOf(current)) + step + shown.length) % shown.length];
      markCurrent(list, current.id);
      (list.querySelector(`[data-id="${current.id}"]`) as HTMLElement | null)?.focus();
      drawOne();
    });
  };

  /* --- Every client --- */
  const renderGrid = () => {
    const my = ++gen;
    const stale = () => closed || my !== gen;
    body.innerHTML = '';
    const scroll = document.createElement('div');
    scroll.className = 'mjcp-grid';
    const cards = document.createElement('div');
    cards.className = 'mjcp-cards';
    scroll.appendChild(cards);
    body.appendChild(scroll);
    const queue = arrange(CLIENT_VARIANTS).map((v) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'mjcp-card';
      card.title = `Open ${v.name}`;
      card.innerHTML = `<span class="mjcp-card-head"><span class="mjcp-card-name"></span><span class="mjcp-card-px">${v.width}px</span></span><span class="mjcp-status"></span><span class="mjcp-thumb"><span class="mjcp-sheet"></span></span>`;
      (card.querySelector('.mjcp-card-name') as HTMLElement).textContent = v.name;
      const thumb = card.querySelector('.mjcp-thumb') as HTMLElement;
      const sheet = card.querySelector('.mjcp-sheet') as HTMLElement;
      Object.assign(sheet.style, { width: `${Math.round(v.width * GRID_SCALE)}px`, height: '200px', boxShadow: 'none', margin: '0' });
      thumb.style.width = `${Math.round(v.width * GRID_SCALE)}px`;
      const status = card.querySelector('.mjcp-status') as HTMLElement;
      setStatus(status, { level: 'busy', text: 'Waiting…', title: '' });
      card.addEventListener('click', () => {
        current = v;
        layout = 'one';
        paintHead();
        renderOne();
      });
      cards.appendChild(card);
      return async () => {
        if (stale()) return;
        setStatus(status, statusOf('drawing', null, null));
        try {
          const res = await drawInto(sheet, v, stale);
          if (!res) return;
          const layer = sheet.querySelector('.mjcp-layer') as HTMLElement;
          layer.style.transform = `scale(${GRID_SCALE})`;
          const h = Math.round((res.drawn.frame?.offsetHeight || 200) * GRID_SCALE);
          sheet.style.height = `${h}px`;
          thumb.toggleAttribute('data-cut', h > 560);
          setStatus(status, statusOf(res.drawn.findings.ready === 'error' ? 'error' : 'done', res.drawn.findings, res.drawn.findings.error));
          const f = res.drawn.findings;
          status.title = [...f.diagnostics.map((d) => d.message), ...f.removed.map((r) => `${r.what}${r.count > 1 ? ` ×${r.count}` : ''}`)].slice(0, 12).join('\n') || 'No changes';
        } catch (err) {
          if (!stale()) setStatus(status, statusOf('error', null, err instanceof Error ? err.message : String(err)));
        }
      };
    });
    const worker = async () => {
      while (queue.length && !stale()) await queue.shift()!();
    };
    for (let i = 0; i < GRID_CONCURRENCY; i++) worker();
    cleanupLayout = () => undefined;
    redrawLayout = renderGrid;
  };

  let cleanupLayout: () => void = () => undefined;
  let redrawLayout: () => void = () => undefined;
  const render = () => {
    cleanupLayout();
    paintHead();
    layout === 'one' ? renderOne() : renderGrid();
  };

  const onDark = () => {
    paintHead();
    redrawLayout();
  };
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape' || floatingLayerOpen() || document.querySelector('[data-palette]')) return;
    ev.stopPropagation();
    close();
  };
  const close = () => {
    if (closed) return;
    closed = true;
    gen++;
    cleanupLayout();
    head.destroy();
    setCovered(editor, 'clients', false);
    editor.off(evDarkChange, onDark);
    document.removeEventListener('keydown', onKey, true);
    root.remove();
    closeOpen = null;
  };
  editor.on(evDarkChange, onDark);
  document.addEventListener('keydown', onKey, true);
  closeOpen = close;
  ready.catch(() => undefined);
  render();
  return { close };
}
