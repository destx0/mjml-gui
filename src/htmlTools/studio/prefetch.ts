/**
 * Studio real-render re-render queue and background Word prefetcher
 * (pre-renders adjacent cases and neighbour files while the worker is idle).
 */
import { ClientVariant } from '../../clientPreview/clients';
import { Findings } from '../../clientPreview/draw';
import {
  OutlookStatus,
  RealRender,
  realFindings,
  realStatusLine,
  requestRealOutlook,
  showRender,
} from '../../clientPreview/realOutlook';
import { esc, plural } from '../../core/dom';
import { InlinePart } from '../../exportImages';
import { appPreferences } from '../../settings/preferences';
import type { IncludeFiles } from '../../templating/includes';
import { VELOCITY_SYNTAX_RE } from '../../templating/velocity';
import { DataSet, renderCase } from '../../testData/dataSet';
import { SummaryInfo, hashString } from '../renderCache';
import { ToolsRunner, createToolsRunner } from '../runner';
import { PageSettings } from '../store';
import { ToolRun } from '../toolsInfo';
import { Doc, DocData, REAL_IDS, variantOf } from './types';

export interface PrefetchDeps {
  settings: PageSettings;
  isClosed: () => boolean;
  getDocs: () => Doc[];
  getCurrent: () => Doc | null;
  getOlStatus: () => OutlookStatus | null;
  selectDoc: (d: Doc) => void;
  readDoc: (d: Doc) => Promise<void>;
  /** What a file's `#parse` brings in. */
  filesFor: (d: Doc) => IncludeFiles;
  toolsKey: () => string;
  runs: Map<string, { key: string; run: ToolRun }>;
  dataOf: (d: Doc | null) => DocData | null;
  setOf: (d: Doc | null) => DataSet | null;
  caseShown: () => boolean;
  shownIds: () => string[];
  realKey: (fid: string, clientId: string, dark: boolean) => string;
  reals: Map<string, { hash: string; render: RealRender; slot: HTMLElement }>;
  realBusy: Map<string, AbortController | null>;
  realSums: Map<string, SummaryInfo>;
  findingsBy: Map<string, Findings>;
  oneSlot: (v: ClientVariant) => { slot: HTMLElement };
  payloadOf: (html: string) => Promise<{ html: string; inline: InlinePart[] }>;
  renderPreview: (fresh?: boolean) => void;
  say: (msg: string, level?: '' | 'ok' | 'error') => void;
}

const PREFETCH_DELAY = 1200;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createPrefetcher(deps: PrefetchDeps) {
  const {
    settings,
    isClosed,
    getDocs,
    getCurrent,
    getOlStatus,
    selectDoc,
    readDoc,
    filesFor,
    toolsKey,
    runs,
    dataOf,
    setOf,
    caseShown,
    shownIds,
    realKey,
    reals,
    realBusy,
    realSums,
    findingsBy,
    oneSlot,
    payloadOf,
    renderPreview,
    say,
  } = deps;

  const freshPending = new Set<string>();
  const takeFresh = (fid: string, clientId: string) => freshPending.delete(`${fid}|${clientId}`);
  const pendingFor = (d: Doc) => Array.from(freshPending).filter((k) => k.startsWith(`${d.id}~`));
  let freshTotal = 0;

  let bgRunner: ToolsRunner | null = null;
  let prefetchGen = 0;
  let prefetchTimer = 0;
  let prefetchAc: AbortController | null = null;

  function cancelPrefetch() {
    prefetchGen++;
    clearTimeout(prefetchTimer);
    prefetchAc?.abort();
    prefetchAc = null;
  }

  function schedulePrefetch() {
    cancelPrefetch();
    if (isClosed() || !getOlStatus()?.online || !appPreferences.get().studioPrefetchNeighbours) return;
    const gen = prefetchGen;
    prefetchTimer = window.setTimeout(() => void runPrefetch(gen).catch(() => undefined), PREFETCH_DELAY);
  }

  const outputFor = async (d: Doc): Promise<string | null> => {
    if (d.text === null) await readDoc(d);
    if (d.text === null || !d.text.trim()) return null;
    const key = `${hashString(d.text)}|${toolsKey()}`;
    const hit = runs.get(d.id);
    if (hit && hit.key === key) return hit.run.html;
    bgRunner ||= createToolsRunner({ background: true });
    const r = await bgRunner.run(d.text, settings.tools, settings.chars);
    if (!r) return null;
    runs.set(d.id, { key, run: r });
    return r.html;
  };

  const viewFor = (d: Doc, out: string, caseIdx: number | null): { id: string; html: string } | null => {
    const dd = dataOf(d);
    const set = setOf(d);
    if (!(set && dd?.on && out && VELOCITY_SYNTAX_RE.test(out))) return caseIdx === null ? { id: d.id, html: out } : null;
    const i = caseIdx ?? dd.active ?? 0;
    if (i < 0 || i >= set.cases.length) return null;
    try {
      return { id: `${d.id}~${i}`, html: renderCase(out, set.cases[i], dd.prelude ?? '', filesFor(d)) };
    } catch {
      return null;
    }
  };

  const prefetchTargets = (): Array<{ d: Doc; caseIdx: number | null }> => {
    const d = getCurrent();
    if (!d) return [];
    const out: Array<{ d: Doc; caseIdx: number | null }> = [];
    const set = setOf(d);
    const dd = dataOf(d);
    if (set && dd && caseShown()) {
      const a = dd.active ?? 0;
      const waiting = new Set(pendingFor(d).map((k) => Number(k.slice(d.id.length + 1).split('|')[0])));
      for (let n = 1; n < set.cases.length; n++) {
        const i = (a + n) % set.cases.length;
        if (waiting.has(i)) out.push({ d, caseIdx: i });
      }
      for (const i of [a + 1, a - 1, a + 2]) if (i >= 0 && i < set.cases.length) out.push({ d, caseIdx: i });
    }
    const docs = getDocs();
    const at = docs.indexOf(d);
    for (const j of [at + 1, at - 1]) if (j >= 0 && docs[j]) out.push({ d: docs[j], caseIdx: null });
    return out;
  };

  const prefetchClients = () =>
    (settings.view === 'one' ? [settings.current] : shownIds())
      .map((id) => variantOf(id))
      .filter((v): v is ClientVariant => !!v && REAL_IDS[v.id]?.mode === 'word');

  async function runPrefetch(gen: number) {
    const live = () => gen === prefetchGen && !isClosed();
    const clients = prefetchClients();
    if (!clients.length) return;
    const dark = settings.dark;
    for (const t of prefetchTargets()) {
      for (const v of clients) {
        while (live() && realBusy.size) await pause(400);
        if (!live()) return;
        const out = await outputFor(t.d);
        if (!live()) return;
        if (!out) continue;
        const view = viewFor(t.d, out, t.caseIdx);
        if (!view) continue;
        const k = realKey(view.id, v.id, dark);
        const hash = hashString(view.html);
        const pk = `${view.id}|${v.id}`;
        const again = freshPending.has(pk);
        if ((!again && reals.get(k)?.hash === hash) || realBusy.has(k)) continue;
        const real = REAL_IDS[v.id];
        const ac = new AbortController();
        prefetchAc = ac;
        let r: RealRender;
        try {
          r = await requestRealOutlook(
            await payloadOf(view.html),
            { mode: real.mode, backend: real.backend, width: v.width, dark, fresh: again },
            ac.signal,
          );
        } catch {
          return;
        } finally {
          if (prefetchAc === ac) prefetchAc = null;
        }
        if (!live() || realBusy.has(k)) return URL.revokeObjectURL(r.url);
        const old = reals.get(k);
        const slot = old?.slot ?? oneSlot(v).slot;
        slot.dataset.base = `real|${k}`;
        const shown = await showRender(slot.querySelector('.mjcp-sheet') as HTMLElement, r, v.width, () => isClosed());
        if (!shown) return URL.revokeObjectURL(r.url);
        if (old && old.render.url !== r.url) URL.revokeObjectURL(old.render.url);
        reals.set(k, { hash, render: r, slot });
        const line = realStatusLine({ ...r, backend: real.backend });
        realSums.set(k, {
          level: line.level,
          changes: 0,
          issues: 0,
          html: esc(line.text),
          text: line.text,
          title: `${line.title} Rendered ahead, in the background.`,
        });
        findingsBy.set(k, realFindings(v, dark));
        if (again && freshPending.delete(pk) && freshTotal) {
          const left = new Set(pendingFor(t.d).filter((x) => REAL_IDS[x.split('|')[1]]?.mode === 'word').map((x) => x.split('|')[0])).size;
          if (left) say(`Re-rendering cases in the background · ${freshTotal - left}/${freshTotal}`);
          else {
            say(`${plural(freshTotal, 'other case')} rendered again`, 'ok');
            freshTotal = 0;
          }
        }
        await pause(250);
      }
    }
  }

  function rerenderAll(d: Doc | null) {
    if (!d) return;
    if (d !== getCurrent()) selectDoc(d);
    if (getCurrent() !== d) return;
    const set = setOf(d);
    const dd = dataOf(d);
    pendingFor(d).forEach((k) => freshPending.delete(k));
    freshTotal = 0;
    if (set && dd && caseShown() && set.cases.length > 1) {
      const realIds = (settings.view === 'one' ? [settings.current] : shownIds()).filter((id) => REAL_IDS[id]);
      set.cases.forEach((_, i) => i !== dd.active && realIds.forEach((id) => freshPending.add(`${d.id}~${i}|${id}`)));
      if (realIds.length) {
        freshTotal = set.cases.length - 1;
        const word = realIds.some((id) => REAL_IDS[id].mode === 'word');
        say(
          word
            ? `Re-rendering this case, then the other ${plural(freshTotal, 'case')} in the background`
            : `Re-rendering this case; the other ${plural(freshTotal, 'case')} render again when you open them`,
        );
      }
    }
    renderPreview(true);
  }

  return {
    takeFresh,
    rerenderAll,
    cancelPrefetch,
    schedulePrefetch,
    outputFor,
    dispose: () => {
      cancelPrefetch();
      bgRunner?.dispose();
    },
  };
}
