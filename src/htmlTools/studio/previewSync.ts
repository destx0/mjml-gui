/**
 * Studio code ↔ preview scroll sync, element jump flash, and CSS selector hover matching.
 */
import { CodePaneHandle } from '../../codeEditor/codePane';
import { classAt, cssIndex, queryable, selectorAt } from '../../codeEditor/cssClasses';
import { EL_PATH_ATTR, SourceIndex, tagSourceForPreview } from '../devtools/sourceTag';
import { lineIndex } from '../../codeEditor/outline';
import { setCssMatcher } from '../../codeEditor/htmlLanguage';
import { CLS, Doc, Prefs, h } from './types';

export interface PreviewSyncDeps {
  stage: HTMLElement;
  code: CodePaneHandle;
  prefs: Prefs;
  syncing: () => boolean;
  getPane: () => 'doc' | 'xml' | 'derived' | 'case' | 'cidmap';
  getCurrent: () => Doc | null;
  visibleSlot: () => HTMLElement | null;
  slotIndex: WeakMap<HTMLElement, SourceIndex>;
}

/** Longest run of anchors whose places never go back (lines already rising): outliers left out. */
function risingRun(list: Array<{ line: number; y: number }>) {
  const tails: number[] = [];
  const prev = new Array<number>(list.length).fill(-1);
  list.forEach((a, i) => {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[tails[mid]].y <= a.y) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) prev[i] = tails[lo - 1];
    tails[lo] = i;
  });
  const out: Array<{ line: number; y: number }> = [];
  for (let i = tails.length ? tails[tails.length - 1] : -1; i >= 0; i = prev[i]) out.push(list[i]);
  return out.reverse();
}

function lerp(list: Array<{ line: number; y: number }>, v: number, from: 'line' | 'y', to: 'line' | 'y') {
  if (!list.length) return null;
  if (v <= list[0][from]) return list[0][to] - (from === 'line' ? 0 : list[0][from] - v) * (to === 'line' ? 0 : 1);
  for (let i = 1; i < list.length; i++) {
    const a = list[i - 1];
    const b = list[i];
    if (v < b[from]) return a[to] + ((b[to] - a[to]) * (v - a[from])) / (b[from] - a[from] || 1);
  }
  return list[list.length - 1][to];
}

export function createPreviewSync(deps: PreviewSyncDeps) {
  const { stage, code, prefs, syncing, getPane, getCurrent, visibleSlot, slotIndex } = deps;

  let anchors: { slot: HTMLElement; index: SourceIndex; key: string; byLine: Array<{ line: number; y: number }>; byY: Array<{ line: number; y: number }> } | null = null;
  const syncFrame = () => {
    const slot = visibleSlot();
    const index = slot ? slotIndex.get(slot) : undefined;
    const frame = slot?.querySelector('.mjcp-layer:not(.is-pending) iframe:not([data-baseline])') as HTMLIFrameElement | null;
    const doc = frame?.contentDocument;
    return slot && index && frame && doc?.body ? { slot, index, frame, doc } : null;
  };

  const frameBox = (frame: HTMLIFrameElement) => {
    const fr = frame.getBoundingClientRect();
    const sr = stage.getBoundingClientRect();
    const scale = frame.offsetHeight ? fr.height / frame.offsetHeight : 1;
    return { top: fr.top - sr.top + stage.scrollTop, scale };
  };

  const anchorsNow = () => {
    const f = syncFrame();
    if (!f) return null;
    const box = frameBox(f.frame);
    const key = `${f.doc.documentElement.scrollHeight}|${f.frame.offsetWidth}|${box.scale.toFixed(4)}|${Math.round(box.top)}|${f.index.tags.length}`;
    if (anchors && anchors.slot === f.slot && anchors.index === f.index && anchors.key === key) return anchors;
    const first = new Map<string, Element>();
    f.doc.querySelectorAll(`[${EL_PATH_ATTR}]`).forEach((el) => {
      const id = el.getAttribute(EL_PATH_ATTR)!;
      if (!first.has(id)) first.set(id, el);
    });
    const lineOf = lineIndex(f.index.source);
    const all: Array<{ line: number; y: number }> = [];
    for (const rec of f.index.tags) {
      const el = first.get(rec.id);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      all.push({ line: rec.line, y: box.top + r.top * box.scale });
      if (rec.closeStart !== undefined) all.push({ line: lineOf(rec.closeStart) + 0.5, y: box.top + r.bottom * box.scale });
    }
    all.sort((a, b) => a.line - b.line || a.y - b.y);
    const byLine = risingRun(all.filter((a, i) => i === 0 || a.line !== all[i - 1].line));
    const byY = byLine.filter((a, i) => i === 0 || a.y > byLine[i - 1].y);
    anchors = { slot: f.slot, index: f.index, key, byLine, byY };
    return anchors;
  };

  let driver: 'code' | 'preview' | null = null;
  let driverUntil = 0;
  const drive = (who: 'code' | 'preview') => {
    driver = who;
    driverUntil = performance.now() + 160;
  };
  const following = (who: 'code' | 'preview') => driver !== null && driver !== who && performance.now() < driverUntil;

  const SYNC_PAD = 14;
  let syncRaf = 0;

  const onCodeScroll = () => {
    if (!syncing() || following('code') || getPane() !== 'doc') return;
    drive('code');
    cancelAnimationFrame(syncRaf);
    syncRaf = requestAnimationFrame(() => {
      const a = anchorsNow();
      const top = code.getTopLine();
      if (!a || !top) return;
      const y = lerp(a.byLine, top, 'line', 'y');
      if (y === null) return;
      drive('code');
      stage.scrollTop = Math.max(0, y - SYNC_PAD);
    });
  };

  stage.addEventListener(
    'scroll',
    () => {
      if (!syncing() || following('preview') || getPane() !== 'doc' || !prefs.left) return;
      drive('preview');
      cancelAnimationFrame(syncRaf);
      syncRaf = requestAnimationFrame(() => {
        const a = anchorsNow();
        if (!a) return;
        const line = lerp(a.byY, stage.scrollTop + SYNC_PAD, 'y', 'line');
        if (line === null) return;
        drive('preview');
        code.setTopLine(Math.max(1, line));
      });
    },
    { passive: true },
  );

  const jumpPreviewTo = (offset: number) => {
    const f = syncFrame();
    if (!f) return;
    let rec: (typeof f.index.tags)[number] | null = null;
    for (const t of f.index.tags) {
      const end = t.closeEnd ?? t.openEnd;
      if (t.openStart <= offset && offset < end && (!rec || t.openStart >= rec.openStart)) rec = t;
    }
    if (!rec) return;
    const el = f.doc.querySelector(`[${EL_PATH_ATTR}="${rec.id}"]`);
    if (!el) return;
    const box = frameBox(f.frame);
    const r = el.getBoundingClientRect();
    drive('code');
    stage.scrollTop = Math.max(0, box.top + r.top * box.scale - 40);
    const fr = f.frame.getBoundingClientRect();
    const sr = stage.getBoundingClientRect();
    const flash = h('div', `${CLS}-flash`);
    Object.assign(flash.style, {
      left: `${fr.left - sr.left + stage.scrollLeft + r.left * box.scale}px`,
      top: `${box.top + r.top * box.scale}px`,
      width: `${r.width * box.scale}px`,
      height: `${Math.max(4, r.height * box.scale)}px`,
    });
    stage.append(flash);
    window.setTimeout(() => flash.remove(), 1400);
  };

  /* ---------- CSS selector hover highlights ---------- */

  let srcDom: { text: string; doc: Document } | null = null;
  const sourceDom = () => {
    const text = getPane() === 'doc' ? getCurrent()?.text : null;
    if (text == null) return null;
    if (srcDom?.text !== text) srcDom = { text, doc: new DOMParser().parseFromString(tagSourceForPreview(text).taggedHtml, 'text/html') };
    return srcDom.doc;
  };

  const matchesOf = (query: string) => {
    const doc = sourceDom();
    if (!doc) return null;
    let src: Element[];
    try {
      src = Array.from(doc.querySelectorAll(query));
    } catch {
      return null;
    }
    const f = syncFrame();
    if (!f) return { count: src.length, where: 'source' as const, els: [] as Element[], f: null };
    const ids = new Set(src.map((e) => e.getAttribute(EL_PATH_ATTR)).filter(Boolean));
    const els = ids.size ? Array.from(f.doc.querySelectorAll(`[${EL_PATH_ATTR}]`)).filter((e) => ids.has(e.getAttribute(EL_PATH_ATTR)!)) : [];
    return { count: els.length, where: 'preview' as const, els, f };
  };

  setCssMatcher((query) => {
    const m = matchesOf(query);
    return m && { count: m.count, where: m.where };
  });

  const matchLayer = h('div', `${CLS}-matches`);
  let matchKey: string | null = null;
  const clearMatches = () => {
    matchKey = null;
    matchLayer.replaceChildren();
    matchLayer.remove();
  };

  let hoverRaf = 0;
  const onCodeHover = (offset: number | null) => {
    cancelAnimationFrame(hoverRaf);
    hoverRaf = requestAnimationFrame(() => {
      const text = getPane() === 'doc' ? getCurrent()?.text : null;
      let query: string | null = null;
      if (offset !== null && text) {
        const idx = cssIndex(text);
        const hit = selectorAt(idx, offset);
        if (hit) query = queryable(hit.part.text)?.query ?? null;
        else {
          const c = classAt(idx, offset);
          if (c?.where === 'attr') query = `.${CSS.escape(c.name)}`;
        }
      }
      if (query === matchKey) return;
      clearMatches();
      if (!query) return;
      matchKey = query;
      const m = matchesOf(query);
      if (!m?.f || !m.els.length) return;
      const box = frameBox(m.f.frame);
      const fr = m.f.frame.getBoundingClientRect();
      const sr = stage.getBoundingClientRect();
      const left0 = fr.left - sr.left + stage.scrollLeft;
      for (const el of m.els.slice(0, 400)) {
        const r = el.getBoundingClientRect();
        if (!r.width && !r.height) continue;
        const o = h('div', `${CLS}-match`);
        Object.assign(o.style, {
          left: `${left0 + r.left * box.scale}px`,
          top: `${box.top + r.top * box.scale}px`,
          width: `${Math.max(2, r.width * box.scale)}px`,
          height: `${Math.max(2, r.height * box.scale)}px`,
        });
        matchLayer.append(o);
      }
      stage.append(matchLayer);
    });
  };

  return {
    onCodeScroll,
    jumpPreviewTo,
    onCodeHover,
    clearMatches,
    dispose: () => {
      cancelAnimationFrame(syncRaf);
      cancelAnimationFrame(hoverRaf);
      clearMatches();
      setCssMatcher(null);
    },
  };
}
