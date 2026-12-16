/**
 * Minify: the Email checker's tools with a clean paste-first start view,
 * off-main-thread worker execution for 10k-line templates, and the final
 * output on show by default (with a one-click Diff toggle to inspect every
 * tool's byte savings side by side or unified).
 *
 *   files + tools   | name · 96 KB (−48%)    [Edit] [Output | Diff] ×
 *                   | ▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇░░░░░▒▒▒▒   (kept + savings)
 *   Copy HTML · ⤓   | ┌ Output · 96 KB · 188 lines    Wrap · Copy ──┐
 *                   | │ <!doctype html><html>…                      │
 */
import type { Editor } from 'grapesjs';
import { uiIcon } from '../icons';
import { downloadFile } from '../exportFiles';
import { brandBar } from '../workspace/ui/appMenu';
import { DiffStyleMode, readDiffStyle, storeDiffStyle } from '../workspace/ui/diffStyle';
import type { MountedDiffHandle, MountedEditorHandle } from '../workspace/ui/diffView';
import { clearAllButton } from './clearAll';
import { ensureCss, exampleButton } from './page';
import { createToolsRunner } from './runner';
import {
  HtmlFile,
  PageSettings,
  clearFiles,
  deleteFile,
  isHtmlFile,
  loadFiles,
  loadSettings,
  saveFile,
  saveSettings,
} from './store';
import {
  CHAR_GROUPS,
  CharOptionId,
  DEFAULT_CHARS,
  TOOLS,
  ToolId,
  ToolProgress,
  ToolRun,
  bytesOf,
  charOptionLive,
  deltaText,
  titleOf,
} from './tools';
import { DEFAULT_VARIANT } from '../clientPreview/clients';

export const cmdMinify = 'mah-minify';
/** `(open: boolean)`: for the address bar. */
export const evMinify = 'mah:minify';

/** The checker's classes (rails, files, tools, buttons) are reused as they are. */
const CLS = 'mht';
const M = 'mhm';
/** Gmail clips messages over this. */
const CLIP_BYTES = 102 * 1024;
/** Above this the loading screen appears immediately (0ms delay). */
const BIG_INPUT = 48 * 1024;
/** Above this output stays plain textContent for instant (<10ms) rendering. */
const MAX_HIGHLIGHT_BYTES = 80 * 1024;
/** Above this combined diff size, disable expensive intraline word-diffing. */
const MAX_WORD_DIFF_BYTES = 150 * 1024;

const VIEW_MODE_KEY = 'mahmail.minify.viewMode';
const WRAP_KEY = 'mahmail.minify.wrap';
const CHARS_OPEN_KEY = 'mahmail.minify.charsOpen';
const EDIT_KEY = 'mahmail.minify.edit';

/** Each tool's colour in the bar and on its tab (Everforest accents). */
const TOOL_COLOR: Record<ToolId, string> = {
  chars: 'var(--mj-override)',
  widows: 'var(--mj-warn)',
  inline: 'var(--mj-pad, var(--mj-success))',
  unused: 'var(--mj-success)',
  minify: 'var(--mj-accent)',
};

const esc = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const kb = (bytes: number) => (bytes < 1000 ? `${bytes} B` : `${(bytes / 1000).toFixed(bytes < 10000 ? 1 : 0)} KB`);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const countLines = (s: string) => {
  if (!s) return 0;
  let n = 1;
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 10) n++;
  return n;
};
const isMac = () =>
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');

/** Fast single-pass HTML / Velocity highlighter for small-to-medium outputs. */
function highlightHtmlFast(src: string): string {
  const re =
    /(<!--[\s\S]*?-->|<!doctype[^>]*>|#(?:if|elseif|else|end|foreach|set|macro|parse|include|stop)\b(?:\([^)]*\))?|\$!?\{?[A-Za-z_][\w.-]*\}?|<\/?[A-Za-z][\w:-]*|\s+[A-Za-z_:][\w:.-]*(?=\s*=)|\s*\/?>|"[^"]*"|'[^']*')/gi;
  let out = '';
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m.index > last) out += esc(src.slice(last, m.index));
    const tok = m[0];
    let cls = '';
    if (tok.startsWith('<!--') || /^<!doctype/i.test(tok)) cls = 'cm';
    else if (tok[0] === '#' || tok[0] === '$') cls = 'vm';
    else if (tok[0] === '<' || tok.endsWith('>')) cls = 'tg';
    else if (tok[0] === '"' || tok[0] === "'") cls = 'vl';
    else cls = 'at';
    out += `<span class="${M}-hl-${cls}">${esc(tok)}</span>`;
    last = m.index + tok.length;
  }
  if (last < src.length) out += esc(src.slice(last));
  return out;
}

/** Resolves once the browser has painted what's on screen now. */
const afterPaint = () =>
  new Promise<void>((resolve) =>
    typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame(() => setTimeout(resolve, 0))
      : setTimeout(resolve, 0),
  );

/** Resolves once `el` has drawn something (has height); at most ~8 s. No layout (tests): at once. */
const untilDrawn = async (el: HTMLElement) => {
  const start = Date.now();
  await afterPaint();
  while (!el.offsetHeight && document.documentElement.offsetHeight && el.isConnected && Date.now() - start < 8000)
    await afterPaint();
};

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

const PAGE_CSS = `
.${CLS}.${M} { grid-template-columns: 248px minmax(0, 1fr); }
.${M}-main { position: relative; display: flex; flex-direction: column; min-width: 0; min-height: 0; background: var(--mj-canvas); }
.${M}-head { position: relative; z-index: 1; flex: none; display: grid; gap: 8px; padding: 10px 16px 8px; border-bottom: 1px solid var(--mj-line); }
.${M}-head[data-mode="diff"] { padding-bottom: 0; border-bottom: 0; }
.${M}-head[data-empty] { border-bottom: 0; }
.${M}-head[data-empty] > :not(.${M}-top), .${M}-head[data-empty] .${M}-top > :not(.${M}-close) { display: none; }
.${M}-head[data-empty] .${M}-top { justify-content: flex-end; }
.${M}-top { display: flex; align-items: center; gap: 10px; min-width: 0; min-height: 28px; }
.${M}-top .${CLS}-doc { flex: 0 1 auto; width: auto; max-width: 32%; font-size: 13px; }
.${M}-top .${CLS}-seg[hidden] { display: none; }

/* The size story: after, before, saved (one line, beside the name) */
.${M}-size { flex: 1; display: flex; align-items: baseline; gap: 10px; min-width: 0; overflow: hidden; white-space: nowrap; }
.${M}-after { font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }
.${M}-after[data-level="error"] { color: var(--mj-danger); }
.${M}-before { color: var(--mj-fg-3); font-variant-numeric: tabular-nums; }
.${M}-saved { color: var(--mj-success); font-weight: 500; font-variant-numeric: tabular-nums; }
.${M}-saved[data-grew] { color: var(--mj-warn); }
.${M}-clip { margin-left: auto; color: var(--mj-fg-3); font-size: 11px; }
.${M}-clip[data-level="error"] { color: var(--mj-danger); }

/* Bar: kept, then a segment per tool that saved bytes */
.${M}-bar { display: flex; gap: 2px; height: 3px; }
.${M}-bar i { display: block; min-width: 2px; border-radius: 2px; background: var(--seg); transition: flex-grow .3s cubic-bezier(.2, .8, .2, 1), opacity .14s; cursor: pointer; }
.${M}-bar i.is-kept { --seg: var(--mj-bg-3); cursor: default; }
.${M}-bar:hover i:not(:hover):not(.is-kept) { opacity: .55; }
.${M}-bar[data-scope]:not([data-scope="all"]) i:not([data-current]):not(.is-kept) { opacity: .35; }
@media (prefers-reduced-motion: reduce) { .${M}-bar i { transition: none; } }

/* Tabs: All changes, then each tool that ran (shown in Diff mode) */
.${M}-tabs { display: flex; align-items: flex-end; gap: 2px; min-width: 0; margin: 0 -2px; overflow-x: auto; scrollbar-width: none; box-shadow: inset 0 -1px 0 var(--mj-line); }
.${M}-tabs[hidden] { display: none; }
.${M}-tabs::-webkit-scrollbar { display: none; }
.${M}-tab { flex: none; display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 9px; border: 0; border-bottom: 2px solid transparent; background: none; color: var(--mj-fg-3); cursor: pointer; white-space: nowrap; transition: color .12s, border-color .12s; }
.${M}-tab:hover { color: var(--mj-fg); }
.${M}-tab[aria-selected="true"] { color: var(--mj-fg); border-bottom-color: var(--mj-fg); font-weight: 500; }
.${M}-tab .${M}-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--seg); }
.${M}-tab .${CLS}-delta { font-weight: 400; }
.${M}-tab[aria-selected="true"] .${CLS}-delta { color: var(--mj-fg-2); }

/* Body: optional Edit input pane + Output or Diff pane */
.${M}-body { flex: 1; min-height: 0; display: flex; }
.${M}-pane { position: relative; flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: auto; padding: 12px 16px 20px; }
.${M}-input { flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: auto; padding: 12px 0 20px 16px; }
.${M}-input[hidden] { display: none; }
.${M}-input:not([hidden]) + .${M}-pane { padding-left: 12px; }
.${M}-input-head { display: flex; align-items: center; justify-content: space-between; min-height: 22px; padding: 0 2px 6px; color: var(--mj-fg-3); font-size: 11px; font-weight: 600; }
.${M}-editor { flex: 1; min-height: 120px; border-radius: 10px; overflow: hidden; box-shadow: 0 0 0 1px var(--mj-line-2); transition: box-shadow .12s; }
.${M}-editor:focus-within { box-shadow: 0 0 0 1px var(--mj-accent); }
.${M}-edit { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border: 0; border-radius: 7px; background: var(--mj-bg-2); color: var(--mj-fg-2); font-weight: 500; white-space: nowrap; cursor: pointer; transition: background .12s, color .12s; }
.${M}-edit:hover { color: var(--mj-fg); }
.${M}-edit[aria-pressed="true"] { background: var(--mj-accent-soft); color: var(--mj-accent); }
.${M}-edit svg { width: 13px; height: 13px; }
.${M}-diff { border-radius: 10px; overflow: hidden; box-shadow: 0 0 0 1px var(--mj-line-2); }
.${M}-note { display: grid; place-items: center; min-height: 160px; padding: 24px; border-radius: 10px; color: var(--mj-fg-3); text-align: center; box-shadow: inset 0 0 0 1px var(--mj-line); }
.${M}-diff .mjws-diff-empty { padding: 48px 24px; margin: 0; color: var(--mj-fg-3); text-align: center; }
.${M}-sides { display: grid; grid-template-columns: 1fr 1fr; padding: 0 0 6px; color: var(--mj-fg-3); font-size: 11px; font-weight: 600; }
.${M}-sides[data-style="unified"] { display: none; }
.${M}-sides span { padding: 0 2px; }
.${M}-sides span + span { padding-left: 8px; }

/* Final Output pane (default right-side view) */
.${M}-out-card { flex: 1; min-height: 0; display: flex; flex-direction: column; border-radius: 10px; background: var(--mj-bg); box-shadow: 0 0 0 1px var(--mj-line-2); overflow: hidden; }
.${M}-out-bar { flex: none; display: flex; align-items: center; gap: 8px; min-height: 34px; padding: 0 10px 0 14px; border-bottom: 1px solid var(--mj-line); color: var(--mj-fg-3); font-size: 11px; }
.${M}-out-meta { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
.${M}-out-btn { display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 8px; border: 0; border-radius: 6px; background: none; color: var(--mj-fg-2); font-size: 11px; font-weight: 500; cursor: pointer; transition: background .12s, color .12s; }
.${M}-out-btn:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${M}-out-btn[aria-pressed="true"] { background: var(--mj-accent-soft); color: var(--mj-accent); }
.${M}-out-btn svg { width: 12px; height: 12px; }
.${M}-code { flex: 1; min-height: 0; margin: 0; padding: 14px 16px; overflow: auto; color: var(--mj-fg); font: 12px/1.65 var(--mj-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace); tab-size: 2; white-space: pre-wrap; overflow-wrap: anywhere; }
.${M}-code[data-wrap="0"] { white-space: pre; overflow-wrap: normal; }
.${M}-hl-tg { color: var(--mj-accent); }
.${M}-hl-at { color: var(--mj-warn); }
.${M}-hl-vl { color: var(--mj-success); }
.${M}-hl-cm { color: var(--mj-fg-3); }
.${M}-hl-vm { color: var(--mj-override); }

/* Fix characters' settings, under its row */
.${M}-toolrow { display: flex; align-items: center; gap: 2px; }
.${M}-toolrow .${CLS}-tool { flex: 1; min-width: 0; }
.${M}-more { flex: none; width: 24px; height: 24px; }
.${M}-more svg { width: 13px; height: 13px; transform: rotate(-90deg); transition: transform .16s cubic-bezier(.2, .8, .2, 1); }
.${M}-more[aria-expanded="true"] svg { transform: none; }
.${M}-chars { display: grid; padding: 0 0 10px 36px; transition: opacity .14s; }
.${M}-chars[hidden] { display: none; }
.${M}-chars[data-off] { opacity: .5; }
.${M}-group { display: flex; align-items: center; justify-content: space-between; min-height: 24px; padding: 8px 8px 2px; color: var(--mj-fg-3); font-size: 11px; font-weight: 600; }
.${M}-group:first-child { padding-top: 2px; }
.${M}-reset { height: 20px; margin: -2px -4px -2px 0; padding: 0 6px; border: 0; border-radius: 5px; background: none; color: var(--mj-accent); font-size: 11px; font-weight: 500; cursor: pointer; }
.${M}-reset:hover { background: var(--mj-accent-soft); }
.${M}-reset[hidden] { display: none; }
.${M}-opt { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 26px; padding: 0 8px; border: 0; border-radius: 6px; background: none; color: var(--mj-fg-2); text-align: left; cursor: pointer; transition: background .12s, color .12s; }
.${M}-opt:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${M}-opt[data-under] { padding-left: 22px; }
.${M}-opt-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${M}-opt[data-idle] .${M}-opt-name { color: var(--mj-fg-3); }
.${M}-opt[data-idle] .${M}-sw { opacity: .55; }
.${M}-sw { position: relative; flex: none; width: 20px; height: 12px; border-radius: 6px; background: var(--mj-bg-3, var(--mj-active)); transition: background .16s; }
.${M}-sw::after { content: ''; position: absolute; top: 2px; left: 2px; width: 8px; height: 8px; border-radius: 50%; background: var(--mj-fg-3); transition: transform .16s cubic-bezier(.2, .8, .2, 1), background .16s; }
.${M}-opt[aria-checked="true"] .${M}-sw { background: var(--mj-accent); }
.${M}-opt[aria-checked="true"] .${M}-sw::after { transform: translateX(8px); background: var(--mj-accent-fg); }
@media (prefers-reduced-motion: reduce) { .${M}-more svg, .${M}-sw, .${M}-sw::after { transition: none; } }

/* Start view (Hairline Card) & optional Snippet Composer */
.${M}-compose { position: absolute; inset: 0; z-index: 2; display: flex; flex-direction: column; padding: 10px 16px 20px; background: var(--mj-canvas); }
.${M}-compose[hidden] { display: none; }
.${M}-compose-bar { flex: none; display: flex; align-items: center; justify-content: flex-end; gap: 6px; min-height: 28px; }
.${M}-compose-bar .${CLS}-doc { margin-right: auto; font-size: 13px; color: var(--mj-fg-2); }
.${M}-compose-bar[data-card] > :not(.${M}-close):not(.${M}-back) { display: none; }
.${M}-compose-size { color: var(--mj-fg-3); font-variant-numeric: tabular-nums; margin-right: 4px; }
.${M}-start { flex: 1; min-height: 0; display: grid; place-items: center; padding: 24px; }
.${M}-start[hidden] { display: none; }
.${M}-card { width: min(400px, 100%); padding: 36px 26px 26px; border-radius: 12px; background: var(--mj-bg); border: 1px solid var(--mj-line-2); display: flex; flex-direction: column; align-items: center; text-align: center; gap: 10px; transition: border-color .14s, background .14s; }
.${M}[data-drop] .${M}-card { border-color: var(--mj-accent); background: var(--mj-accent-soft); }
.${M}-card h2 { margin: 0; font-size: 15px; font-weight: 600; letter-spacing: -.015em; color: var(--mj-fg); }
.${M}-card p { margin: 0; font-size: 12px; color: var(--mj-fg-3); display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: center; }
.${M}-kbd { display: inline-flex; align-items: center; padding: 2px 6px; border-radius: 4px; background: var(--mj-bg-2); border: 1px solid var(--mj-line-2); color: var(--mj-fg-2); font: 500 10.5px/1.1 var(--mj-mono, ui-monospace, monospace); }
.${M}-card-acts { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 10px; }
.${M}-card-acts .${CLS}-btn { height: 32px; padding: 0 13px; }
.${M}-card-link { margin-top: 6px; border: 0; background: none; padding: 4px 8px; border-radius: 6px; color: var(--mj-fg-3); font-size: 11.5px; cursor: pointer; transition: color .12s, background .12s; }
.${M}-card-link:hover { color: var(--mj-fg); background: var(--mj-hover); }
.${M}-card-hint { min-height: 16px; font-size: 11px; color: var(--mj-warn); }
.${M}-card-hint:empty { display: none; }

.${M}-ghost { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 9px; border: 0; border-radius: 7px; background: none; color: var(--mj-fg-2); font-weight: 500; white-space: nowrap; cursor: pointer; transition: background .12s, color .12s; }
.${M}-ghost:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${M}-ghost[hidden] { display: none; }
.${M}-ghost svg { width: 13px; height: 13px; color: var(--mj-fg-3); }
.${M}-go { height: 26px; min-width: 0; gap: 8px; padding: 0 6px 0 11px; }
.${M}-go kbd { padding: 1px 5px; border-radius: 4px; background: rgb(0 0 0 / .14); font: inherit; font-size: 10px; font-weight: 500; opacity: .8; }
.${M}-go:disabled kbd { background: none; }
.${M}-paste-wrap { flex: 1; min-height: 0; margin-top: 8px; display: flex; border-radius: 10px; background: var(--mj-bg); box-shadow: 0 0 0 1px var(--mj-line-2); overflow: hidden; transition: box-shadow .12s; }
.${M}-paste-wrap[hidden] { display: none; }
.${M}-paste-wrap:focus-within { box-shadow: 0 0 0 1px var(--mj-accent); }
.${M}-paste { flex: 1; min-width: 0; margin: 0; padding: 12px 16px; border: 0; outline: 0; resize: none; background: none; color: var(--mj-fg); font: 12px/1.65 var(--mj-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace); tab-size: 2; white-space: pre; overflow: auto; }
.${M}-paste::placeholder { color: var(--mj-fg-3); font-family: var(--mj-font, inherit); font-size: 13px; white-space: normal; }
.${M}[data-drop] .${M}-paste-wrap { box-shadow: 0 0 0 1.5px var(--mj-accent); background: var(--mj-accent-soft); }

/* Minimal off-main-thread loading state */
.${M}-busy { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; min-height: 240px; padding: 28px; color: var(--mj-fg-3); text-align: center; animation: ${M}-in .16s .12s both; }
.${M}-busy[data-now] { animation: none; }
.${M}-busy[data-over] { position: absolute; inset: 0; z-index: 2; min-height: 0; background: var(--mj-canvas); }
.${M}-busy strong { color: var(--mj-fg); font-size: 13px; font-weight: 600; letter-spacing: -.01em; }
.${M}-busy-sub { max-width: 420px; font-size: 11.5px; color: var(--mj-fg-3); font-variant-numeric: tabular-nums; margin-top: -4px; }
.${M}-progress { width: min(240px, 70%); height: 3px; border-radius: 99px; background: var(--mj-bg-2); overflow: hidden; margin-top: 2px; }
.${M}-progress-fill { height: 100%; width: 18%; border-radius: 99px; background: var(--mj-accent); position: relative; overflow: hidden; transition: width .28s cubic-bezier(.2, .8, .2, 1); }
.${M}-progress-fill::after { content: ''; position: absolute; inset: 0; background: linear-gradient(90deg, transparent, rgba(255, 255, 255, .36), transparent); animation: ${M}-sweep 1s linear infinite; }
.${M}-progress[data-indeterminate] .${M}-progress-fill { width: 38%; animation: ${M}-slide 1.1s cubic-bezier(.4, 0, .2, 1) infinite; }
.${M}-progress[data-indeterminate] .${M}-progress-fill::after { display: none; }
@keyframes ${M}-in { from { opacity: 0; } }
@keyframes ${M}-sweep { from { transform: translateX(-100%); } to { transform: translateX(220%); } }
@keyframes ${M}-slide { 0% { transform: translateX(-100%); } 100% { transform: translateX(300%); } }
@media (prefers-reduced-motion: reduce) { .${M}-progress-fill::after, .${M}-progress[data-indeterminate] .${M}-progress-fill { animation: none; } }

/* Rail foot: Copy + Download */
.${M} .${CLS}-actions .${CLS}-btn.is-primary { flex: 1; }
`;

function ensureMinifyCss() {
  ensureCss();
  if (document.head.querySelector('style[data-mhm]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-mhm', '');
  style.textContent = PAGE_CSS;
  document.head.appendChild(style);
}

/** What's compared in Diff mode: the file with the output, or one tool's step. */
type Scope = 'all' | ToolId;
/** Main right-side view mode: clean Final Output (default) or Diff. */
export type MinifyViewMode = 'output' | 'diff';

export interface MinifyPage {
  close: () => void;
  /** Add files (drop or picker). Test seam. */
  addFiles: (files: File[]) => Promise<void>;
  /** Add typed or pasted text as a new file (empty: opens the snippet composer). Test seam. */
  addText: (text?: string) => Promise<void>;
  /** The output of the selected file with the tools on. */
  output: () => string;
  /** The two sides on show in Diff mode. Test seam. */
  compared: () => { before: string; after: string } | null;
  /** Pick what's compared in Diff mode. Test seam. */
  setScope: (scope: Scope) => void;
  /** Switch between Final Output and Diff view. Test seam. */
  setViewMode: (mode: MinifyViewMode) => void;
}

export function openMinify(editor: Editor, onClose: () => void = () => undefined): MinifyPage {
  ensureMinifyCss();
  const runner = createToolsRunner();
  // The checker's settings: the same tools are on here and there.
  const settings: PageSettings = loadSettings(DEFAULT_VARIANT);
  let files: HtmlFile[] = [];
  let selected: HtmlFile | null = null;
  let run: ToolRun | null = null;
  let scope: Scope = 'all';
  let viewMode: MinifyViewMode = 'output';
  try {
    viewMode = globalThis.localStorage?.getItem(VIEW_MODE_KEY) === 'diff' ? 'diff' : 'output';
  } catch {
    // private mode
  }
  let wrapOutput = true;
  try {
    wrapOutput = globalThis.localStorage?.getItem(WRAP_KEY) !== '0';
  } catch {
    // private mode
  }
  let diffStyle: DiffStyleMode = readDiffStyle();
  let diff: MountedDiffHandle | null = null;
  let diffModule: Promise<typeof import('../workspace/ui/diffView')> | null = null;
  /** Bumped per diff: a slow load never lands over a newer one. */
  let diffGen = 0;
  let closed = false;
  /** The start / snippet overlay is open over the main pane. */
  let composing = false;
  /** Inside the start overlay: false = Hairline Card, true = snippet textarea. */
  let snippetMode = false;
  /** What's in the snippet textarea (kept across redraws). */
  let draft = '';
  /** The saved files have been read (till then: "Opening your files"). */
  let loaded = false;
  /** Bumped per tool run: a worker run never lands over a newer one. */
  let runGen = 0;

  const root = h('div', `${CLS} ${M}`);
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Minify');

  /* --- left: files and tools (the checker's rail) --- */
  const left = h('aside', `${CLS}-side ${CLS}-files`);
  const fileInput = h('input');
  fileInput.type = 'file';
  fileInput.accept = '.html,.htm,.vm,text/html';
  fileInput.multiple = true;
  fileInput.hidden = true;
  const filesHead = h('div', `${CLS}-head`, `<span class="${CLS}-label">Files</span>`);
  const addBtn = h('button', `${CLS}-icon`, uiIcon('plus'));
  addBtn.type = 'button';
  addBtn.title = 'Add .html or .vm files (or drop them anywhere here)';
  addBtn.setAttribute('aria-label', 'Add .html or .vm files');
  addBtn.addEventListener('click', () => fileInput.click());
  const textBtn = h('button', `${CLS}-icon`, uiIcon('tText'));
  textBtn.type = 'button';
  textBtn.title = 'New from text: paste or type HTML or Velocity (pasting anywhere here works too)';
  textBtn.setAttribute('aria-label', 'New from text');
  textBtn.addEventListener('click', () => addText());
  const clearAll = clearAllButton(CLS, () => removeAll());
  filesHead.append(clearAll.el, textBtn, addBtn);
  const fileList = h('div', `${CLS}-filelist`);

  /* Fix characters' settings: detergent's options, in groups, collapsed by default for a calm sidebar. */
  const charsToggle = h('button', `${CLS}-icon ${M}-more`, uiIcon('chevron'));
  charsToggle.type = 'button';
  charsToggle.setAttribute('aria-label', 'Fix characters settings');
  charsToggle.title = 'Settings: dashes, quotes, entities, line breaks, encoding';
  const charsPanel = h('div', `${M}-chars`);
  charsPanel.id = `${M}-chars-${newId()}`;
  charsPanel.setAttribute('role', 'group');
  charsPanel.setAttribute('aria-label', 'Fix characters settings');
  charsToggle.setAttribute('aria-controls', charsPanel.id);
  const setCharsOpen = (open: boolean) => {
    charsPanel.hidden = !open;
    charsToggle.setAttribute('aria-expanded', String(open));
    try {
      globalThis.localStorage?.setItem(CHARS_OPEN_KEY, open ? '1' : '0');
    } catch {
      // private mode
    }
  };
  charsToggle.addEventListener('click', () => setCharsOpen(charsPanel.hidden));
  const charsReset = h('button', `${M}-reset`, 'Reset');
  charsReset.type = 'button';
  charsReset.title = 'Back to the default settings';
  charsReset.addEventListener('click', () => {
    settings.chars = { ...DEFAULT_CHARS };
    changedChars();
  });
  const optBtns = CHAR_GROUPS.map((g, gi) => {
    const head = h('div', `${M}-group`, `<span>${esc(g.label)}</span>`);
    gi === 0 && head.appendChild(charsReset);
    charsPanel.appendChild(head);
    return g.items.map((info) => {
      const b = h(
        'button',
        `${M}-opt`,
        `<span class="${M}-sw"></span><span class="${M}-opt-name">${esc(info.label)}</span>`,
      );
      b.type = 'button';
      b.setAttribute('role', 'switch');
      b.dataset.opt = info.id;
      info.under && (b.dataset.under = '');
      b.addEventListener('click', () => {
        settings.chars[info.id] = !settings.chars[info.id];
        changedChars();
      });
      charsPanel.appendChild(b);
      return { b, info };
    });
  }).flat();
  /** A setting changed: save, and recompute (focusing Fix characters in Diff mode). */
  const changedChars = () => {
    saveSettings(settings);
    if (settings.tools.chars) scope = 'chars';
    recompute();
  };
  const paintChars = () => {
    const off = !settings.tools.chars;
    off ? (charsPanel.dataset.off = '') : delete charsPanel.dataset.off;
    optBtns.forEach(({ b, info }) => {
      b.setAttribute('aria-checked', String(settings.chars[info.id]));
      const live = charOptionLive(info, settings.chars);
      live ? delete b.dataset.idle : (b.dataset.idle = '');
      const why =
        info.overridden && settings.chars[info.overridden]
          ? ` (no effect while “${charLabel(info.overridden)}” is on)`
          : info.under && !settings.chars[info.under]
            ? ` (needs “${charLabel(info.under)}”)`
            : '';
      b.title = `${info.title}${why}${off ? '\nFix characters is off.' : ''}`;
    });
    charsReset.hidden = (Object.keys(DEFAULT_CHARS) as CharOptionId[]).every(
      (k) => settings.chars[k] === DEFAULT_CHARS[k],
    );
  };
  const charLabel = (id: CharOptionId) => CHAR_GROUPS.flatMap((g) => g.items).find((i) => i.id === id)!.label;
  let charsOpen = false;
  try {
    charsOpen = globalThis.localStorage?.getItem(CHARS_OPEN_KEY) === '1';
  } catch {
    // private mode
  }
  setCharsOpen(charsOpen);

  const toolsBox = h('div', `${CLS}-tools`, `<div class="${CLS}-head"><span class="${CLS}-label">Tools</span></div>`);
  const toolBtns = TOOLS.map((t) => {
    const b = h(
      'button',
      `${CLS}-tool`,
      `<span class="${CLS}-sw"></span><span class="${CLS}-tool-name">${esc(t.label)}</span><span class="${CLS}-delta"></span>`,
    );
    b.type = 'button';
    b.setAttribute('role', 'switch');
    b.dataset.tool = t.id;
    b.title = t.title;
    b.addEventListener('click', () => {
      settings.tools[t.id] = !settings.tools[t.id];
      saveSettings(settings);
      // Turning a tool on shows its step in Diff mode; turning off the one on show goes back to all.
      if (settings.tools[t.id]) scope = t.id;
      else if (scope === t.id) scope = 'all';
      recompute();
    });
    if (t.id !== 'chars') {
      toolsBox.appendChild(b);
      return b;
    }
    const row = h('div', `${M}-toolrow`);
    row.append(b, charsToggle);
    toolsBox.append(row, charsPanel);
    return b;
  });
  const leftScroll = h('div', `${CLS}-scroll`);
  leftScroll.append(
    brandBar(editor, () => close()),
    filesHead,
    fileList,
    toolsBox,
    fileInput,
  );

  const outBox = h('div', `${CLS}-output`);
  const actions = h('div', `${CLS}-actions`);
  const copyBtn = h('button', `${CLS}-btn is-primary`, `${uiIcon('copy')}<span>Copy HTML</span>`);
  copyBtn.type = 'button';
  copyBtn.title = 'Copy the HTML with the tools applied';
  const downloadBtn = h('button', `${CLS}-btn is-square`, uiIcon('import'));
  downloadBtn.type = 'button';
  downloadBtn.setAttribute('aria-label', 'Download');
  downloadBtn.title = 'Download the HTML with the tools applied';
  actions.append(copyBtn, downloadBtn);
  outBox.append(actions);
  const msg = h('span', `${CLS}-msg`);
  left.append(leftScroll, outBox, msg);

  /* --- start view (Hairline Card) & optional snippet composer --- */
  const compose = h('section', `${CLS}-empty ${M}-compose`);
  compose.setAttribute('aria-label', 'Start');
  compose.hidden = true;

  const composeBar = h('div', `${M}-compose-bar`);
  const composeName = h('div', `${CLS}-doc`, 'New snippet');
  const composeSize = h('span', `${M}-compose-size`);
  const backToCardBtn = h('button', `${M}-ghost`, 'Back');
  backToCardBtn.type = 'button';
  backToCardBtn.addEventListener('click', () => {
    if (files.length && selected && composing) setComposing(false);
    else setSnippetMode(false);
  });
  const composeBackFile = h('button', `${M}-ghost ${M}-back`, 'Back to file');
  composeBackFile.type = 'button';
  composeBackFile.addEventListener('click', () => setComposing(false));
  const goBtn = h('button', `${CLS}-btn is-primary ${M}-go`, `<span>Minify</span><kbd>${isMac() ? '⌘ ↵' : 'Ctrl ↵'}</kbd>`);
  goBtn.type = 'button';
  goBtn.title = 'Run the tools on this text (Ctrl+Enter)';
  const composeClose = h('button', `${CLS}-icon ${M}-close`, uiIcon('close'));
  composeClose.type = 'button';
  composeClose.title = 'Close (Esc)';
  composeClose.setAttribute('aria-label', 'Close');
  composeClose.addEventListener('click', () => close());
  composeBar.append(composeName, composeSize, composeBackFile, backToCardBtn, goBtn, composeClose);

  // Hairline Card (Layout 2)
  const startCenter = h('div', `${M}-start`);
  const card = h('div', `${M}-card`);
  const cardTitle = h('h2', '', 'Paste or drop .html / .vm');
  const modKey = isMac() ? '⌘ V' : 'Ctrl V';
  const cardSub = h('p', '', `<kbd class="${M}-kbd">${modKey}</kbd><span>anywhere · runs in background</span>`);
  const cardActs = h('div', `${M}-card-acts`);
  const pasteClipBtn = h('button', `${CLS}-btn is-primary`, 'Paste');
  pasteClipBtn.type = 'button';
  pasteClipBtn.title = 'Paste HTML or Velocity from your clipboard and minify immediately';
  const chooseBtn = h('button', `${CLS}-btn`, 'Choose files');
  chooseBtn.type = 'button';
  chooseBtn.title = '.html, .htm or .vm files (or drop them anywhere here)';
  chooseBtn.addEventListener('click', () => fileInput.click());
  const exBtn = exampleButton((list) => addFiles(list));
  exBtn.className = `${CLS}-btn ${M}-ghost`;
  exBtn.innerHTML = '<span>Example</span>';
  cardActs.append(pasteClipBtn, chooseBtn, exBtn);
  const typeLink = h('button', `${M}-card-link`, 'Type or paste snippet');
  typeLink.type = 'button';
  typeLink.addEventListener('click', () => setSnippetMode(true));
  const cardHint = h('div', `${M}-card-hint`);
  card.append(cardTitle, cardSub, cardActs, typeLink, cardHint);
  startCenter.appendChild(card);

  pasteClipBtn.addEventListener('click', async () => {
    cardHint.textContent = '';
    try {
      const text = await navigator.clipboard?.readText?.();
      if (text && text.trim()) {
        addText(text);
        return;
      }
      cardHint.textContent = 'Clipboard is empty — press Ctrl+V or type a snippet.';
    } catch {
      cardHint.textContent = `Press ${modKey} anywhere to paste, or type below.`;
      setSnippetMode(true);
    }
  });

  // Snippet composer (opened on demand via "Type or paste snippet" or "New from text")
  const pasteWrap = h('div', `${M}-paste-wrap`);
  const pasteBox = h('textarea', `${M}-paste`) as HTMLTextAreaElement;
  pasteBox.placeholder =
    'Paste an email’s HTML or a Velocity template. A paste runs straight away; typed text runs on Minify.';
  pasteBox.spellcheck = false;
  pasteBox.setAttribute('aria-label', 'Email HTML or Velocity');
  pasteWrap.appendChild(pasteBox);
  compose.append(composeBar, startCenter, pasteWrap);

  const paintCompose = () => {
    const n = draft.trim() ? bytesOf(draft) : 0;
    composeSize.textContent = n ? kb(n) : '';
    goBtn.disabled = !n;
    startCenter.hidden = snippetMode;
    pasteWrap.hidden = !snippetMode;
    snippetMode ? delete composeBar.dataset.card : (composeBar.dataset.card = '');
    composeBackFile.hidden = snippetMode || !files.length || !selected;
    backToCardBtn.textContent = files.length && selected && composing ? 'Cancel' : 'Back';
  };
  const setSnippetMode = (on: boolean) => {
    snippetMode = on;
    cardHint.textContent = '';
    paintCompose();
    if (on) pasteBox.focus();
  };
  const submitDraft = () => {
    if (draft.trim()) addText(draft);
  };
  let draftMeasureTimer = 0;
  pasteBox.addEventListener('input', () => {
    draft = pasteBox.value;
    goBtn.disabled = !draft.trim();
    // Avoid encoding a 500 KB string on every keystroke; update size cleanly.
    clearTimeout(draftMeasureTimer);
    if (draft.length < BIG_INPUT) {
      paintCompose();
    } else {
      composeSize.textContent = kb(draft.length);
      draftMeasureTimer = window.setTimeout(paintCompose, 180);
    }
  });
  // Pasting into the empty box runs immediately without waiting for DOM textarea layout.
  pasteBox.addEventListener('paste', (ev) => {
    if (pasteBox.value.trim()) return;
    const text = ev.clipboardData?.getData('text/plain') || '';
    if (!text.trim()) return;
    ev.preventDefault();
    addText(text);
  });
  pasteBox.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
      ev.preventDefault();
      submitDraft();
    }
  });
  goBtn.addEventListener('click', submitDraft);

  /** Minimal off-main-thread progress screen with live step updates. */
  const busyView = (title: string, detail = '', opts: { now?: boolean; indeterminate?: boolean } = {}) => {
    const el = h(
      'div',
      `${M}-busy`,
      `<strong>${esc(title)}</strong><span class="${M}-busy-sub">${esc(detail)}</span><div class="${M}-progress"${opts.indeterminate ? ' data-indeterminate' : ''}><div class="${M}-progress-fill"></div></div>`,
    );
    el.setAttribute('role', 'status');
    if (opts.now) el.dataset.now = '';
    const titleEl = el.querySelector('strong') as HTMLElement;
    const subEl = el.querySelector(`.${M}-busy-sub`) as HTMLElement;
    const trackEl = el.querySelector(`.${M}-progress`) as HTMLElement;
    const fillEl = el.querySelector(`.${M}-progress-fill`) as HTMLElement;
    return {
      el,
      update: (sub: string, pct?: number, nextTitle?: string) => {
        if (nextTitle) titleEl.textContent = nextTitle;
        subEl.textContent = sub;
        if (typeof pct === 'number') {
          delete trackEl.dataset.indeterminate;
          fillEl.style.width = `${Math.max(8, Math.min(100, pct))}%`;
        }
      },
    };
  };

  /* --- main: header, savings bar, optional diff tabs, output / diff body --- */
  const main = h('main', `${M}-main`);
  const head = h('header', `${M}-head`);
  const top = h('div', `${M}-top`);
  const docName = h('div', `${CLS}-doc`);

  // Primary view toggle: Output (default) vs Diff
  const viewSeg = h('span', `${CLS}-seg ${M}-view-seg`);
  viewSeg.setAttribute('role', 'radiogroup');
  viewSeg.setAttribute('aria-label', 'Result view');
  const viewModeBtn = (mode: MinifyViewMode, labelText: string, title: string) => {
    const b = h('button', '', labelText);
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.dataset.mode = mode;
    b.title = title;
    b.addEventListener('click', () => setViewMode(mode));
    viewSeg.appendChild(b);
  };
  viewModeBtn('output', 'Output', 'Final HTML after the tools run');
  viewModeBtn('diff', 'Diff', 'Compare original and minified HTML');

  // Secondary diff layout toggle: Side by side vs Unified (shown only in Diff mode)
  const seg = h('span', `${CLS}-seg ${M}-style-seg`);
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-label', 'Diff layout');
  const styleBtn = (style: DiffStyleMode, labelText: string, title: string) => {
    const b = h('button', '', labelText);
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.dataset.style = style;
    b.title = title;
    b.addEventListener('click', () => setDiffStyle(style));
    seg.appendChild(b);
  };
  styleBtn('split', 'Side by side', 'Before on the left, after on the right');
  styleBtn('unified', 'Unified', 'One column, removed lines above added ones');

  const closeBtn = h('button', `${CLS}-icon`, uiIcon('close'));
  closeBtn.type = 'button';
  closeBtn.title = 'Close (Esc)';
  closeBtn.setAttribute('aria-label', 'Close');
  closeBtn.addEventListener('click', () => close());
  closeBtn.classList.add(`${M}-close`);

  const editBtn = h('button', `${M}-edit`, `${uiIcon('code')}<span>Edit input</span>`);
  editBtn.type = 'button';
  editBtn.title = 'Edit the email here and watch the output and sizes follow as you type';
  editBtn.addEventListener('click', () => setEditing(!editing));

  const size = h('div', `${M}-size`);
  top.append(docName, size, editBtn, viewSeg, seg, closeBtn);

  const bar = h('div', `${M}-bar`);
  bar.setAttribute('role', 'img');
  const tabs = h('div', `${M}-tabs`);
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Compare');
  head.append(top, bar, tabs);

  const body = h('div', `${M}-body`);
  // Edit input: the email, editable, beside the output or diff.
  const inputPane = h('section', `${M}-input`);
  inputPane.setAttribute('aria-label', 'Input');
  const inputHead = h('div', `${M}-input-head`, '<span></span>');
  const revertBtn = h('button', `${M}-reset`, 'Revert');
  revertBtn.type = 'button';
  revertBtn.title = 'Back to the file as it was when opened here';
  inputHead.appendChild(revertBtn);
  const editorHost = h('div', `${M}-editor`);
  inputPane.append(inputHead, editorHost);

  const diffPane = h('div', `${M}-pane`);
  diffPane.setAttribute('role', 'tabpanel');
  body.append(inputPane, diffPane);
  main.append(head, body, compose);

  root.append(left, main);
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
      row.title = f.name;
      row.setAttribute('aria-current', String(f === selected && !composing));
      row.innerHTML = `<span class="${CLS}-file-name"></span><span class="${CLS}-file-meta"><span class="${CLS}-num"></span></span>`;
      (row.firstChild as HTMLElement).textContent = f.name;
      (row.querySelector(`.${CLS}-num`) as HTMLElement).textContent = kb(bytesOf(f.html));
      const del = h('button', `${CLS}-icon`, uiIcon('close'));
      del.type = 'button';
      del.title = 'Remove from this list';
      del.setAttribute('aria-label', `Remove ${f.name}`);
      del.addEventListener('click', (ev) => {
        ev.stopPropagation();
        removeFile(f);
      });
      row.appendChild(del);
      const pick = () => select(f);
      row.addEventListener('click', pick);
      row.addEventListener('keydown', (ev) => {
        if (ev.target !== row) return;
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          pick();
        } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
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

  const select = (f: HtmlFile | null) => {
    if (f && composing) {
      composing = false;
      snippetMode = false;
      textBtn.setAttribute('aria-pressed', 'false');
    }
    flushSave();
    selected = f;
    paintFiles();
    recompute();
    mountInput();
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
    n && say(`${plural(n, 'file')} removed`, 'ok');
  };

  const addFiles = async (list: File[]) => {
    const html = list.filter(isHtmlFile);
    if (!html.length) {
      list.length && say('Only .html, .htm or .vm files', 'error');
      return;
    }
    // Show loading immediately if reading large files from disk.
    const bigDrop = html.some((f) => f.size > BIG_INPUT);
    if (bigDrop) {
      composing = false;
      snippetMode = false;
      compose.hidden = true;
      delete root.dataset.empty;
      const busy = busyView(`Opening ${html[0].name}…`, kb(html[0].size), { now: true, indeterminate: true });
      diffPane.replaceChildren(busy.el);
    }
    const added: HtmlFile[] = [];
    let first: HtmlFile | null = null;
    for (const file of html) {
      const text = await file.text();
      if (closed) return;
      const same = files.find((f) => f.name === file.name) || added.find((f) => f.name === file.name);
      const rec: HtmlFile = same
        ? { ...same, html: text }
        : { id: newId(), name: file.name, html: text, addedAt: Date.now() };
      saveFile(rec);
      if (!same) added.push(rec);
      else if (added.includes(same)) added.splice(added.indexOf(same), 1, rec);
      else files = files.map((f) => (f === same ? rec : f));
      if (first === same) first = rec;
      first = first || rec;
    }
    files = [...added, ...files];
    say(`${plural(html.length, 'file')} added`, 'ok');
    select(first);
  };

  /** Text typed or pasted in: a new file, "Pasted text.html", "Pasted text 2.html"… */
  const addText = async (text = '') => {
    // Nothing to add yet: open the snippet composer directly.
    if (!text.trim()) {
      snippetMode = true;
      return setComposing(true);
    }
    // Fast sniff on the head of large strings to avoid scanning 500 KB on the main thread.
    const headChunk = text.slice(0, 64 * 1024);
    const velocity =
      /#(if|foreach|set|macro)\s*\(|\$!?\{?[A-Za-z]/.test(headChunk) && !/<html[\s>]/i.test(headChunk);
    const ext = velocity ? 'vm' : 'html';
    const taken = new Set(files.map((f) => f.name));
    const base =
      (titleOf(headChunk, '') || 'Pasted text')
        .replace(/[\\/:*?"<>|]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 60) || 'Pasted text';
    let name = `${base}.${ext}`;
    for (let n = 2; taken.has(name); n++) name = `${base} ${n}.${ext}`;
    const rec: HtmlFile = { id: newId(), name, html: text, addedAt: Date.now() };
    files = [rec, ...files];
    draft = '';
    pasteBox.value = '';
    paintCompose();
    // Transition into the loading state & start the worker BEFORE awaiting IndexedDB persistence.
    select(rec);
    say('Text added', 'ok');
    await saveFile(rec);
  };

  /** Paste outside any field: the clipboard's text becomes a new file immediately. */
  const onPaste = (ev: ClipboardEvent) => {
    const t = ev.target as HTMLElement | null;
    if (t?.closest?.('input, textarea, [contenteditable=""], [contenteditable="true"]') || inputPane.contains(t))
      return;
    const text = ev.clipboardData?.getData('text/plain') || '';
    if (!text.trim()) return;
    ev.preventDefault();
    addText(text);
  };
  document.addEventListener('paste', onPaste);

  fileInput.addEventListener('change', () => {
    const list = Array.from(fileInput.files || []);
    fileInput.value = '';
    addFiles(list);
  });

  const hasFiles = (ev: DragEvent) => Array.from(ev.dataTransfer?.types || []).includes('Files');
  let dragTimer = 0;
  const dragOff = () => {
    clearTimeout(dragTimer);
    delete root.dataset.drop;
  };
  const onDragOver = (ev: DragEvent) => {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy';
    root.dataset.drop = '';
    clearTimeout(dragTimer);
    dragTimer = window.setTimeout(dragOff, 250);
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

  /* ---------- tools, worker execution, size, bar, tabs ---------- */

  const label = (id: ToolId) => TOOLS.find((t) => t.id === id)!.label;

  const applyRun = (result: ToolRun | null) => {
    run = result;
    if (scope !== 'all' && !run?.steps.some((s) => s.id === scope)) scope = 'all';
    paintTools();
    paintHead();
    renderResult();
  };

  const recompute = () => {
    const f = selected;
    const my = ++runGen;
    runner.cancel();

    if (!f || composing) {
      applyRun(null);
      return;
    }

    const inputBytes = bytesOf(f.html);
    const isBig = inputBytes > BIG_INPUT;
    const lines = isBig ? countLines(f.html) : 0;
    const sizeHint = isBig ? `${kb(inputBytes)} (${lines.toLocaleString()} lines)` : kb(inputBytes);
    const activeTools = TOOLS.filter((t) => settings.tools[t.id]);

    // Always hide the start overlay immediately so the loading screen is never covered!
    compose.hidden = true;
    delete root.dataset.empty;

    diffGen++;
    diff?.cleanUp();
    diff = null;

    const busy = busyView(
      `Minifying ${f.name}…`,
      activeTools.length ? `${activeTools[0].label} · ${sizeHint}` : sizeHint,
      { now: isBig, indeterminate: !activeTools.length },
    );
    diffPane.replaceChildren(busy.el);

    const onProgress = (p: ToolProgress) => {
      if (closed || my !== runGen) return;
      const pct = Math.round(((p.index + 0.5) / Math.max(1, p.total)) * 90) + 6;
      busy.update(`${label(p.id)} · ${sizeHint}`, pct);
    };

    const kickOff = () => {
      if (closed || my !== runGen || selected !== f) return;
      runner.run(f.html, { ...settings.tools }, { ...settings.chars }, onProgress).then((result) => {
        if (closed || my !== runGen || selected !== f || !result) return;
        applyRun(result);
      });
    };

    // For large inputs, let the browser paint the loading animation before running (guarantees frame-0 feedback even in fallback environments).
    if (isBig) {
      afterPaint().then(kickOff);
    } else {
      kickOff();
    }
  };

  const paintTools = () => {
    toolBtns.forEach((b) => {
      const id = b.dataset.tool as ToolId;
      b.setAttribute('aria-checked', String(settings.tools[id]));
      const step = run?.steps.find((s) => s.id === id);
      (b.querySelector(`.${CLS}-delta`) as HTMLElement).textContent = step ? deltaText(step) : '';
    });
    paintChars();
    outBox.hidden = !run;
    copyBtn.disabled = downloadBtn.disabled = !run;
  };

  const paintHead = () => {
    run && !composing ? delete head.dataset.empty : (head.dataset.empty = '');
    head.dataset.mode = viewMode;
    viewSeg
      .querySelectorAll<HTMLElement>('[data-mode]')
      .forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === viewMode)));
    seg
      .querySelectorAll<HTMLElement>('[data-style]')
      .forEach((b) => b.setAttribute('aria-checked', String(b.dataset.style === diffStyle)));
    // Diff layout toggle only applies in Diff mode when not editing side-by-side.
    seg.hidden = viewMode !== 'diff' || editing;
    tabs.hidden = viewMode !== 'diff';
    editBtn.setAttribute('aria-pressed', String(editing));
    if (!run || !selected) return;
    docName.textContent = selected.name;
    const t = titleOf(selected.html.slice(0, 64 * 1024), '');
    docName.title = t ? `${selected.name}\n${t}` : selected.name;

    const before = bytesOf(selected.html);
    const after = run.bytes;
    const saved = before - after;
    const pct = before ? Math.round((Math.abs(saved) / before) * 100) : 0;
    const over = after > CLIP_BYTES;
    size.innerHTML =
      `<span class="${M}-after" data-level="${over ? 'error' : 'ok'}">${kb(after)}</span>` +
      `<span class="${M}-before">from ${kb(before)}</span>` +
      (run.steps.length
        ? `<span class="${M}-saved"${saved < 0 ? ' data-grew' : ''}>${esc(deltaText({ before, after }))}${saved ? ` · ${pct}% ${saved > 0 ? 'smaller' : 'larger'}` : ''}</span>`
        : `<span class="${M}-before">No tools on</span>`) +
      `<span class="${M}-clip" data-level="${over ? 'error' : 'ok'}">${over ? 'Over 102 KB: Gmail will clip it' : after < CLIP_BYTES / 2 ? 'Gmail clips at 102 KB' : `${kb(CLIP_BYTES - after)} under Gmail’s 102 KB clip`}</span>`;
    size.title = `${before.toLocaleString()} bytes → ${after.toLocaleString()} bytes`;

    // Bar: the original plus anything a tool added, as kept + each tool's saving.
    const grown = run.steps.reduce((n, s) => n + Math.max(0, s.after - s.before), 0);
    const total = Math.max(1, before + grown);
    bar.innerHTML = '';
    bar.dataset.scope = viewMode === 'diff' ? scope : 'all';
    const kept = h('i', 'is-kept');
    kept.style.flexGrow = String(after / total);
    kept.title = `Left: ${kb(after)}`;
    bar.appendChild(kept);
    const cuts: string[] = [];
    run.steps.forEach((s) => {
      const cut = s.before - s.after;
      if (cut <= 0) return;
      const segEl = h('i');
      segEl.style.flexGrow = String(cut / total);
      segEl.style.setProperty('--seg', TOOL_COLOR[s.id]);
      segEl.title = `${label(s.id)}: ${deltaText(s)} (click to inspect diff)`;
      segEl.dataset.tool = s.id;
      if (viewMode === 'diff' && scope === s.id) segEl.dataset.current = '';
      segEl.addEventListener('click', () => {
        scope = s.id;
        setViewMode('diff');
      });
      bar.appendChild(segEl);
      cuts.push(`${label(s.id)} ${deltaText(s)}`);
    });
    bar.setAttribute('aria-label', `${kb(after)} left of ${kb(before)}${cuts.length ? `; ${cuts.join(', ')}` : ''}`);

    // Tabs: All changes, then each tool that ran, with what it saved (Diff mode).
    tabs.innerHTML = '';
    const tab = (id: Scope, text: string, delta: string, title: string, color?: string) => {
      const b = h(
        'button',
        `${M}-tab`,
        `${color ? `<i class="${M}-dot"></i>` : ''}<span></span>${delta ? `<span class="${CLS}-delta">${esc(delta)}</span>` : ''}`,
      );
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.dataset.scope = id;
      b.setAttribute('aria-selected', String(scope === id));
      b.tabIndex = scope === id ? 0 : -1;
      b.title = title;
      color && b.style.setProperty('--seg', color);
      (b.querySelector('span') as HTMLElement).textContent = text;
      b.addEventListener('click', () => setScope(id));
      tabs.appendChild(b);
    };
    tab(
      'all',
      'All changes',
      run.steps.length ? deltaText({ before, after }) : '',
      'The file as added, next to the output with every tool on',
    );
    run.steps.forEach((s) =>
      tab(s.id, label(s.id), deltaText(s), `Just before ${label(s.id)}, next to just after it`, TOOL_COLOR[s.id]),
    );
  };

  // Left/right walks the tabs (and shows each).
  tabs.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft' && ev.key !== 'Home' && ev.key !== 'End') return;
    const all = Array.from(tabs.querySelectorAll<HTMLElement>(`.${M}-tab`));
    const at = all.findIndex((b) => b.dataset.scope === scope);
    const next =
      ev.key === 'Home'
        ? 0
        : ev.key === 'End'
          ? all.length - 1
          : (at + (ev.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length;
    ev.preventDefault();
    setScope(all[next].dataset.scope as Scope);
    (tabs.querySelector(`[data-scope="${all[next].dataset.scope}"]`) as HTMLElement | null)?.focus();
  });

  const setViewMode = (mode: MinifyViewMode) => {
    if (mode === viewMode) {
      paintHead();
      renderResult();
      return;
    }
    viewMode = mode;
    try {
      globalThis.localStorage?.setItem(VIEW_MODE_KEY, mode);
    } catch {
      // private mode
    }
    paintHead();
    renderResult();
  };

  const setScope = (next: Scope) => {
    if (next === scope && viewMode === 'diff') return;
    scope = next;
    if (viewMode !== 'diff') {
      viewMode = 'diff';
      try {
        globalThis.localStorage?.setItem(VIEW_MODE_KEY, 'diff');
      } catch {
        // private mode
      }
    }
    paintHead();
    renderResult();
  };

  const setDiffStyle = (style: DiffStyleMode) => {
    if (style === diffStyle) return;
    diffStyle = style;
    storeDiffStyle(style);
    paintHead();
    sides.dataset.style = style;
    diff && !editing && viewMode === 'diff' ? diff.setDiffStyle(style) : renderResult();
  };

  /* ---------- output & diff rendering ---------- */

  const sides = h('div', `${M}-sides`, '<span></span><span></span>');

  const compared = (): { before: string; after: string } | null => {
    if (!run || !selected) return null;
    if (scope === 'all') return { before: selected.html, after: run.html };
    const i = run.steps.findIndex((s) => s.id === scope);
    if (i < 0) return null;
    return { before: i ? run.steps[i - 1].html : selected.html, after: run.steps[i].html };
  };

  const renderFinalOutput = () => {
    if (!run || !selected) return;
    const html = run.html;
    const lines = countLines(html);
    const cardEl = h('div', `${M}-out-card`);
    const outBar = h('div', `${M}-out-bar`);
    const meta = h(
      'span',
      `${M}-out-meta`,
      `Final output · ${kb(run.bytes)} · ${plural(lines, 'line')}`,
    );
    const wrapBtn = h('button', `${M}-out-btn`, 'Wrap');
    wrapBtn.type = 'button';
    wrapBtn.setAttribute('aria-pressed', String(wrapOutput));
    wrapBtn.title = 'Toggle line wrapping';

    const quickCopy = h('button', `${M}-out-btn`, `${uiIcon('copy')}<span>Copy</span>`);
    quickCopy.type = 'button';
    quickCopy.title = 'Copy final HTML';
    let quickTimer = 0;
    quickCopy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(output());
        quickCopy.innerHTML = `${uiIcon('check')}<span>Copied</span>`;
        clearTimeout(quickTimer);
        quickTimer = window.setTimeout(() => (quickCopy.innerHTML = `${uiIcon('copy')}<span>Copy</span>`), 1400);
      } catch {
        say('Couldn’t copy', 'error');
      }
    });

    outBar.append(meta, wrapBtn, quickCopy);
    const pre = h('pre', `${M}-code`);
    pre.dataset.wrap = wrapOutput ? '1' : '0';
    if (run.bytes <= MAX_HIGHLIGHT_BYTES) {
      pre.innerHTML = highlightHtmlFast(html);
    } else {
      pre.textContent = html;
    }

    wrapBtn.addEventListener('click', () => {
      wrapOutput = !wrapOutput;
      pre.dataset.wrap = wrapOutput ? '1' : '0';
      wrapBtn.setAttribute('aria-pressed', String(wrapOutput));
      try {
        globalThis.localStorage?.setItem(WRAP_KEY, wrapOutput ? '1' : '0');
      } catch {
        // private mode
      }
    });

    cardEl.append(outBar, pre);
    diffPane.replaceChildren(cardEl);
  };

  const renderResult = () => {
    diffGen++;
    diff?.cleanUp();
    diff = null;
    diffPane.innerHTML = '';
    composing || !run ? (root.dataset.empty = '') : delete root.dataset.empty;
    if (!loaded && !selected) {
      head.dataset.empty = '';
      const busy = busyView('Opening your files…', '', { indeterminate: true });
      diffPane.appendChild(busy.el);
      return;
    }
    compose.hidden = !(composing || !run || !selected);
    if (composing || !run || !selected) {
      head.dataset.empty = '';
      paintCompose();
      return;
    }

    // Default right-side view: instant Final Output!
    if (viewMode === 'output') {
      renderFinalOutput();
      return;
    }

    // Diff view (when explicitly selected):
    if (!run.steps.length) {
      diffPane.appendChild(h('div', `${M}-note`, 'Turn on a tool to see what it changes.'));
      return;
    }
    const pair = compared()!;
    const [l, r] = Array.from(sides.children) as HTMLElement[];
    const beforeBytes = bytesOf(pair.before);
    const afterBytes = bytesOf(pair.after);
    l.textContent =
      scope === 'all' ? `Original · ${kb(beforeBytes)}` : `Before ${label(scope)} · ${kb(beforeBytes)}`;
    r.textContent = scope === 'all' ? `Output · ${kb(afterBytes)}` : `After ${label(scope)} · ${kb(afterBytes)}`;
    const style: DiffStyleMode = editing ? 'unified' : diffStyle;
    sides.dataset.style = style;
    const host = h('div', `${M}-diff`);
    const totalDiffBytes = beforeBytes + afterBytes;
    const busy = busyView(`Building diff for ${selected.name}…`, run.steps.map((st) => label(st.id)).join(' · '), {
      now: totalDiffBytes > BIG_INPUT,
      indeterminate: true,
    });
    busy.el.dataset.over = '';
    diffPane.append(sides, host, busy.el);

    const path = /\.html$/i.test(selected.name) ? selected.name : `${selected.name.replace(/\.(htm|vm)$/i, '')}.html`;
    const my = ++diffGen;
    (diffModule = diffModule || import('../workspace/ui/diffView'))
      .then(async ({ mountPierreDiff }) => {
        await afterPaint();
        if (closed || my !== diffGen) return;
        diff = mountPierreDiff(host, {
          path,
          before: pair.before,
          after: pair.after,
          diffStyle: style,
          emptyText:
            scope === 'all'
              ? 'The tools changed nothing in this file.'
              : `${label(scope as ToolId)} had nothing to change in this file.`,
          options: {
            overflow: 'wrap',
            disableFileHeader: true,
            lineDiffType: totalDiffBytes > MAX_WORD_DIFF_BYTES ? 'none' : 'word-alt',
            hunkSeparators: 'line-info',
          },
        });
        if (host.querySelector('.mjws-diff-empty')) sides.remove();
        await untilDrawn(host);
        busy.el.remove();
      })
      .catch(() => {
        if (closed || my !== diffGen) return;
        busy.el.remove();
        sides.remove();
        host.replaceWith(h('div', `${M}-note`, 'The diff view couldn’t load. Reload the page to try again.'));
      });
  };

  /* ---------- edit input ---------- */

  let editing = false;
  try {
    editing = globalThis.localStorage?.getItem(EDIT_KEY) === '1';
  } catch {
    // private mode
  }
  let editorHandle: MountedEditorHandle | null = null;
  /** Each file as it was when first opened here this visit (Revert). */
  const originals = new Map<string, string>();
  let typingTimer = 0;
  let saveTimer = 0;
  let unsaved: HtmlFile | null = null;

  const flushSave = () => {
    clearTimeout(saveTimer);
    if (unsaved) saveFile(unsaved);
    unsaved = null;
  };

  const paintInputHead = () => {
    if (!selected) return;
    (inputHead.firstChild as HTMLElement).textContent = `Input · ${kb(bytesOf(selected.html))}`;
    revertBtn.hidden = originals.get(selected.id) === undefined || originals.get(selected.id) === selected.html;
  };

  const mountInput = () => {
    editorHandle?.cleanUp();
    editorHandle = null;
    const f = selected;
    inputPane.hidden = !(editing && f && !composing);
    if (!editing || !f || composing) return;
    originals.has(f.id) || originals.set(f.id, f.html);
    paintInputHead();
    const path = /\.html$/i.test(f.name) ? f.name : `${f.name.replace(/\.(htm|vm)$/i, '')}.html`;
    const host = editorHost;
    (diffModule = diffModule || import('../workspace/ui/diffView'))
      .then(({ mountPierreEditor }) => {
        if (closed || selected !== f || !editing || editorHandle) return;
        editorHandle = mountPierreEditor(host, {
          path,
          contents: f.html,
          onChange: (text) => {
            if (selected !== f) return;
            f.html = text;
            clearTimeout(typingTimer);
            typingTimer = window.setTimeout(() => {
              if (closed || selected !== f) return;
              recompute();
              paintInputHead();
              const row = fileList.children[files.indexOf(f)];
              const num = row?.querySelector(`.${CLS}-num`);
              num && (num.textContent = kb(bytesOf(f.html)));
            }, 250);
            unsaved = f;
            clearTimeout(saveTimer);
            saveTimer = window.setTimeout(flushSave, 800);
          },
        });
      })
      .catch(() => {
        host.replaceChildren(h('div', `${M}-note`, 'The editor couldn’t load. Reload the page to try again.'));
      });
  };

  const setComposing = (on: boolean) => {
    textBtn.setAttribute('aria-pressed', String(on));
    if (on && !composing) {
      composing = true;
      paintFiles();
      paintHead();
      renderResult();
      mountInput();
    } else if (!on && composing) {
      composing = false;
      snippetMode = false;
      paintFiles();
      recompute();
      mountInput();
    }
    if (on && snippetMode) pasteBox.focus();
  };

  const setEditing = (on: boolean) => {
    if (on === editing) return;
    editing = on;
    try {
      globalThis.localStorage?.setItem(EDIT_KEY, on ? '1' : '0');
    } catch {
      // private mode
    }
    paintHead();
    renderResult();
    mountInput();
    if (on)
      editorHandle
        ? editorHandle.focus()
        : diffModule?.then(() => editorHandle?.ready.then(() => editorHandle?.focus()));
  };

  revertBtn.addEventListener('click', () => {
    const f = selected;
    const was = f ? originals.get(f.id) : undefined;
    if (!f || was === undefined) return;
    f.html = was;
    unsaved = f;
    flushSave();
    paintFiles();
    recompute();
    mountInput();
  });

  /* ---------- copy, download ---------- */

  const output = () => run?.html ?? '';

  let copiedTimer = 0;
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(output());
      copyBtn.innerHTML = `${uiIcon('check')}<span>Copied</span>`;
      clearTimeout(copiedTimer);
      copiedTimer = window.setTimeout(() => (copyBtn.innerHTML = `${uiIcon('copy')}<span>Copy HTML</span>`), 1400);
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

  /* ---------- open / close ---------- */

  const onKey = (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape' || ev.defaultPrevented) return;
    if ((document.activeElement as HTMLElement | null)?.dataset?.armed !== undefined) return;
    if (inputPane.contains(ev.target as Node)) return;
    if (composing && files.length) {
      ev.stopPropagation();
      ev.preventDefault();
      setComposing(false);
      return;
    }
    if (snippetMode && !files.length) {
      ev.stopPropagation();
      ev.preventDefault();
      setSnippetMode(false);
      return;
    }
    ev.stopPropagation();
    close();
  };
  document.addEventListener('keydown', onKey, true);

  const close = () => {
    if (closed) return;
    closed = true;
    runner.dispose();
    diffGen++;
    diff?.cleanUp();
    diff = null;
    clearTimeout(typingTimer);
    clearTimeout(draftMeasureTimer);
    flushSave();
    editorHandle?.cleanUp();
    editorHandle = null;
    clearTimeout(copiedTimer);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('dragenter', onDragOver);
    window.removeEventListener('dragover', onDragOver);
    window.removeEventListener('drop', onDrop);
    document.removeEventListener('paste', onPaste);
    clearTimeout(dragTimer);
    root.remove();
    onClose();
  };

  paintTools();
  paintHead();
  renderResult();
  mountInput();
  loadFiles().then((list) => {
    if (closed) return;
    const ids = new Set(files.map((f) => f.id));
    files = [...files, ...list.filter((f) => !ids.has(f.id))];
    loaded = true;
    selected ? paintFiles() : select(files[0] || null);
  });

  return { close, addFiles, addText, output, compared, setScope, setViewMode };
}

/** The command (`cmdMinify`) and its event, for the address bar. */
export default function loadMinify(editor: Editor) {
  let page: MinifyPage | null = null;
  editor.Commands.add(cmdMinify, {
    run() {
      if (page) return page;
      page = openMinify(editor, () => {
        page = null;
        editor.stopCommand(cmdMinify);
        editor.trigger(evMinify, false);
      });
      editor.trigger(evMinify, true);
      return page;
    },
    stop() {
      page?.close();
    },
  });
}
