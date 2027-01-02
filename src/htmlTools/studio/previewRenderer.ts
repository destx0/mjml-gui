/**
 * Studio preview renderer: emulated single/grid email previews, real Outlook
 * worker renders, and Alt measure-tools integration.
 */
import { commandItems } from '../../contextMenu/commands';
import { STUDIO_PREVIEW } from '../../contextMenu/places';
import { SEP, setContext, tidy, titled } from '../../core/contextMenu';
import { ClientVariant, darkWord } from '../../clientPreview/clients';
import { clientIcon } from '../../clientPreview/clientIcons';
import { arrange } from '../../clientPreview/emulators';
import { DrawOptions, Drawn, Findings, WINDOW, drawEmail, grow } from '../../clientPreview/draw';
import { updateInPlace } from '../../clientPreview/updateInPlace';
import { picturesOff } from '../../clientPreview/pictures';
import { Models, loadModels } from '../../clientPreview/models';
import {
  OutlookOfflineError,
  OutlookStatus,
  RealBackend,
  RealMode,
  RealRender,
  isAbort,
  offlineNotice,
  realFindings,
  realStatusLine,
  requestRealOutlook,
  showRender,
} from '../../clientPreview/realOutlook';
import { esc } from '../../core/dom';
import { InlinePart } from '../../exportImages';
import { CodePaneHandle } from '../../codeEditor/codePane';
import { Inspector } from '../devtools/panel.svelte';
import { EL_PATH_ATTR, SourceIndex, recordFor, stripElPaths } from '../devtools/sourceTag';
import { createMeasureTools } from '../measureTools';
import { SessionRenderCache, SummaryInfo, renderCacheKey } from '../renderCache';
import { ToolRun } from '../toolsInfo';
import {
  CLS,
  DRAWING,
  Doc,
  GRID_CONCURRENCY,
  GRID_SCALE,
  REAL_IDS,
  VARIANTS,
  btn,
  failed,
  h,
  rendering,
  summarize,
  variantOf,
} from './types';
import type { StudioUi } from './ui.svelte';

export interface PreviewRendererDeps {
  ui: StudioUi;
  code: CodePaneHandle;
  cache: SessionRenderCache;
  summaries: Map<string, SummaryInfo>;
  findingsBy: Map<string, Findings>;
  latest: Map<string, string>;
  reals: Map<string, { hash: string; render: RealRender; slot: HTMLElement }>;
  slotIndex: WeakMap<HTMLElement, SourceIndex>;
  slotHtml: WeakMap<HTMLElement, string>;
  editedSlots: WeakSet<HTMLElement>;
  inspectDrawOpts: DrawOptions;
  isClosed: () => boolean;
  getCurrent: () => Doc | null;
  getPane: () => 'doc' | 'xml' | 'derived' | 'case' | 'cidmap';
  getRun: () => ToolRun | null;
  getInspector: () => Inspector | null;
  getOlStatus: () => OutlookStatus | null;
  checkWorker: () => Promise<void>;
  markWorkerOffline: () => void;
  openEmulators: (setting?: string) => void;
  viewId: (d: Doc) => string;
  outHash: () => string;
  keyFor: (clientId: string) => string;
  previewHtml: () => string;
  previewAssets: (html: string) => string;
  payloadOf: (html: string) => Promise<{ html: string; inline: InlinePart[] }>;
  inspectedView: () => boolean;
  inspectedPreview: (start?: boolean) => { html: string; hash: string; index: SourceIndex } | null;
  tagging: () => boolean;
  shownIds: () => string[];
  oneScale: (w: number) => number;
  fitSlot: (slot: HTMLElement) => void;
  showSlot: (slot: HTMLElement | null) => void;
  visibleSlot: () => HTMLElement | null;
  syncInspector: () => void;
  openDocPane: (d: Doc) => void;
  pickClient: (id: string) => void;
  setView: (view: 'one' | 'all') => void;
  paintStatus: () => void;
  paintClients: () => void;
  autoDraft: (d: Doc | null) => boolean;
  dataChanged: () => void;
  takeFresh: (fid: string, clientId: string) => boolean;
  cancelPrefetch: () => void;
  schedulePrefetch: () => void;
  say: (msg: string, level?: '' | 'ok' | 'error') => void;
}

export function createPreviewRenderer(deps: PreviewRendererDeps) {
  const {
    ui,
    code,
    cache,
    summaries,
    findingsBy,
    latest,
    reals,
    slotIndex,
    slotHtml,
    editedSlots,
    inspectDrawOpts,
    isClosed,
    getCurrent,
    getPane,
    getRun,
    getInspector,
    getOlStatus,
    checkWorker,
    markWorkerOffline,
    openEmulators,
    viewId,
    outHash,
    keyFor,
    previewHtml,
    previewAssets,
    payloadOf,
    inspectedView,
    inspectedPreview,
    tagging,
    shownIds,
    oneScale,
    fitSlot,
    showSlot,
    visibleSlot,
    syncInspector,
    openDocPane,
    pickClient,
    setView,
    paintStatus,
    paintClients,
    autoDraft,
    dataChanged,
    takeFresh,
    cancelPrefetch,
    schedulePrefetch,
    say,
  } = deps;
  const { settings } = ui;
  const { stage, slots: slotsHost } = ui.els;

  let models: Promise<Models> | null = null;
  const getModels = () => (models = models || loadModels());

  const measureTarget = () => {
    const slot = visibleSlot();
    if (!slot || slot.dataset.kind !== 'one') return null;
    const el = slot.querySelector('.mjcp-layer:not(.is-pending) iframe:not([data-baseline]), .mjcp-layer:not(.is-pending) img') as HTMLIFrameElement | HTMLImageElement | null;
    return el ? { el } : null;
  };

  let measurePick: { el: Element; id: string | null } | null = null;
  const measurePicked = (): Element | null => {
    const fromDev = getInspector()?.pickedElement();
    if (fromDev) return fromDev;
    if (!measurePick) return null;
    const t = measureTarget();
    const doc = t && t.el instanceof HTMLIFrameElement ? t.el.contentDocument : null;
    if (measurePick.el.isConnected && measurePick.el.ownerDocument === doc) return measurePick.el;
    const again = measurePick.id && doc ? doc.querySelector(`[${EL_PATH_ATTR}="${measurePick.id}"]`) : null;
    if (again) measurePick.el = again;
    return again;
  };

  const revealElement = (el: Element) => {
    const slot = visibleSlot();
    const index = slot ? slotIndex.get(slot) : undefined;
    const rec = index ? recordFor(index, el.getAttribute(EL_PATH_ATTR)) : null;
    const current = getCurrent();
    if (!rec || !current) return false;
    if (getPane() !== 'doc') openDocPane(current);
    if (code.getMode() === 'output') code.setMode('input');
    code.revealOffset(rec.openStart, rec.openEnd);
    return true;
  };

  /** Where the preview on screen has its code known: the element, or what it is in. */
  const sourceOf = (el: Element): Element | null => {
    const slot = visibleSlot();
    const index = slot ? slotIndex.get(slot) : undefined;
    for (let n: Element | null = el; index && n; n = n.parentElement) if (recordFor(index, n.getAttribute(EL_PATH_ATTR))) return n;
    return null;
  };

  /** Right-click in the email as a client shows it. */
  const offMenu = setContext(slotsHost, ({ target, frame }) => {
    if (!frame || !getCurrent()) return null;
    const tag = target.tagName.toLowerCase();
    const known = sourceOf(target);
    const insp = getInspector();
    const whole = /^(html|body)$/.test(tag);
    // As it reads: not what a <style> says.
    const text = ((target as HTMLElement).innerText || '').trim();
    return tidy([
      whole ? titled('Email', 'mail', 'preview') : titled(`<${tag}>`, 'code', text.replace(/\s+/g, ' ').slice(0, 40)),
      known && { label: 'Show in the code', icon: 'code', run: () => void revealElement(known) },
      insp && !REAL_IDS[settings.current] && {
        label: 'Inspect',
        icon: 'target',
        run: () => {
          measurePick = { el: target, id: target.getAttribute(EL_PATH_ATTR) };
          insp.open();
          insp.pick(target);
        },
      },
      SEP,
      !!text && { label: 'Copy its text', icon: 'copy', run: () => navigator.clipboard?.writeText(text) },
      { label: `Copy <${tag}> as HTML`, icon: 'copy', run: () => navigator.clipboard?.writeText(stripElPaths(target.outerHTML)) },
      SEP,
      // One element's own rows, then the whole email's in one.
      ...commandItems(whole ? STUDIO_PREVIEW : [{ sub: 'Whole email', icon: 'mail', list: STUDIO_PREVIEW }]),
    ]);
  });

  const measureTools = createMeasureTools({
    cls: CLS,
    stage,
    target: measureTarget,
    selected: measurePicked,
    onPick: (el) => {
      measurePick = { el, id: el.getAttribute(EL_PATH_ATTR) };
      const insp = getInspector();
      if (insp?.isOpen()) insp.pick(el);
      const tag = el.tagName.toLowerCase();
      if (revealElement(el)) say(`Picked <${tag}>: Alt over another element shows the distances to it`);
      else say(`Picked <${tag}>: Alt over another element shows the distances to it (turn on scroll sync or DevTools to see its code)`);
    },
    onHover: (el) => getInspector()?.highlight(el),
  });

  const oneSlot = (v: ClientVariant) => {
    const slot = h('div', `${CLS}-slot`);
    slot.dataset.kind = 'one';
    slot.dataset.width = String(v.width);
    slot.dataset.clientWidth = String(v.width);
    const sheet = h('div', 'mjcp-sheet');
    sheet.style.width = `${Math.round(v.width * oneScale(v.width))}px`;
    slot.append(sheet);
    slot.hidden = true;
    slotsHost.append(slot);
    return { slot, sheet };
  };

  const frameOf = (slot: HTMLElement) => slot.querySelector<HTMLIFrameElement>('.mjcp-layer:not(.is-pending) iframe:not([data-baseline])');

  const busyCard = () => h('div', `${CLS}-busy-card`, `<span class="${CLS}-dot-ring"></span><span>Drawing…</span>`);
  let waiting: HTMLElement | null = null;
  /** Shown until there is something to draw. */
  const waitingSlot = (v: ClientVariant) => {
    waiting?.remove();
    const { slot, sheet } = oneSlot(v);
    sheet.append(busyCard());
    return (waiting = slot);
  };

  const drawInto = async (
    sheet: HTMLElement,
    html: string,
    v: ClientVariant,
    dark: boolean,
    stale: () => boolean,
    opts?: DrawOptions,
  ): Promise<Drawn | null> => {
    const m = await getModels();
    if (stale()) return null;
    const layer = h('div', 'mjcp-layer is-pending');
    layer.style.width = `${v.width}px`;
    sheet.append(layer);
    const drawn = await drawEmail(m, layer, html, v, dark, stale, opts);
    if (stale()) {
      layer.remove();
      return null;
    }
    sheet.querySelectorAll('.mjcp-layer').forEach((l) => l !== layer && l.remove());
    layer.classList.remove('is-pending');
    return drawn;
  };

  const setSummary = (key: string, sum: SummaryInfo, findings?: Findings) => {
    summaries.set(key, sum);
    if (findings) findingsBy.set(key, findings);
    if (key === keyFor(settings.current) || key.includes('|all:')) {
      paintStatus();
    }
    paintClients();
  };

  const renderOneEmulated = (d: Doc, v: ClientVariant, fresh: boolean) => {
    const noPictures = picturesOff();
    const base = `${d.id}|${v.id}|${settings.dark}|${noPictures}`;
    const inspected = inspectedView();
    const onScreen = visibleSlot()?.dataset.base === base;
    if (inspected && onScreen && getInspector()?.holding()) return syncInspector();
    const ip = inspected ? inspectedPreview() : null;
    // Its tagged copy comes in a moment: drawn once, from that. Until then the draw before stays, if it is this email's.
    if (inspected && !ip && tagging()) return onScreen ? syncInspector() : showSlot(waitingSlot(v));
    const html = ip ? ip.html : previewHtml();
    const hash = ip ? ip.hash : outHash();
    const fid = viewId(d);
    const key = renderCacheKey(fid, hash, v.id, settings.dark, noPictures);
    if (fresh) {
      cache.delete(key);
      summaries.delete(key);
    }
    const hit = cache.get(key);
    if (hit && hit.kind === 'emulated' && !editedSlots.has(hit.slot)) {
      latest.set(base, key);
      // Drawn the same from other code (a comment, spaces): its tags have moved in it.
      if (ip) (slotIndex.set(hit.slot, ip.index), slotHtml.set(hit.slot, ip.html));
      showSlot(hit.slot);
      paintStatus();
      return;
    }
    if (latest.get(base) === key && cache.getInflight(key)) return;
    latest.set(base, key);
    const dark = settings.dark;
    const { slot, sheet } = oneSlot(v);
    const visible = (Array.from(slotsHost.children) as HTMLElement[]).find((c) => !c.hidden && c.dataset.base === base);
    slot.dataset.base = base;
    if (!visible) {
      showSlot(slot);
      waiting?.remove();
      sheet.append(busyCard());
    }
    setSummary(key, DRAWING);
    const stale = () => isClosed() || latest.get(base) !== key || !slot.isConnected;
    const job = drawInto(sheet, previewAssets(html), v, dark, stale, { ...(ip ? inspectDrawOpts : {}), noPictures })
      .then((drawn) => {
        const busy = sheet.querySelector(`.${CLS}-busy-card`);
        busy?.remove();
        slot.classList.toggle('mj-drawn', !!busy && !!drawn);
        if (!drawn) {
          slot.remove();
          return null;
        }
        const nowHash = (inspectedView() && inspectedPreview(false)?.hash) || outHash();
        const shows = getCurrent() === d && settings.view === 'one' && settings.current === v.id && settings.dark === dark && picturesOff() === noPictures && nowHash === hash;
        const live = visibleSlot();
        const liveFrame = shows && live && live !== slot && live.dataset.base === base ? frameOf(live) : null;
        const kept = !!liveFrame && updateInPlace(liveFrame, drawn.frame);
        if (kept) {
          cache.release(live!);
          editedSlots.delete(live!);
          slot.remove();
          liveFrame!.style.height = `${WINDOW[v.device]}px`;
          grow(liveFrame!);
        }
        const now = kept ? live! : slot;
        if (ip) (slotIndex.set(now, ip.index), slotHtml.set(now, ip.html));
        const sum = summarize(drawn.findings);
        const entry = {
          kind: 'emulated' as const,
          key,
          fileId: fid,
          clientId: v.id,
          dark,
          slot: now,
          frame: kept ? liveFrame : drawn.frame,
          findings: drawn.findings,
          summary: sum,
          usedAt: 0,
        };
        cache.set(entry);
        cache.invalidateFile(fid, hash);
        setSummary(key, sum, drawn.findings);
        if (shows) showSlot(now);
        else if (slot.hidden === false) {
          fitSlot(slot);
          syncInspector();
        }
        return entry;
      })
      .catch((err) => {
        sheet.querySelector(`.${CLS}-busy-card`)?.remove();
        if (!stale()) setSummary(key, failed(err instanceof Error ? err.message : String(err)));
        return null;
      });
    cache.trackInflight(key, job);
  };

  const realKey = (fileId: string, clientId: string, dark: boolean) => `${fileId}|${clientId}|${dark ? 'd' : 'l'}`;
  const realBusy = new Map<string, AbortController | null>();
  const realSums = new Map<string, SummaryInfo>();

  const realState = (clientId: string) => {
    const current = getCurrent();
    if (!current) return null;
    const k = realKey(viewId(current), clientId, settings.dark);
    const have = reals.get(k);
    const sum = realSums.get(k);
    if (!sum) return null;
    if (have && have.hash !== outHash() && !realBusy.has(k)) {
      return {
        summary: {
          ...sum,
          level: 'warn' as const,
          html: 'Outdated · Re-render to update',
          text: 'Outdated · Re-render to update',
          title: 'Rendered before your last edits. Press Re-render to render the current output.',
        },
      };
    }
    return { summary: sum };
  };

  const startReal = (
    d: Doc,
    v: ClientVariant,
    real: { mode: RealMode; backend: RealBackend },
    fresh: boolean,
    onShown: (slot: HTMLElement) => void,
    onSettled?: () => void,
  ) => {
    const dark = settings.dark;
    const k = realKey(viewId(d), v.id, dark);
    const html = previewHtml();
    const hash = outHash();
    cancelPrefetch();
    realBusy.get(k)?.abort();
    const ac = typeof AbortController === 'function' ? new AbortController() : null;
    realBusy.set(k, ac);
    realSums.set(k, rendering(real.mode));
    paintStatus();
    paintClients();
    const slot = reals.get(k)?.slot ?? oneSlot(v).slot;
    slot.dataset.base = `real|${k}`;
    const sheet = slot.querySelector('.mjcp-sheet') as HTMLElement;
    const stale = () => isClosed() || realBusy.get(k) !== ac;
    slot.querySelector('.mjcp-notice')?.remove();
    (async () => {
      const r = await requestRealOutlook(await payloadOf(html), { mode: real.mode, backend: real.backend, width: v.width, dark, fresh }, ac?.signal);
      if (!getOlStatus()?.online) void checkWorker();
      if (stale()) return URL.revokeObjectURL(r.url);
      const s = await showRender(sheet, r, v.width, stale);
      if (!s) return URL.revokeObjectURL(r.url);
      const old = reals.get(k);
      if (old && old.render.url !== r.url) URL.revokeObjectURL(old.render.url);
      reals.set(k, { hash, render: r, slot });
      const line = realStatusLine({ ...r, backend: real.backend });
      realSums.set(k, { level: line.level, changes: 0, issues: 0, html: esc(line.text), text: line.text, title: line.title });
      findingsBy.set(k, realFindings(v, dark));
      onShown(slot);
      schedulePrefetch();
    })()
      .catch((err) => {
        if (isAbort(err) || stale()) return;
        const offline = err instanceof OutlookOfflineError;
        realSums.set(k, failed(offline ? 'The Outlook worker isn’t running on this PC (see Windows in the list of inboxes)' : err instanceof Error ? err.message : String(err)));
        sheet.querySelector(`.${CLS}-busy-card`)?.remove();
        if (offline) {
          slot.prepend(offlineNotice('The Outlook worker isn’t running on this PC.', () => pickClient('outlook'), 'Use emulated', 'worker', () => openEmulators('outlookWorker')));
          markWorkerOffline();
        }
      })
      .finally(() => {
        if (realBusy.get(k) === ac) realBusy.delete(k);
        if (!isClosed()) {
          paintStatus();
          paintClients();
        }
        onSettled?.();
      });
    return slot;
  };

  const renderOneReal = (d: Doc, v: ClientVariant, real: { mode: RealMode; backend: RealBackend }, fresh: boolean) => {
    fresh = takeFresh(viewId(d), v.id) || fresh;
    const k = realKey(viewId(d), v.id, settings.dark);
    const have = reals.get(k);
    if (have && !fresh) {
      showSlot(have.slot);
      paintStatus();
      schedulePrefetch();
      return;
    }
    if (realBusy.has(k) && !fresh) {
      const pending = (Array.from(slotsHost.children) as HTMLElement[]).find((c) => c.dataset.base === `real|${k}`);
      showSlot(pending || null);
      return;
    }
    const slot = startReal(d, v, real, fresh, (s) => {
      if (getCurrent() === d && settings.view === 'one' && settings.current === v.id) showSlot(s);
    });
    if (!have) {
      const sheet = slot.querySelector('.mjcp-sheet') as HTMLElement;
      if (!sheet.querySelector('.mjcp-layer')) sheet.append(h('div', `${CLS}-busy-card`, `<span class="${CLS}-dot-ring"></span><span>${esc(rendering(real.mode).text)}</span>`));
      const clear: MutationObserver = new MutationObserver(() => sheet.querySelector('.mjcp-layer:not(.is-pending)') && (sheet.querySelector(`.${CLS}-busy-card`)?.remove(), clear.disconnect()));
      clear.observe(sheet, { childList: true, subtree: true });
    }
    showSlot(slot);
  };

  const renderAll = (d: Doc, fresh: boolean) => {
    const html = previewHtml();
    const hash = outHash();
    const fid = viewId(d);
    const ids = shownIds();
    const noPictures = picturesOff();
    const clientKey = `all:${ids.join(',')}`;
    const key = renderCacheKey(fid, hash, clientKey, settings.dark, noPictures);
    const base = `${d.id}|${clientKey}|${settings.dark}|${noPictures}`;
    if (fresh) cache.delete(key);
    const hit = cache.get(key);
    if (hit && hit.kind === 'emulated') {
      latest.set(base, key);
      showSlot(hit.slot);
      return;
    }
    latest.set(base, key);
    const dark = settings.dark;
    const slot = h('div', `${CLS}-slot`);
    slot.dataset.kind = 'all';
    slot.dataset.base = base;
    const grid = h('div', `${CLS}-grid`);
    slot.append(grid);
    slot.hidden = true;
    slotsHost.append(slot);
    const stale = () => isClosed() || !slot.isConnected;
    const preview = previewAssets(html);
    const queue = arrange(VARIANTS).filter((v) => ids.includes(v.id)).map((v) => {
      const card = btn(`${CLS}-card`, '', `Open ${v.name}`, () => {
        settings.current = v.id;
        setView('one');
      });
      setContext(card, () => [
        titled(v.short, 'inbox'),
        { label: `Open ${v.short}`, icon: 'eye', run: () => card.click() },
        { label: 'Leave out of All', icon: 'close', disabled: shownIds().length < 2, run: () => ui.act.client(v.id) },
      ]);
      const head = h('span', `${CLS}-card-head`);
      const name = h('span', `${CLS}-card-name`, clientIcon(v, `${CLS}-cicon`));
      name.append(document.createTextNode(dark && !REAL_IDS[v.id] && (!v.dark || v.simulated) ? `${v.short} · ${darkWord(v).toLowerCase()}` : v.short));
      const meta = h('span', `${CLS}-card-meta`, 'Waiting…');
      head.append(name, meta);
      const well = h('span', `${CLS}-card-well`);
      well.style.width = `${Math.round(v.width * GRID_SCALE)}px`;
      card.append(head, well);
      grid.append(card);
      const showSum = (sum: SummaryInfo) => {
        meta.textContent = sum.text;
        meta.title = sum.title;
        meta.dataset.level = sum.level;
        if (!REAL_IDS[v.id]) summaries.set(renderCacheKey(fid, hash, v.id, dark, noPictures), sum);
        if (getCurrent() === d) paintClients();
      };
      return async () => {
        if (stale()) return;
        const real = REAL_IDS[v.id];
        if (real) {
          const k = realKey(fid, v.id, dark);
          const copy = (src: RealRender) => {
            well.innerHTML = '';
            const img = h('img', 'mjcp-img');
            img.src = src.url;
            img.alt = v.name;
            img.style.width = '100%';
            well.append(img);
          };
          const have = reals.get(k);
          const again = takeFresh(fid, v.id) || fresh;
          if (have && !again) {
            copy(have.render);
            showSum(realState(v.id)?.summary || realSums.get(k)!);
            return;
          }
          showSum(rendering(real.mode));
          startReal(d, v, real, again, () => undefined, () => {
            if (stale()) return;
            const now = reals.get(k);
            now && copy(now.render);
            const sum = realSums.get(k);
            sum && showSum(sum);
          });
          return;
        }
        showSum(DRAWING);
        try {
          const drawn = await drawInto(well, preview, v, dark, stale, { noPictures });
          if (!drawn) return;
          (well.querySelector('.mjcp-layer') as HTMLElement).style.transform = `scale(${GRID_SCALE})`;
          well.style.height = `${Math.max(100, Math.round((drawn.frame?.offsetHeight || 0) * GRID_SCALE))}px`;
          findingsBy.set(renderCacheKey(fid, hash, v.id, dark, noPictures), drawn.findings);
          showSum(summarize(drawn.findings));
        } catch (err) {
          !stale() && showSum(failed(err instanceof Error ? err.message : String(err)));
        }
      };
    });
    cache.set({ kind: 'emulated', key, fileId: fid, clientId: clientKey, dark, slot, frame: null, findings: realFindings(VARIANTS[0], dark), summary: DRAWING, usedAt: 0 });
    cache.invalidateFile(fid, hash);
    showSlot(slot);
    const work = async () => {
      while (queue.length && !stale()) await queue.shift()!();
    };
    for (let i = 0; i < GRID_CONCURRENCY; i++) void work();
  };

  const paintEmpty = () => {
    if (getCurrent() && getRun()) ui.opening = false;
    ui.empty = !getCurrent() && !ui.opening;
    slotsHost.hidden = !getCurrent() || ui.opening;
  };

  const renderPreview = (fresh = false) => {
    const d = getCurrent();
    if (autoDraft(d)) return dataChanged();
    paintEmpty();
    if (!d || !getRun()) {
      if (!d) showSlot(null);
      paintStatus();
      return;
    }
    if (settings.view === 'all') renderAll(d, fresh);
    else {
      const v = variantOf(settings.current)!;
      const real = REAL_IDS[v.id];
      real ? renderOneReal(d, v, real, fresh) : renderOneEmulated(d, v, fresh);
    }
    paintStatus();
  };

  return {
    realKey,
    realBusy,
    realSums,
    realState,
    oneSlot,
    paintEmpty,
    renderPreview,
    measurePicked,
    setMeasurePick: (pick: { el: Element; id: string | null } | null) => {
      measurePick = pick;
    },
    repaintMeasure: () => measureTools.repaint(),
    measureTarget,
    revealElement,
    dispose: () => {
      offMenu();
      measureTools.dispose();
      realBusy.forEach((ac) => ac?.abort());
    },
  };
}
