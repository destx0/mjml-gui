/**
 * Email checker: a full-screen page for any email HTML (not just the open
 * design). Drop or add .html files, run Inline CSS / Remove unused CSS /
 * Minify on them, preview the result as each email client draws it (one at a
 * time, or all ticked clients side by side), then copy, download or send it.
 *
 *   files + tools   | preview | clients
 *   size            |         |
 *   Send · ⧉ · ⤓     |         |
 *
 * No footer: the output (size, Send, Copy, Download) sits at the foot of the
 * files rail. Send opens a small popup above it with To and the button that
 * sends.
 *
 * Classic Outlook comes four ways: emulated (the model, instant), two real
 * renders by the mahMail worker on this Windows PC (Word and Outlook itself),
 * and Outlook running under Wine on the mahMail server (no PC needed). The
 * clients rail ends with the worker's and the Wine farm's status, each with a
 * Check button. Neither is asked until you check, or open or tick its render.
 */
import type { Editor } from 'grapesjs';
import { uiIcon } from '../icons';
import { CLIENT_GROUPS, CLIENT_VARIANTS, ClientVariant, DEFAULT_VARIANT } from '../clientPreview/clients';
import { Drawn, drawEmail } from '../clientPreview/draw';
import { Models, loadModels } from '../clientPreview/models';
import { ensureClientPreviewStyles, fitScale } from '../clientPreview/ui';
import {
  OutlookOfflineError,
  OutlookStatus,
  RealBackend,
  RealMode,
  RealRender,
  WORKER_DOWNLOAD,
  WineStatus,
  WineUnavailableError,
  fetchOutlookStatus,
  fetchWineStatus,
  htmlPayload,
  isAbort,
  offlineNotice,
  realStatusLine,
  requestRealOutlook,
  showRender,
  wineSummary,
  workerSummary,
} from '../clientPreview/realOutlook';
import { downloadFile } from '../exportFiles';
import { brandBar } from '../workspace/ui/appMenu';
import { resolveAssets } from '../library/context';
import { plainText } from '../production';
import { parseTyped } from '../sendPanel';
import { isEmail, lastRecipients, postSend, recentRecipients, rememberRecipients, sendStatus } from '../sendTest';
import { HtmlFile, PageSettings, clearFiles, deleteFile, isHtmlFile, loadFiles, loadSettings, saveFile, saveSettings } from './store';
import { clearAllButton, clearAllCss } from './clearAll';
import { EXAMPLE_EMAIL, EXAMPLE_NAME } from './example';
import { TOOLS, ToolRun, bytesOf, deltaText, runTools, titleOf } from './tools';

export const cmdHtmlTools = 'mah-html-tools';
/** `(open: boolean)`: for the address bar. */
export const evHtmlTools = 'mah:html-tools';

const CLS = 'mht';
/** Gmail clips messages over this. */
const CLIP_BYTES = 102 * 1024;
/** Show all: every client at one scale, so widths compare honestly. */
const GRID_SCALE = 0.3;
/** Height of each Show all preview window. */
const WELL_HEIGHT = 340;
const GRID_CONCURRENCY = 2;
/** While Word or Outlook is picked, the worker's status is asked again this often. */
const WORKER_POLL_MS = 15e3;

/**
 * Classic Outlook here: the emulator (the model), real renders by the Windows
 * worker, and Outlook under Wine on the server, as list entries of their own.
 */
const REAL_IDS: Record<string, { mode: RealMode; backend: RealBackend }> = {
  'outlook.word': { mode: 'word', backend: 'worker' },
  'outlook.real': { mode: 'outlook', backend: 'worker' },
  'outlook.wine': { mode: 'outlook', backend: 'wine' },
};
const PAGE_VARIANTS: ClientVariant[] = CLIENT_VARIANTS.flatMap((v) =>
  v.id !== 'outlook'
    ? [v]
    : [
        { ...v, name: 'Classic Outlook (emulated)', short: 'Classic (emulated)' },
        { ...v, id: 'outlook.word', name: 'Classic Outlook (Windows · Word)', short: 'Classic (Windows · Word)' },
        { ...v, id: 'outlook.real', name: 'Classic Outlook (Windows · Outlook)', short: 'Classic (Windows · Outlook)' },
        { ...v, id: 'outlook.wine', name: 'Classic Outlook (Linux · Wine)', short: 'Classic (Linux · Wine)' },
      ],
);
const pageVariant = (id: string) => PAGE_VARIANTS.find((v) => v.id === id);
/** Show all, as it starts: every emulated client. Real renders are ticked by hand (they ask the worker or the server). */
const DEFAULT_SHOWN = PAGE_VARIANTS.filter((v) => !REAL_IDS[v.id]).map((v) => v.id);
/** The client's tooltip line. */
const variantTitle = (v: ClientVariant) =>
  REAL_IDS[v.id]?.backend === 'wine'
    ? `${v.name}, ${v.width}px · drawn by Classic Outlook running under Wine on the mahMail server (no Windows PC needed)`
    : REAL_IDS[v.id]
    ? `${v.name}, ${v.width}px · drawn by ${REAL_IDS[v.id].mode === 'word' ? 'Word, Classic Outlook’s HTML engine,' : 'Classic Outlook itself'} on this Windows PC (mahMail worker)`
    : `${v.name}, ${v.width}px${v.dark ? ' · dark mode modeled' : ''}${v.id === 'outlook' ? ' · the model, in this browser' : ''}`;

const esc = (text: string) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** One client's result, as the caption and the list show it. */
interface Summary {
  level: 'busy' | 'ok' | 'warn' | 'error';
  changes: number;
  issues: number;
  /** Caption text (may hold <b> for the problem count). */
  html: string;
  /** Plain text for the list row tooltip. */
  text: string;
  title: string;
}
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const DRAWING: Summary = { level: 'busy', changes: 0, issues: 0, html: 'Drawing…', text: 'Drawing…', title: 'Drawing the email as this client shows it' };
const WAITING: Summary = { ...DRAWING, html: 'Waiting…', text: 'Waiting…' };
const failed = (error: string): Summary => ({ level: 'error', changes: 0, issues: 0, html: 'Couldn’t draw', text: 'Couldn’t draw', title: error });
const rendering = (mode: RealMode, backend: RealBackend): Summary => {
  const text = `Rendering in ${mode === 'word' ? 'Word' : 'Outlook'}${backend === 'wine' ? ' (Wine)' : ''}…`;
  const title = backend === 'wine' ? 'Outlook under Wine on the mahMail server is drawing the email (the first one starts Outlook: allow a few seconds)' : 'The mahMail worker on this PC is drawing the email';
  return { ...DRAWING, html: text, text, title };
};
const realSummary = (r: RealRender): Summary => {
  const line = realStatusLine(r);
  return { level: line.level, changes: 0, issues: 0, html: esc(line.text), text: line.text, title: line.title };
};
function summarize(d: Drawn): Summary {
  const f = d.findings;
  const changes = f.removed.reduce((n, r) => n + r.count, 0);
  const issues = f.diagnostics.length;
  const parts = [changes ? plural(changes, 'change') : 'No changes'];
  issues && parts.push(plural(issues, 'problem'));
  const html = [esc(parts[0]), ...(issues ? [`<b>${esc(parts[1])}</b>`] : [])].join(' · ');
  const lines = [...f.diagnostics.map((x) => x.message), ...f.removed.map((r) => `${r.what.replace(/[-_]/g, ' ')}${r.count > 1 ? ` ×${r.count}` : ''}`)];
  const fonts = f.missing.filter((m) => m.kind !== 'image').map((m) => `Font not available: ${(m as { family: string }).family}`);
  const approx = f.approximate ? ['This client’s model is approximate here: small spacing and line-break differences are expected.'] : [];
  return { level: issues ? 'warn' : 'ok', changes, issues, html, text: parts.join(' · '), title: [...lines.slice(0, 14), ...fonts, ...approx].join('\n') || 'The client shows this email as written' };
}

const kb = (bytes: number) => `${(bytes / 1000).toFixed(bytes < 10000 ? 1 : 0)} KB`;

const PAGE_CSS = `
.${CLS} {
  position: fixed; inset: 0; z-index: 900; display: grid; grid-template-columns: 248px minmax(0, 1fr) 232px; grid-template-rows: minmax(0, 1fr);
  background: var(--mj-bg); color: var(--mj-fg); font: 12px/1.4 var(--mj-font, sans-serif);
}
.${CLS} * { scrollbar-width: thin; scrollbar-color: var(--mj-scroll) transparent; }
.${CLS} ::-webkit-scrollbar { width: 8px; height: 8px; }
.${CLS} ::-webkit-scrollbar-thumb { background: var(--mj-scroll); border-radius: 8px; border: 2px solid transparent; background-clip: padding-box; }
.${CLS} ::-webkit-scrollbar-track { background: transparent; }
.${CLS} ::selection { background: var(--mj-accent-soft-2, var(--mj-accent-soft)); }
.${CLS} button { font: inherit; color: inherit; }
.${CLS} button:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.${CLS}-num { font-variant-numeric: tabular-nums; }

/* Rails */
.${CLS}-side { min-height: 0; overflow: auto; display: flex; flex-direction: column; padding: 12px 10px; background: var(--mj-bg); }
.${CLS}-files { overflow: visible; padding: 0; border-right: 1px solid var(--mj-line); }
.${CLS}-scroll { flex: 1; min-height: 0; overflow: auto; padding: 12px 10px; }
.${CLS}-clients { border-left: 1px solid var(--mj-line); padding-top: 10px; }
.${CLS}-head { display: flex; align-items: center; gap: 4px; min-height: 28px; padding: 0 2px 4px 8px; }
.${CLS}-label { flex: 1; color: var(--mj-fg-2); font-weight: 600; }
.${CLS}-icon { display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px; padding: 0; border: 0; border-radius: 6px; background: none; color: var(--mj-fg-2); cursor: pointer; transition: background .12s, color .12s; }
.${CLS}-icon:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${CLS}-icon[aria-pressed="true"] { background: var(--mj-accent-soft); color: var(--mj-accent); }
.${CLS}-icon svg { width: 15px; height: 15px; }

/* Files */
.${CLS}-files .mjws-brandbar { margin: -4px 0 16px -1px; }
.${CLS} .mjws-brand { font: 500 15.5px/1 var(--mj-font, sans-serif); letter-spacing: -.01em; color: var(--mj-fg); }
.${CLS}-filelist { display: grid; gap: 2px; }
.${CLS}-file { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; column-gap: 4px; min-height: 40px; padding: 5px 4px 5px 8px; border-radius: 7px; color: var(--mj-fg-2); cursor: pointer; transition: background .12s; }
.${CLS}-file:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${CLS}-file:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.${CLS}-file[aria-current="true"] { background: var(--mj-accent-soft); color: var(--mj-fg); }
.${CLS}-file-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.${CLS}-file-meta { grid-column: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--mj-fg-3); font-size: 11px; }
.${CLS}-file-meta em { font-style: normal; color: var(--mj-warn); }
.${CLS}-file .${CLS}-icon { grid-row: 1 / span 2; grid-column: 2; width: 22px; height: 22px; opacity: 0; transition: opacity .12s; }
.${CLS}-file:hover .${CLS}-icon, .${CLS}-file:focus-within .${CLS}-icon { opacity: 1; }
.${CLS}-file .${CLS}-icon svg { width: 12px; height: 12px; }

/* Tools */
.${CLS}-tools { margin-top: 20px; }
.${CLS}-tool { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 32px; padding: 0 8px; border: 0; border-radius: 7px; background: none; color: var(--mj-fg-2); text-align: left; cursor: pointer; transition: background .12s, color .12s; }
.${CLS}-tool:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${CLS}-tool[aria-checked="true"] { color: var(--mj-fg); }
.${CLS}-sw { position: relative; flex: none; width: 26px; height: 16px; border-radius: 8px; background: var(--mj-bg-3, var(--mj-active)); transition: background .16s; }
.${CLS}-sw::after { content: ''; position: absolute; top: 3px; left: 3px; width: 10px; height: 10px; border-radius: 50%; background: var(--mj-fg-3); transition: transform .16s cubic-bezier(.2, .8, .2, 1), background .16s; }
.${CLS}-tool[aria-checked="true"] .${CLS}-sw { background: var(--mj-accent); }
.${CLS}-tool[aria-checked="true"] .${CLS}-sw::after { transform: translateX(10px); background: var(--mj-accent-fg); }
.${CLS}-tool-name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.${CLS}-delta { flex: none; color: var(--mj-fg-3); font-size: 11px; font-variant-numeric: tabular-nums; }

/* Output: size, Send, Copy, Download at the foot of the files rail */
.${CLS}-output { display: grid; gap: 10px; padding: 12px 10px; border-top: 1px solid var(--mj-line); }
.${CLS}-output[hidden] { display: none; }
.${CLS}-size { display: grid; gap: 7px; min-width: 0; padding: 0 8px; }
.${CLS}-size-row { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.${CLS}-size-row b { font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }
.${CLS}-size-row span { color: var(--mj-fg-3); font-size: 11px; }
.${CLS}-meter { height: 3px; border-radius: 2px; background: var(--mj-bg-3, var(--mj-active)); overflow: hidden; }
.${CLS}-meter i { display: block; height: 100%; border-radius: 2px; background: var(--mj-fg-3); transition: width .3s cubic-bezier(.2, .8, .2, 1); }
.${CLS}-meter[data-level="warn"] i { background: var(--mj-warn); }
.${CLS}-meter[data-level="error"] i { background: var(--mj-danger); }
.${CLS}-size[data-level="error"] b { color: var(--mj-danger); }

/* Preview */
.${CLS}-main { position: relative; min-width: 0; min-height: 0; overflow: auto; background: var(--mj-canvas); background-image: radial-gradient(var(--mj-dot) 1px, transparent 1px); background-size: 16px 16px; }
.${CLS}-one { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 18px 24px 64px; }
.${CLS}-doc { width: 100%; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--mj-fg); font-size: 15px; font-weight: 600; letter-spacing: -.01em; }
.${CLS}-all-head { padding: 18px 24px 0; }
.${CLS}-all-head + .${CLS}-all { padding-top: 14px; }
.${CLS}-caption { display: flex; align-items: baseline; gap: 8px; width: 100%; }
.${CLS}-caption-name { font-size: 13px; font-weight: 600; white-space: nowrap; }
.${CLS}-caption-px { color: var(--mj-fg-3); font-variant-numeric: tabular-nums; }
.${CLS}-sum { margin-left: auto; color: var(--mj-fg-3); white-space: nowrap; font-variant-numeric: tabular-nums; cursor: default; }
.${CLS}-sum b { font-weight: 500; color: var(--mj-warn); }
.${CLS}-sum[data-level="error"] { color: var(--mj-danger); }
.${CLS}-sum[data-level="busy"] { animation: ${CLS}-breathe 1.4s ease-in-out infinite; }
@keyframes ${CLS}-breathe { 50% { opacity: .45; } }
@media (prefers-reduced-motion: reduce) { .${CLS}-sum[data-level="busy"] { animation: none; } }

.${CLS}-all { display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--mht-cell), 1fr)); gap: 28px 20px; padding: 18px 24px 64px; }
.${CLS}-card { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 0; border: 0; background: none; text-align: left; cursor: pointer; }
.${CLS} .${CLS}-card:focus-visible { outline: none; }
.${CLS}-card-head { display: flex; align-items: baseline; gap: 8px; min-width: 0; padding: 0 2px; }
.${CLS}-card-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; font-weight: 600; white-space: nowrap; }
.${CLS}-well { display: flex; justify-content: center; height: var(--mht-well); padding: 12px 12px 0; overflow: hidden; border-radius: 10px; background: var(--mj-bg-2); box-shadow: inset 0 0 0 1px var(--mj-line); transition: box-shadow .14s; }
.${CLS}-card:hover .${CLS}-well, .${CLS}-card:focus-visible .${CLS}-well { box-shadow: inset 0 0 0 2px var(--mj-accent); }
.${CLS}-well .mjcp-sheet { display: block; flex: none; margin: 0; border-radius: 3px 3px 0 0; box-shadow: 0 2px 10px rgba(0, 0, 0, .28); }
.${CLS}-well .mjcp-layer { pointer-events: none; }

.${CLS}-empty { position: absolute; inset: 0; display: grid; place-items: center; align-content: center; gap: 10px; padding: 24px; }
.${CLS}-example { display: inline-flex; align-items: center; gap: 7px; height: 30px; padding: 0 12px; border: 0; border-radius: 7px; background: none; color: var(--mj-fg-2); cursor: pointer; transition: background .12s, color .12s; }
.${CLS}-example:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${CLS}-example svg { width: 14px; height: 14px; color: var(--mj-fg-3); }
.${CLS}-example:hover svg { color: var(--mj-accent); }
.${CLS}-drop { display: grid; justify-items: center; gap: 10px; width: min(440px, 100%); padding: 44px 24px; border: 1.5px dashed var(--mj-line-2, var(--mj-line)); border-radius: 14px; background: color-mix(in srgb, var(--mj-bg) 70%, transparent); color: var(--mj-fg-2); text-align: center; cursor: pointer; transition: border-color .14s, color .14s, background .14s; }
.${CLS}-drop:hover, .${CLS}[data-drop] .${CLS}-drop { border-color: var(--mj-accent); background: var(--mj-accent-soft); }
.${CLS}-drop svg { width: 22px; height: 22px; color: var(--mj-fg-3); }
.${CLS}-drop:hover svg { color: var(--mj-accent); }
.${CLS}-drop strong { color: var(--mj-fg); font-size: 14px; font-weight: 600; }
.${CLS}-drop span { color: var(--mj-fg-3); }
.${CLS}-drop u { color: var(--mj-accent); text-decoration: none; }

/* Clients */
.${CLS}-seg { display: inline-flex; padding: 2px; border-radius: 7px; background: var(--mj-bg-2); }
.${CLS}-seg button { height: 22px; padding: 0 10px; border: 0; border-radius: 5px; background: none; color: var(--mj-fg-3); font-weight: 500; cursor: pointer; transition: background .12s, color .12s; }
.${CLS}-seg button:hover { color: var(--mj-fg); }
.${CLS}-seg button[aria-checked="true"] { background: var(--mj-bg-3, var(--mj-hover)); color: var(--mj-fg); }
.${CLS}-grow { flex: 1; }
.${CLS}-group { padding: 14px 8px 4px; color: var(--mj-fg-3); font-size: 11px; font-weight: 600; }
.${CLS}-group:first-of-type { padding-top: 8px; }
.${CLS}-client { display: flex; align-items: center; gap: 9px; width: 100%; min-height: 28px; padding: 0 8px; border: 0; border-radius: 6px; background: none; color: var(--mj-fg-2); text-align: left; cursor: pointer; transition: background .12s, color .12s; }
.${CLS}-client:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${CLS}-client[aria-checked="true"][role="menuitemradio"] { background: var(--mj-accent-soft); color: var(--mj-fg); }
.${CLS}-client-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${CLS}-box { flex: none; display: grid; place-items: center; width: 14px; height: 14px; border-radius: 4px; box-shadow: inset 0 0 0 1.5px var(--mj-line-2, var(--mj-fg-3)); color: var(--mj-accent-fg); transition: background .12s, box-shadow .12s; }
.${CLS}-box svg { width: 10px; height: 10px; visibility: hidden; }
.${CLS}-client[aria-checked="true"] .${CLS}-box { background: var(--mj-accent); box-shadow: none; }
.${CLS}-client[aria-checked="true"] .${CLS}-box svg { visibility: visible; }
.${CLS}-count { flex: none; min-width: 14px; color: var(--mj-fg-3); font-size: 11px; text-align: right; font-variant-numeric: tabular-nums; }
.${CLS}-count[data-level="warn"] { color: var(--mj-warn); }
.${CLS}-count[data-level="error"] { color: var(--mj-danger); }
.${CLS}-count svg { width: 12px; height: 12px; vertical-align: -2px; }

/* Windows worker (real Classic Outlook renders) */
.${CLS}-worker { display: flex; align-items: center; gap: 9px; min-height: 28px; padding: 0 0 0 11px; color: var(--mj-fg-2); cursor: help; }
.${CLS}-worker-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${CLS}-worker[data-state="unknown"] .${CLS}-worker-text { color: var(--mj-fg-3); }
.${CLS}-worker .mjcp-dot.is-off { background: var(--mj-warn); opacity: 1; }
.${CLS}-worker .${CLS}-icon { flex: none; }
.${CLS}-worker .${CLS}-icon[hidden] { display: none; }
.${CLS}-worker[data-busy] .${CLS}-icon[data-act="check"] svg { animation: ${CLS}-spin .8s linear infinite; }
@keyframes ${CLS}-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .${CLS}-worker[data-busy] .${CLS}-icon[data-act="check"] svg { animation: none; } }
.${CLS}-caption .${CLS}-icon { flex: none; align-self: center; margin: -4px -4px -4px 0; }
.${CLS}-one .mjcp-notice { width: 100%; margin: 0; }

/* Send, Copy, Download */
.${CLS}-actions { position: relative; display: flex; align-items: center; gap: 6px; }
.${CLS}-actions .${CLS}-trigger { flex: 1; min-width: 0; }
.${CLS}-btn.is-square { width: 32px; padding: 0; justify-content: center; }
.${CLS}-trigger .${CLS}-caret { width: 12px; height: 12px; margin: 0 -3px 0 -1px; opacity: .7; transform: rotate(180deg); transition: transform .16s cubic-bezier(.2, .8, .2, 1); }
.${CLS}-trigger[aria-expanded="true"] .${CLS}-caret { transform: none; }
.${CLS}-pop { position: absolute; left: 0; bottom: calc(100% + 8px); z-index: 3; display: grid; gap: 10px; width: 320px; padding: 10px; border-radius: 10px; background: var(--mj-bg); box-shadow: var(--mj-shadow); transform-origin: 0 100%; animation: ${CLS}-pop .16s cubic-bezier(.2, .8, .2, 1); }
.${CLS}-pop[hidden] { display: none; }
@keyframes ${CLS}-pop { from { opacity: 0; transform: translateY(4px) scale(.98); } }
@media (prefers-reduced-motion: reduce) { .${CLS}-pop { animation: none; } }
.${CLS}-pop-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
.${CLS}-from { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--mj-fg-3); }
.${CLS}-to-label { flex: none; color: var(--mj-fg-3); }
.${CLS}-to { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-height: 32px; padding: 4px; border-radius: 7px; background: var(--mj-input, var(--mj-bg-2)); box-shadow: inset 0 0 0 1px transparent; cursor: text; transition: box-shadow .12s; }
.${CLS}-to:focus-within { box-shadow: inset 0 0 0 1px var(--mj-accent); }
.${CLS}-to input { flex: 1; min-width: 140px; height: 22px; padding: 0 4px; border: 0; outline: none; background: none; color: var(--mj-fg); font: inherit; }
.${CLS}-to input::placeholder { color: var(--mj-fg-3); }
.${CLS}-chip { display: inline-flex; align-items: center; gap: 2px; max-width: 100%; height: 22px; padding: 0 2px 0 8px; border-radius: 11px; background: var(--mj-bg-3, var(--mj-active)); white-space: nowrap; }
.${CLS}-chip[data-bad] { color: var(--mj-danger); }
.${CLS}-chip button { display: inline-flex; width: 18px; height: 18px; padding: 0; border: 0; border-radius: 50%; background: none; color: var(--mj-fg-3); cursor: pointer; align-items: center; justify-content: center; }
.${CLS}-chip button:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${CLS}-chip svg { width: 10px; height: 10px; }
.${CLS}-msg { padding: 0 18px 10px; margin-top: -4px; color: var(--mj-fg-3); font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.${CLS}-msg:empty { display: none; }
.${CLS}-msg[data-state="error"] { color: var(--mj-danger); }
.${CLS}-msg[data-state="ok"] { color: var(--mj-success); }
.${CLS}-btn { flex: none; display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 13px; border: 0; border-radius: 7px; background: var(--mj-bg-2); color: var(--mj-fg); font-weight: 500; white-space: nowrap; cursor: pointer; transition: background .12s; }
.${CLS}-btn:hover { background: var(--mj-bg-3, var(--mj-hover)); }
.${CLS}-btn:disabled { background: var(--mj-bg-2); color: var(--mj-fg-3); cursor: default; }
.${CLS}-btn svg { width: 14px; height: 14px; }
.${CLS}-btn.is-primary { min-width: 88px; justify-content: center; background: var(--mj-accent); color: var(--mj-accent-fg); font-weight: 600; }
.${CLS}-btn.is-primary:hover { background: var(--mj-accent-2, var(--mj-accent)); }
.${CLS}-btn.is-primary:disabled { background: var(--mj-bg-3, var(--mj-active)); color: var(--mj-fg-3); }
.${CLS}-btn.is-primary[aria-expanded="true"] { background: var(--mj-accent-2, var(--mj-accent)); }
.${CLS}-sep { flex: none; width: 1px; height: 20px; background: var(--mj-line); }
.${CLS}[data-drop] iframe { pointer-events: none; }
.${CLS}[data-drop]:not([data-empty])::after { content: ''; position: absolute; inset: 10px; border: 1.5px dashed var(--mj-accent); border-radius: 14px; background: var(--mj-accent-soft); pointer-events: none; }
`;

export function ensureCss() {
  ensureClientPreviewStyles();
  if (document.head.querySelector('style[data-mht]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-mht', '');
  style.textContent = PAGE_CSS + clearAllCss(CLS);
  document.head.appendChild(style);
}

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

/** "Use the example email": adds it to the list like a dropped file (so tools and settings have something to change). */
export function exampleButton(add: (files: File[]) => unknown): HTMLButtonElement {
  const ex = h('button', `${CLS}-example`, `${uiIcon('code')}<span>Use the example email</span>`);
  ex.type = 'button';
  ex.title = 'A small email with something for every tool and setting to change, Velocity and Marketo code included';
  ex.addEventListener('click', () => add([new File([EXAMPLE_EMAIL], EXAMPLE_NAME, { type: 'text/html' })]));
  return ex;
}

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export interface HtmlToolsPage {
  close: () => void;
  /** Add files (drop or picker). Test seam. */
  addFiles: (files: File[]) => Promise<void>;
  /** The output of the selected file with the tools on. */
  output: () => string;
}

export function openHtmlTools(editor: Editor, onClose: () => void = () => undefined): HtmlToolsPage {
  ensureCss();
  const settings: PageSettings = loadSettings(DEFAULT_VARIANT);
  let files: HtmlFile[] = [];
  let selected: HtmlFile | null = null;
  let run: ToolRun | null = null;
  let closed = false;
  let gen = 0;
  /** Each client's result for the current output (counts in the list). */
  let badges = new Map<string, Summary>();
  /** Images that did not load (relative paths): a property of the file, not of a client. */
  let missingImages = new Set<string>();
  let to: string[] = lastRecipients();
  let fromAddr = '';

  const root = h('div', CLS);
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Email checker');

  /* --- left: files and tools --- */
  const left = h('aside', `${CLS}-side ${CLS}-files`);
  const fileInput = h('input');
  fileInput.type = 'file';
  fileInput.accept = '.html,.htm,.vm,text/html';
  fileInput.multiple = true;
  fileInput.hidden = true;
  const filesHead = h('div', `${CLS}-head`, `<span class="${CLS}-label">Files</span>`);
  const addBtn = h('button', `${CLS}-icon`, uiIcon('plus'));
  addBtn.type = 'button';
  addBtn.title = 'Add HTML files (or drop them anywhere here)';
  addBtn.addEventListener('click', () => fileInput.click());
  const clearAll = clearAllButton(CLS, () => removeAll());
  filesHead.append(clearAll.el, addBtn);
  const fileList = h('div', `${CLS}-filelist`);
  const toolsBox = h('div', `${CLS}-tools`, `<div class="${CLS}-head"><span class="${CLS}-label">Tools</span></div>`);
  const toolBtns = TOOLS.map((t) => {
    const b = h('button', `${CLS}-tool`, `<span class="${CLS}-sw"></span><span class="${CLS}-tool-name">${esc(t.label)}</span><span class="${CLS}-delta"></span>`);
    b.type = 'button';
    b.setAttribute('role', 'switch');
    b.dataset.tool = t.id;
    b.title = t.title;
    b.addEventListener('click', () => {
      settings.tools[t.id] = !settings.tools[t.id];
      saveSettings(settings);
      recompute();
    });
    toolsBox.appendChild(b);
    return b;
  });
  const sizeBox = h('div', `${CLS}-size`, `<div class="${CLS}-size-row"><b></b><span>Gmail clips at 102 KB</span></div><div class="${CLS}-meter"><i></i></div>`);
  sizeBox.title = 'Size with the tools applied. Gmail cuts messages off past 102 KB behind a “View entire message” link.';
  const leftScroll = h('div', `${CLS}-scroll`);
  // The wordmark leads home (closing the page); its chevron is the app menu.
  leftScroll.append(brandBar(editor, () => close()), filesHead, fileList, toolsBox, fileInput);

  /* --- middle: preview --- */
  const main = h('main', `${CLS}-main`);

  /* --- right: clients --- */
  const right = h('aside', `${CLS}-side ${CLS}-clients`);
  const clientsHead = h('div', `${CLS}-head`);
  const seg = h('span', `${CLS}-seg`);
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-label', 'View');
  const viewBtn = (view: 'one' | 'all', label: string, title: string) => {
    const b = h('button', '', label);
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.dataset.view = view;
    b.title = title;
    b.addEventListener('click', () => setView(view));
    seg.appendChild(b);
  };
  viewBtn('one', 'One', 'One client at a time');
  viewBtn('all', 'Show all', 'Every ticked client side by side');
  const darkBtn = h('button', `${CLS}-icon`, uiIcon('moon'));
  darkBtn.type = 'button';
  darkBtn.title = 'Dark mode, where the client’s dark mode is modeled';
  darkBtn.addEventListener('click', () => {
    settings.dark = !settings.dark;
    saveSettings(settings);
    paintHead();
    badges = new Map();
    renderPreview();
  });
  const closeBtn = h('button', `${CLS}-icon`, uiIcon('close'));
  closeBtn.type = 'button';
  closeBtn.title = 'Close (Esc)';
  closeBtn.addEventListener('click', () => close());
  clientsHead.append(seg, h('span', `${CLS}-grow`), darkBtn, closeBtn);
  const clientList = h('div');
  // The Windows worker: is it running? (real Classic Outlook renders)
  const workerRow = h('div', `${CLS}-worker`, `<i class="mjcp-dot" role="img"></i><span class="${CLS}-worker-text"></span>`);
  const getWorker = h('a', `${CLS}-icon`, uiIcon('import'));
  getWorker.href = WORKER_DOWNLOAD;
  getWorker.setAttribute('download', '');
  getWorker.setAttribute('aria-label', 'Download the worker');
  getWorker.title = 'Download the worker: one file for a Windows PC with Office. Run mahmail-outlook-worker.bat.';
  const checkBtn = h('button', `${CLS}-icon`, uiIcon('reset'));
  checkBtn.type = 'button';
  checkBtn.dataset.act = 'check';
  checkBtn.setAttribute('aria-label', 'Check the worker');
  checkBtn.title = 'Check now';
  workerRow.append(getWorker, checkBtn);
  // The server's Wine farm: can it render? (Classic Outlook under Wine)
  const wineRow = h('div', `${CLS}-worker ${CLS}-wine`, `<i class="mjcp-dot" role="img"></i><span class="${CLS}-worker-text"></span>`);
  const checkWineBtn = h('button', `${CLS}-icon`, uiIcon('reset'));
  checkWineBtn.type = 'button';
  checkWineBtn.dataset.act = 'check';
  checkWineBtn.setAttribute('aria-label', 'Check the Wine farm');
  checkWineBtn.title = 'Check now';
  wineRow.append(checkWineBtn);
  right.append(clientsHead, clientList, h('div', `${CLS}-group`, 'Windows worker'), workerRow, h('div', `${CLS}-group`, 'Wine farm'), wineRow);

  /* --- output: foot of the files rail --- */
  const outBox = h('div', `${CLS}-output`);
  const actions = h('div', `${CLS}-actions`);
  const toBox = h('div', `${CLS}-to`);
  const toInput = h('input');
  toInput.type = 'text';
  toInput.placeholder = 'Add recipient…';
  toInput.setAttribute('aria-label', 'To');
  const listId = `${CLS}-recent-${newId()}`;
  toInput.setAttribute('list', listId);
  const datalist = h('datalist');
  datalist.id = listId;
  toBox.addEventListener('click', (ev) => ev.target === toBox && toInput.focus());
  // Send opens a popup (To + the button that sends) above it.
  const trigger = h('button', `${CLS}-btn is-primary ${CLS}-trigger`, `${uiIcon('send')}<span>Send</span>${uiIcon('chevron', `${CLS}-caret`)}`);
  trigger.type = 'button';
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-expanded', 'false');
  const pop = h('div', `${CLS}-pop`);
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Send a test');
  pop.hidden = true;
  const fromText = h('span', `${CLS}-from`);
  const sendBtn = h('button', `${CLS}-btn is-primary ${CLS}-go`, `${uiIcon('send')}<span>Send</span>`);
  sendBtn.type = 'button';
  const msg = h('span', `${CLS}-msg`);
  const copyBtn = h('button', `${CLS}-btn is-square`, uiIcon('copy'));
  copyBtn.type = 'button';
  copyBtn.setAttribute('aria-label', 'Copy');
  copyBtn.title = 'Copy the HTML with the tools applied';
  const downloadBtn = h('button', `${CLS}-btn is-square`, uiIcon('import'));
  downloadBtn.type = 'button';
  downloadBtn.setAttribute('aria-label', 'Download');
  downloadBtn.title = 'Download the HTML with the tools applied';
  const toLabel = h('label', `${CLS}-to-label`, 'To');
  toLabel.htmlFor = `${listId}-input`;
  toInput.id = `${listId}-input`;
  actions.append(copyBtn, downloadBtn);
  outBox.append(sizeBox, actions);
  left.append(leftScroll, outBox, msg);

  root.append(left, main, right);
  document.body.appendChild(root);

  const say = (text: string, state: '' | 'ok' | 'error' = '') => {
    msg.textContent = text;
    state ? (msg.dataset.state = state) : delete msg.dataset.state;
    msg.title = text;
  };

  /* ---------- files ---------- */

  const paintFiles = () => {
    clearAll.setCount(files.length);
    fileList.innerHTML = '';
    files.forEach((f) => {
      const row = h('div', `${CLS}-file`);
      row.setAttribute('role', 'button');
      row.tabIndex = 0;
      row.setAttribute('aria-current', String(f === selected));
      row.innerHTML = `<span class="${CLS}-file-name"></span><span class="${CLS}-file-meta"></span>`;
      (row.firstChild as HTMLElement).textContent = f.name;
      paintMeta(row, f);
      const del = h('button', `${CLS}-icon`, uiIcon('close'));
      del.type = 'button';
      del.title = 'Remove from this list';
      del.addEventListener('click', (ev) => {
        ev.stopPropagation();
        removeFile(f);
      });
      row.appendChild(del);
      const pick = () => select(f);
      row.addEventListener('click', pick);
      row.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          pick();
        } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
          // Up/down walks the list and opens each file.
          ev.preventDefault();
          const next = files[files.indexOf(f) + (ev.key === 'ArrowDown' ? 1 : -1)];
          if (!next) return;
          select(next);
          (fileList.children[files.indexOf(next)] as HTMLElement | undefined)?.focus();
        }
      });
      fileList.appendChild(row);
    });
  };

  /** Size, and for the open file the images that could not load. */
  const paintMeta = (row: HTMLElement, f: HtmlFile) => {
    const meta = row.querySelector(`.${CLS}-file-meta`) as HTMLElement;
    const n = f === selected ? missingImages.size : 0;
    meta.innerHTML = `<span class="${CLS}-num">${kb(bytesOf(f.html))}</span>${n ? ` · <em>${n} image${n === 1 ? '' : 's'} not found</em>` : ''}`;
    row.title = n ? `${f.name}\n${n} image${n === 1 ? '' : 's'} could not load. Relative paths only resolve next to the file; use absolute URLs.` : f.name;
  };
  const paintSelectedMeta = () => {
    const i = selected ? files.indexOf(selected) : -1;
    const row = fileList.children[i] as HTMLElement | undefined;
    row && selected && paintMeta(row, selected);
  };

  const select = (f: HtmlFile | null) => {
    selected = f;
    paintFiles();
    recompute();
  };

  const removeFile = (f: HtmlFile) => {
    const i = files.indexOf(f);
    files = files.filter((x) => x !== f);
    deleteFile(f.id);
    if (selected === f) select(files[Math.min(i, files.length - 1)] || null);
    else paintFiles();
  };

  const removeAll = () => {
    const n = files.length;
    files = [];
    clearFiles();
    select(null);
    n && say(`${n} file${n === 1 ? '' : 's'} removed`, 'ok');
  };

  const addFiles = async (list: File[]) => {
    const html = list.filter(isHtmlFile);
    if (!html.length) {
      list.length && say('Only .html, .htm or .vm files', 'error');
      return;
    }
    // A file dropped again under the same name replaces the one in the list;
    // new ones go on top in the order they came.
    const added: HtmlFile[] = [];
    let first: HtmlFile | null = null;
    for (const file of html) {
      const text = await file.text();
      const same = files.find((f) => f.name === file.name) || added.find((f) => f.name === file.name);
      const rec: HtmlFile = same ? { ...same, html: text } : { id: newId(), name: file.name, html: text, addedAt: Date.now() };
      await saveFile(rec);
      if (!same) added.push(rec);
      else if (added.includes(same)) added.splice(added.indexOf(same), 1, rec);
      else files = files.map((f) => (f === same ? rec : f));
      if (first === same) first = rec;
      first = first || rec;
    }
    files = [...added, ...files];
    say(`${html.length} file${html.length === 1 ? '' : 's'} added`, 'ok');
    select(first);
  };
  fileInput.addEventListener('change', () => {
    const list = Array.from(fileInput.files || []);
    fileInput.value = '';
    addFiles(list);
  });

  // Drop anywhere on the page, the preview included. Listen on the window
  // (and inside the preview frames, which otherwise swallow a drag that
  // enters over them); while a drag is on, the frames ignore the pointer.
  const hasFiles = (ev: DragEvent) => Array.from(ev.dataTransfer?.types || []).includes('Files');
  let dragTimer = 0;
  const dragOn = () => {
    root.dataset.drop = '';
    // dragleave is unreliable across frames: end the state once dragover stops.
    clearTimeout(dragTimer);
    dragTimer = window.setTimeout(dragOff, 250);
  };
  const dragOff = () => {
    clearTimeout(dragTimer);
    delete root.dataset.drop;
  };
  const onDragOver = (ev: DragEvent) => {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy';
    dragOn();
  };
  const onDrop = (ev: DragEvent) => {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    dragOff();
    addFiles(Array.from(ev.dataTransfer?.files || []));
  };
  window.addEventListener('dragenter', onDragOver);
  window.addEventListener('dragover', onDragOver);
  window.addEventListener('drop', onDrop);
  /** The preview frames: a drag that starts over one still reaches the page. */
  const hookFrames = (host: HTMLElement) =>
    host.querySelectorAll('iframe').forEach((f) => {
      const doc = f.contentDocument;
      if (!doc || (f as HTMLIFrameElement & { mhtDrop?: boolean }).mhtDrop) return;
      (f as HTMLIFrameElement & { mhtDrop?: boolean }).mhtDrop = true;
      doc.addEventListener('dragenter', onDragOver);
      doc.addEventListener('dragover', onDragOver);
      doc.addEventListener('drop', onDrop);
    });

  /* ---------- Windows worker ---------- */

  let olStatus: OutlookStatus | null = null;
  let checking = false;
  /** The real renders in flight, and their images (revoked on the next render). */
  let realAbort: AbortController | null = null;
  let realUrls: string[] = [];
  /** Refresh: the next render skips the worker's cache. */
  let freshNext = false;

  const paintWorker = () => {
    const sum = checking ? { state: 'unknown', text: 'Checking…', title: 'Asking the worker on this PC' } : workerSummary(olStatus);
    workerRow.dataset.state = sum.state;
    checking ? (workerRow.dataset.busy = '') : delete workerRow.dataset.busy;
    const dot = workerRow.firstChild as HTMLElement;
    dot.classList.toggle('is-on', sum.state === 'on');
    dot.classList.toggle('is-off', sum.state === 'off');
    dot.setAttribute('aria-label', sum.text);
    (workerRow.querySelector(`.${CLS}-worker-text`) as HTMLElement).textContent = sum.text;
    workerRow.title = sum.title;
    getWorker.hidden = sum.state === 'on';
  };

  let wineStatus: WineStatus | null = null;
  let checkingWine = false;

  const paintWine = () => {
    const sum = checkingWine ? { state: 'unknown', text: 'Checking…', title: 'Asking the mahMail server' } : wineSummary(wineStatus);
    wineRow.dataset.state = sum.state;
    checkingWine ? (wineRow.dataset.busy = '') : delete wineRow.dataset.busy;
    const dot = wineRow.firstChild as HTMLElement;
    dot.classList.toggle('is-on', sum.state === 'on');
    dot.classList.toggle('is-off', sum.state === 'off');
    dot.setAttribute('aria-label', sum.text);
    (wineRow.querySelector(`.${CLS}-worker-text`) as HTMLElement).textContent = sum.text;
    wineRow.title = sum.title;
  };

  /** Ask the server now; a Wine preview waiting on it is drawn again once it can render. */
  const checkWine = async () => {
    if (checkingWine) return;
    checkingWine = true;
    paintWine();
    const was = wineStatus?.ready;
    const st = await fetchWineStatus(true);
    if (closed) return;
    wineStatus = st;
    checkingWine = false;
    paintWine();
    if (st.ready && was === false && wants('wine')) renderPreview();
  };
  checkWineBtn.addEventListener('click', () => checkWine());

  /** Ask the worker now; a preview waiting on it is drawn again once it answers. */
  const checkWorker = async () => {
    if (checking) return;
    checking = true;
    paintWorker();
    const was = olStatus?.online;
    const st = await fetchOutlookStatus(true);
    if (closed) return;
    olStatus = st;
    checking = false;
    paintWorker();
    if (st.online && was === false && wants('worker')) renderPreview();
  };
  checkBtn.addEventListener('click', () => checkWorker());

  /** A real render of this backend is on screen (or queued): it's needed. */
  const wants = (backend: RealBackend) =>
    settings.view === 'one' ? REAL_IDS[settings.current]?.backend === backend : shownIds().some((id) => REAL_IDS[id]?.backend === backend);
  // While a real render is shown, keep its status current.
  const poll = window.setInterval(() => {
    if (closed) return;
    if (!checking && wants('worker'))
      fetchOutlookStatus().then((st) => {
        if (closed || (st.online === olStatus?.online && st.engines.outlook === olStatus?.engines.outlook)) return;
        const was = olStatus?.online;
        olStatus = st;
        paintWorker();
        st.online && was === false && renderPreview();
      });
    if (!checkingWine && wants('wine'))
      fetchWineStatus(true).then((st) => {
        if (closed) return;
        const was = wineStatus?.ready;
        wineStatus = st;
        paintWine();
        st.ready && was === false && renderPreview();
      });
  }, WORKER_POLL_MS);

  /** Mode and backend of a real render's entry, null for the emulated clients. */
  const realFor = (v: ClientVariant) => REAL_IDS[v.id] || null;

  const drawReal = async (sheet: HTMLElement, v: ClientVariant, real: { mode: RealMode; backend: RealBackend }, source: string, stale: () => boolean, fresh: boolean) => {
    const ac = realAbort || (realAbort = typeof AbortController === 'function' ? new AbortController() : null);
    const r = await requestRealOutlook(await htmlPayload(source), { mode: real.mode, backend: real.backend, width: v.width, dark: settings.dark, fresh }, ac?.signal);
    realUrls.push(r.url);
    // A render proves the worker (or the server) is up.
    if (real.backend === 'wine') checkWine();
    else if (!olStatus?.online) checkWorker();
    if (stale()) return null;
    const s = await showRender(sheet, r, v.width, stale);
    return s && { ...s, render: r };
  };

  const endReal = () => {
    realAbort?.abort();
    realAbort = null;
    realUrls.forEach((u) => URL.revokeObjectURL(u));
    realUrls = [];
  };

  /* ---------- tools ---------- */

  const recompute = () => {
    run = selected ? runTools(selected.html, settings.tools, settings.chars) : null;
    badges = new Map();
    missingImages = new Set();
    paintSelectedMeta();
    paintTools();
    paintActions();
    renderPreview();
  };

  const paintTools = () => {
    toolBtns.forEach((b) => {
      const id = b.dataset.tool as keyof PageSettings['tools'];
      const on = settings.tools[id];
      b.setAttribute('aria-checked', String(on));
      const delta = b.querySelector(`.${CLS}-delta`) as HTMLElement;
      const step = run?.steps.find((s) => s.id === id);
      delta.textContent = step ? deltaText(step) : '';
    });
    const bytes = run?.bytes ?? 0;
    outBox.hidden = !run;
    (sizeBox.querySelector(`.${CLS}-size-row b`) as HTMLElement).textContent = kb(bytes);
    const meter = sizeBox.querySelector(`.${CLS}-meter`) as HTMLElement;
    meter.dataset.level = sizeBox.dataset.level = bytes > CLIP_BYTES ? 'error' : bytes > 85 * 1024 ? 'warn' : 'ok';
    (meter.firstChild as HTMLElement).style.width = `${Math.min(100, (bytes / CLIP_BYTES) * 100)}%`;
  };

  /* ---------- clients ---------- */

  const shownIds = () => {
    const ids = settings.shown.filter((id) => pageVariant(id));
    return ids.length ? ids : DEFAULT_SHOWN;
  };

  const paintHead = () => {
    seg.querySelectorAll<HTMLElement>('[data-view]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.view === settings.view)));
    darkBtn.setAttribute('aria-pressed', String(settings.dark));
  };

  const paintClients = () => {
    clientList.innerHTML = '';
    const ticked = new Set(shownIds());
    for (const group of CLIENT_GROUPS) {
      clientList.appendChild(h('div', `${CLS}-group`, esc(group)));
      for (const v of PAGE_VARIANTS.filter((c) => c.group === group)) {
        const b = h('button', `${CLS}-client`);
        b.type = 'button';
        b.dataset.id = v.id;
        b.title = variantTitle(v);
        const one = settings.view === 'one';
        b.setAttribute('role', one ? 'menuitemradio' : 'menuitemcheckbox');
        b.setAttribute('aria-checked', String(one ? v.id === settings.current : ticked.has(v.id)));
        b.innerHTML = `${one ? '' : `<span class="${CLS}-box">${uiIcon('check')}</span>`}<span class="${CLS}-client-name">${esc(v.short)}</span><span class="${CLS}-count"></span>`;
        paintCount(b.lastChild as HTMLElement, badges.get(v.id), v);
        b.addEventListener('click', () => (one ? pickClient(v) : toggleShown(v)));
        clientList.appendChild(b);
      }
    }
  };

  /** The list shows how much each client changed: a number, warn-coloured if it found problems. */
  const paintCount = (el: HTMLElement, sum: Summary | undefined, v: ClientVariant) => {
    el.removeAttribute('data-level');
    el.innerHTML = '';
    el.parentElement!.title = variantTitle(v);
    if (!sum || sum.level === 'busy') return;
    el.dataset.level = sum.level;
    if (sum.level === 'error') el.innerHTML = uiIcon('alert');
    else el.textContent = sum.changes + sum.issues ? String(sum.changes + sum.issues) : '';
    el.parentElement!.title += `\n${sum.text}`;
  };

  const setBadge = (v: ClientVariant, sum: Summary) => {
    badges.set(v.id, sum);
    const row = Array.from(clientList.querySelectorAll<HTMLElement>(`.${CLS}-client`)).find((b) => b.dataset.id === v.id);
    row && paintCount(row.querySelector(`.${CLS}-count`) as HTMLElement, sum, v);
  };

  const pickClient = (v: ClientVariant) => {
    settings.current = v.id;
    saveSettings(settings);
    paintClients();
    renderPreview();
  };

  const toggleShown = (v: ClientVariant) => {
    const now = new Set(shownIds());
    if (now.has(v.id)) {
      if (now.size === 1) return;
      now.delete(v.id);
    } else now.add(v.id);
    settings.shown = PAGE_VARIANTS.map((c) => c.id).filter((id) => now.has(id));
    if (settings.shown.length === DEFAULT_SHOWN.length && DEFAULT_SHOWN.every((id) => now.has(id))) settings.shown = [];
    saveSettings(settings);
    paintClients();
    renderPreview();
  };

  const setView = (view: 'one' | 'all') => {
    if (settings.view === view) return;
    settings.view = view;
    saveSettings(settings);
    paintHead();
    paintClients();
    renderPreview();
  };

  /* ---------- preview ---------- */

  let models: Promise<Models> | null = null;
  const getModels = () => (models = models || loadModels());

  const drawInto = async (sheet: HTMLElement, html: string, v: ClientVariant, isStale: () => boolean): Promise<Drawn | null> => {
    const m = await getModels();
    if (isStale()) return null;
    const layer = h('div', 'mjcp-layer is-pending');
    layer.style.width = `${v.width}px`;
    sheet.appendChild(layer);
    const drawn = await drawEmail(m, layer, html, v, settings.dark, isStale);
    if (isStale()) {
      layer.remove();
      return null;
    }
    sheet.querySelectorAll('.mjcp-layer').forEach((l) => l !== layer && l.remove());
    layer.classList.remove('is-pending');
    hookFrames(layer);
    return drawn;
  };

  /** Write a client's result into its caption and its list row. */
  const show = (el: HTMLElement, sum: Summary, v: ClientVariant) => {
    el.dataset.level = sum.level;
    el.innerHTML = sum.html;
    el.title = sum.title;
    setBadge(v, sum);
  };
  const drawnSummary = (d: Drawn): Summary => {
    (d.findings.missing || []).forEach((m) => m.kind === 'image' && !/^data:/i.test(m.src) && missingImages.add(m.src));
    paintSelectedMeta();
    return d.findings.ready === 'error' ? failed(d.findings.error || 'The preview failed') : summarize(d);
  };

  let cleanup: () => void = () => undefined;

  const renderPreview = () => {
    cleanup();
    cleanup = () => undefined;
    endReal();
    const fresh = freshNext;
    freshNext = false;
    const my = ++gen;
    const stale = () => closed || my !== gen;
    main.innerHTML = '';
    run ? delete root.dataset.empty : (root.dataset.empty = '');
    if (!run) {
      const empty = h('div', `${CLS}-empty`);
      const b = h('button', `${CLS}-drop`, `${uiIcon('upload')}<strong>Drop HTML files</strong><span>.html, .htm or .vm · or <u>choose files</u></span>`);
      b.type = 'button';
      b.addEventListener('click', () => fileInput.click());
      empty.append(b, exampleButton(addFiles));
      main.appendChild(empty);
      return;
    }
    // cid: images are never attached here: preview them as sized placeholders
    // (or the project's own image of that name). Copy, download and send keep cid:.
    const html = resolveAssets(run.html, editor);
    // The worker gets the file as it stands (cid: images as placeholders).
    settings.view === 'one' ? renderOne(html, run.html, stale, fresh) : renderAll(html, run.html, stale, fresh);
  };

  /** The open file's name, above its preview (the email's <title> as tooltip). */
  const docTitle = (maxWidth?: number) => {
    const el = h('div', `${CLS}-doc`);
    el.textContent = selected?.name || '';
    const t = selected ? titleOf(selected.html, '') : '';
    el.title = t ? `${selected!.name}\n${t}` : el.textContent;
    if (maxWidth) el.style.maxWidth = `${maxWidth}px`;
    return el;
  };

  const renderOne = (html: string, source: string, stale: () => boolean, fresh: boolean) => {
    const v = pageVariant(settings.current) || pageVariant(DEFAULT_VARIANT)!;
    const wrap = h('div', `${CLS}-one`);
    const caption = h('div', `${CLS}-caption`, `<span class="${CLS}-caption-name"></span><span class="${CLS}-caption-px">${v.width}px</span><span class="${CLS}-sum"></span>`);
    (caption.firstChild as HTMLElement).textContent = v.name;
    caption.style.maxWidth = `${v.width}px`;
    const status = caption.querySelector(`.${CLS}-sum`) as HTMLElement;
    const sheet = h('div', 'mjcp-sheet');
    const real = realFor(v);
    if (real) {
      const again = h('button', `${CLS}-icon`, uiIcon('reset'));
      again.type = 'button';
      again.setAttribute('aria-label', 'Render again');
      again.title = real.backend === 'wine' ? 'Render again, skipping the server’s cache' : 'Render again, skipping the worker’s cache';
      again.addEventListener('click', () => {
        freshNext = true;
        renderPreview();
      });
      caption.appendChild(again);
    }
    wrap.append(docTitle(v.width), caption, sheet);
    main.appendChild(wrap);
    let shown: { layer: HTMLElement; frame: HTMLElement | null } | null = null;
    const fit = () => {
      if (!shown?.frame) return;
      const s = fitScale(v.width, main.clientWidth - 32);
      shown.layer.style.transform = s === 1 ? '' : `scale(${s})`;
      sheet.style.width = `${Math.round(v.width * s)}px`;
      sheet.style.height = `${Math.round(shown.frame.offsetHeight * s)}px`;
    };
    sheet.style.width = `${Math.round(v.width * fitScale(v.width, main.clientWidth - 32))}px`;
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    ro?.observe(main);
    cleanup = () => ro?.disconnect();
    if (real) {
      show(status, rendering(real.mode, real.backend), v);
      drawReal(sheet, v, real, source, stale, fresh)
        .then((s) => {
          if (!s) return;
          shown = { layer: s.layer, frame: s.img };
          fit();
          show(status, realSummary(s.render), v);
        })
        .catch((err) => {
          if (isAbort(err) || stale()) return;
          show(status, failed(err instanceof Error ? err.message : String(err)), v);
          if (err instanceof OutlookOfflineError) {
            sheet.before(offlineNotice('The Outlook worker isn’t running on this PC.', () => pickClient(pageVariant('outlook')!), 'Use emulated'));
            olStatus = { online: false, engines: { word: false, outlook: false } };
            paintWorker();
          } else if (err instanceof WineUnavailableError) {
            sheet.before(offlineNotice(err.message, () => pickClient(pageVariant('outlook')!), 'Use emulated', 'wine'));
            checkWine();
          }
        });
      return;
    }
    show(status, DRAWING, v);
    drawInto(sheet, html, v, stale)
      .then((drawn) => {
        if (!drawn) return;
        shown = { layer: sheet.querySelector('.mjcp-layer') as HTMLElement, frame: drawn.frame };
        fit();
        show(status, drawnSummary(drawn), v);
      })
      .catch((err) => !stale() && show(status, failed(err instanceof Error ? err.message : String(err)), v));
  };

  const renderAll = (html: string, source: string, stale: () => boolean, fresh: boolean) => {
    const cards = h('div', `${CLS}-all`);
    const ids = new Set(shownIds());
    const widest = Math.max(...PAGE_VARIANTS.map((v) => v.width));
    cards.style.setProperty('--mht-cell', `${Math.ceil(widest * GRID_SCALE) + 24}px`);
    cards.style.setProperty('--mht-well', `${WELL_HEIGHT}px`);
    const head = h('div', `${CLS}-all-head`);
    head.appendChild(docTitle());
    main.append(head, cards);
    const queue = PAGE_VARIANTS.filter((v) => ids.has(v.id)).map((v) => {
      const card = h('button', `${CLS}-card`);
      card.type = 'button';
      card.title = `Open ${v.name}`;
      card.innerHTML = `<span class="${CLS}-card-head"><span class="${CLS}-card-name"></span><span class="${CLS}-sum"></span></span><span class="${CLS}-well"><span class="mjcp-sheet"></span></span>`;
      (card.querySelector(`.${CLS}-card-name`) as HTMLElement).textContent = v.name;
      const sheet = card.querySelector('.mjcp-sheet') as HTMLElement;
      Object.assign(sheet.style, { width: `${Math.round(v.width * GRID_SCALE)}px`, height: `${WELL_HEIGHT}px`, minHeight: '0' });
      const status = card.querySelector(`.${CLS}-sum`) as HTMLElement;
      show(status, WAITING, v);
      card.addEventListener('click', () => {
        settings.current = v.id;
        setView('one');
      });
      cards.appendChild(card);
      return async () => {
        if (stale()) return;
        const real = realFor(v);
        if (real) {
          show(status, rendering(real.mode, real.backend), v);
          try {
            const s = await drawReal(sheet, v, real, source, stale, fresh);
            if (!s) return;
            s.layer.style.transform = `scale(${GRID_SCALE})`;
            sheet.style.height = `${Math.max(WELL_HEIGHT, Math.round(s.img.offsetHeight * GRID_SCALE))}px`;
            show(status, realSummary(s.render), v);
          } catch (err) {
            if (isAbort(err) || stale()) return;
            const offline = err instanceof OutlookOfflineError;
            const noWine = err instanceof WineUnavailableError;
            show(
              status,
              failed(
                offline
                  ? 'The Outlook worker isn’t running on this PC (see Windows worker in the list)'
                  : noWine
                  ? `${err.message} (see Wine farm in the list)`
                  : err instanceof Error
                  ? err.message
                  : String(err),
              ),
              v,
            );
            if (offline) {
              olStatus = { online: false, engines: { word: false, outlook: false } };
              paintWorker();
            } else if (noWine) checkWine();
          }
          return;
        }
        show(status, DRAWING, v);
        try {
          const drawn = await drawInto(sheet, html, v, stale);
          if (!drawn) return;
          (sheet.querySelector('.mjcp-layer') as HTMLElement).style.transform = `scale(${GRID_SCALE})`;
          sheet.style.height = `${Math.max(WELL_HEIGHT, Math.round((drawn.frame?.offsetHeight || 0) * GRID_SCALE))}px`;
          show(status, drawnSummary(drawn), v);
        } catch (err) {
          !stale() && show(status, failed(err instanceof Error ? err.message : String(err)), v);
        }
      };
    });
    const worker = async () => {
      while (queue.length && !stale()) await queue.shift()!();
    };
    for (let i = 0; i < GRID_CONCURRENCY; i++) worker();
  };

  /* ---------- copy, download, send ---------- */

  const output = () => run?.html ?? '';

  const paintActions = () => {
    const none = !run;
    copyBtn.disabled = none;
    downloadBtn.disabled = none;
    sendBtn.disabled = none || !to.length;
    trigger.disabled = none;
    none && setPop(false);
    trigger.title = to.length ? `Send a test to ${to.join(', ')}` : 'Send a test';
  };

  let copiedTimer = 0;
  const flashCopied = () => {
    copyBtn.innerHTML = uiIcon('check');
    copyBtn.title = 'Copied';
    clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(() => {
      copyBtn.innerHTML = uiIcon('copy');
      copyBtn.title = 'Copy the HTML with the tools applied';
    }, 1400);
  };
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(output());
      flashCopied();
    } catch {
      say('Couldn’t copy', 'error');
    }
  });
  downloadBtn.addEventListener('click', () => {
    if (!selected) return;
    try {
      downloadFile(output(), selected.name, 'text/html');
    } catch {
      // no download API (tests)
    }
  });

  const paintTo = () => {
    toBox.querySelectorAll(`.${CLS}-chip`).forEach((c) => c.remove());
    to.forEach((addr) => {
      const chip = h('span', `${CLS}-chip`);
      chip.appendChild(document.createTextNode(addr));
      isEmail(addr) || chip.setAttribute('data-bad', '');
      const x = h('button', '', uiIcon('close'));
      x.type = 'button';
      x.title = `Remove ${addr}`;
      x.addEventListener('click', () => {
        to = to.filter((a) => a !== addr);
        paintTo();
      });
      chip.appendChild(x);
      toBox.insertBefore(chip, toInput);
    });
    datalist.innerHTML = '';
    recentRecipients()
      .filter((a) => !to.some((t) => t.toLowerCase() === a.toLowerCase()))
      .forEach((a) => {
        const o = h('option');
        o.value = a;
        datalist.appendChild(o);
      });
    paintActions();
  };
  const commitTyped = () => {
    const typed = parseTyped(toInput.value)
      .map((a) => a.address)
      .filter(Boolean);
    if (!typed.length) return;
    to = [...to, ...typed.filter((a) => !to.some((t) => t.toLowerCase() === a.toLowerCase()))];
    toInput.value = '';
    paintTo();
  };
  toInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ',' || ev.key === ';') {
      ev.preventDefault();
      commitTyped();
      if (ev.key === 'Enter' && !toInput.value && to.length) send();
    } else if (ev.key === 'Backspace' && !toInput.value && to.length) {
      to = to.slice(0, -1);
      paintTo();
    }
  });
  toInput.addEventListener('blur', commitTyped);
  // Picking a suggestion from the datalist.
  toInput.addEventListener('input', () => recentRecipients().some((a) => a === toInput.value) && commitTyped());

  const popOpen = () => !pop.hidden;
  const setPop = (open: boolean, refocus = false) => {
    if (open === popOpen()) return;
    pop.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
    if (open) {
      paintTo();
      toInput.focus();
    } else {
      commitTyped();
      refocus && trigger.focus();
    }
  };
  trigger.addEventListener('click', () => setPop(!popOpen()));
  // A click outside the popup closes it (the datalist dropdown is not in the DOM).
  const onOutside = (ev: PointerEvent) => {
    const t = ev.target as Node;
    popOpen() && !pop.contains(t) && !trigger.contains(t) && setPop(false);
  };
  document.addEventListener('pointerdown', onOutside, true);

  let sending = false;
  const send = async () => {
    commitTyped();
    if (sending || !selected || !run) return;
    const bad = to.filter((a) => !isEmail(a));
    if (!to.length || bad.length) {
      say(bad.length ? `Not an address: ${bad.join(', ')}` : 'Add a recipient', 'error');
      return;
    }
    sending = true;
    sendBtn.disabled = true;
    say('Sending…');
    const html = output();
    const res = await postSend({ to, subject: titleOf(html, selected.name), html, text: plainText(html) });
    sending = false;
    paintActions();
    if (res.ok) {
      rememberRecipients(to);
      setPop(false, true);
      say(`Sent to ${res.to.join(', ')}${fromAddr ? ` from ${fromAddr}` : ''}`, 'ok');
    } else say(res.error, 'error');
  };
  sendBtn.addEventListener('click', send);

  sendStatus().then((st) => {
    if (closed || !st.enabled) return;
    fromAddr = st.from;
    toBox.append(toInput, datalist);
    fromText.textContent = fromAddr ? `From ${fromAddr}` : '';
    fromText.title = fromText.textContent;
    const toRow = h('div', `${CLS}-pop-row`);
    toRow.append(toLabel, toBox);
    const goRow = h('div', `${CLS}-pop-row`);
    goRow.append(fromText, sendBtn);
    pop.append(toRow, goRow);
    actions.prepend(trigger, pop);
    paintTo();
  });

  /* ---------- open / close ---------- */

  const onKey = (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape' || ev.defaultPrevented) return;
    if (document.activeElement === toInput && toInput.value) return;
    // An armed Remove all takes Esc for itself (back to the icon).
    if ((document.activeElement as HTMLElement | null)?.dataset?.armed !== undefined) return;
    ev.stopPropagation();
    popOpen() ? setPop(false, true) : close();
  };
  document.addEventListener('keydown', onKey, true);

  const close = () => {
    if (closed) return;
    closed = true;
    gen++;
    cleanup();
    endReal();
    clearInterval(poll);
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('pointerdown', onOutside, true);
    window.removeEventListener('dragenter', onDragOver);
    window.removeEventListener('dragover', onDragOver);
    window.removeEventListener('drop', onDrop);
    clearTimeout(dragTimer);
    root.remove();
    onClose();
  };

  paintHead();
  paintClients();
  paintTools();
  paintActions();
  paintWorker();
  paintWine();
  // Asked straight away only if a real render is open from last time.
  wants('worker') && checkWorker();
  wants('wine') && checkWine();
  renderPreview();
  loadFiles().then((list) => {
    if (closed) return;
    // Files added before the list loaded stay on top.
    const ids = new Set(files.map((f) => f.id));
    files = [...files, ...list.filter((f) => !ids.has(f.id))];
    selected ? paintFiles() : select(files[0] || null);
  });

  return { close, addFiles, output };
}

/** The command (`cmdHtmlTools`) and its event, for the address bar. */
export default function loadHtmlTools(editor: Editor) {
  let page: HtmlToolsPage | null = null;
  editor.Commands.add(cmdHtmlTools, {
    run() {
      if (page) return page;
      page = openHtmlTools(editor, () => {
        page = null;
        editor.stopCommand(cmdHtmlTools);
        editor.trigger(evHtmlTools, false);
      });
      editor.trigger(evHtmlTools, true);
      return page;
    },
    stop() {
      page?.close();
    },
  });
}
