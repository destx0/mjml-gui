/**
 * Minify: the Email checker's tools with what they change on show. The same
 * files and the same tool switches as the checker (settings are shared), and
 * in place of the client previews a side-by-side @pierre/diffs view of the
 * email before and after, with the bytes each tool saved.
 *
 *   files + tools   | name                       Split · Unified  ×
 *                   | 31.0 KB  from 48.2 KB  −17.2 KB · 36% smaller
 *   Copy · ⤓        | ▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇░░░░░▒▒▒▒   (kept, then each tool's saving)
 *                   | All changes · Fix characters −0.4 KB · Minify −13 KB
 *                   | ┌ before ─────────┬ after ──────────┐
 *                   | │                 │                 │
 *
 * "All changes" compares the file with the output; a tool's tab compares the
 * email just before that tool with just after it, so each saving can be read
 * on its own. The bar is the original size (plus anything a tool added):
 * what's left, then a segment per tool that saved bytes, in that tab's colour.
 */
import type { Editor } from 'grapesjs';
import { uiIcon } from '../icons';
import { downloadFile } from '../exportFiles';
import { brandBar } from '../workspace/ui/appMenu';
import { DiffStyleMode, readDiffStyle, storeDiffStyle } from '../workspace/ui/diffStyle';
import type { MountedDiffHandle, MountedEditorHandle } from '../workspace/ui/diffView';
import { clearAllButton } from './clearAll';
import { ensureCss, exampleButton } from './page';
import { HtmlFile, PageSettings, clearFiles, deleteFile, isHtmlFile, loadFiles, loadSettings, saveFile, saveSettings } from './store';
import { CHAR_GROUPS, CharOptionId, DEFAULT_CHARS, TOOLS, ToolId, ToolRun, bytesOf, charOptionLive, deltaText, runTools, titleOf } from './tools';
import { DEFAULT_VARIANT } from '../clientPreview/clients';

export const cmdMinify = 'mah-minify';
/** `(open: boolean)`: for the address bar. */
export const evMinify = 'mah:minify';

/** The checker's classes (rails, files, tools, buttons) are reused as they are. */
const CLS = 'mht';
const M = 'mhm';
/** Gmail clips messages over this. */
const CLIP_BYTES = 102 * 1024;

/** Each tool's colour in the bar and on its tab (Everforest accents). */
const TOOL_COLOR: Record<ToolId, string> = {
  chars: 'var(--mj-override)',
  widows: 'var(--mj-warn)',
  inline: 'var(--mj-pad, var(--mj-success))',
  unused: 'var(--mj-success)',
  minify: 'var(--mj-accent)',
};

const esc = (text: string) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const kb = (bytes: number) => `${(bytes / 1000).toFixed(bytes < 10000 ? 1 : 0)} KB`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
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
.${M}-head { position: relative; z-index: 1; flex: none; display: grid; gap: 8px; padding: 10px 16px 0; }
.${M}-head[data-empty] > :not(.${M}-top), .${M}-head[data-empty] .${M}-top > :not(.${M}-close) { display: none; }
.${M}-head[data-empty] .${M}-top { justify-content: flex-end; }
.${M}-top { display: flex; align-items: center; gap: 10px; min-width: 0; min-height: 28px; }
.${M}-top .${CLS}-doc { flex: 0 1 auto; width: auto; max-width: 34%; font-size: 13px; }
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
.${M}-bar { display: flex; gap: 2px; height: 4px; }
.${M}-bar i { display: block; min-width: 2px; border-radius: 2px; background: var(--seg); transition: flex-grow .3s cubic-bezier(.2, .8, .2, 1), opacity .14s; cursor: pointer; }
.${M}-bar i.is-kept { --seg: var(--mj-bg-3); cursor: default; }
.${M}-bar:hover i:not(:hover):not(.is-kept) { opacity: .55; }
.${M}-bar[data-scope]:not([data-scope="all"]) i:not([data-current]):not(.is-kept) { opacity: .35; }
@media (prefers-reduced-motion: reduce) { .${M}-bar i { transition: none; } }

/* Tabs: All changes, then each tool that ran */
.${M}-tabs { display: flex; align-items: flex-end; gap: 2px; min-width: 0; margin: 0 -2px; overflow-x: auto; scrollbar-width: none; box-shadow: inset 0 -1px 0 var(--mj-line); }
.${M}-tabs::-webkit-scrollbar { display: none; }
.${M}-tab { flex: none; display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 9px; border: 0; border-bottom: 2px solid transparent; background: none; color: var(--mj-fg-3); cursor: pointer; white-space: nowrap; transition: color .12s, border-color .12s; }
.${M}-tab:hover { color: var(--mj-fg); }
.${M}-tab[aria-selected="true"] { color: var(--mj-fg); border-bottom-color: var(--mj-fg); font-weight: 500; }
.${M}-tab .${M}-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--seg); }
.${M}-tab .${CLS}-delta { font-weight: 400; }
.${M}-tab[aria-selected="true"] .${CLS}-delta { color: var(--mj-fg-2); }

/* The diff */
.${M}-body { flex: 1; min-height: 0; display: flex; }
.${M}-pane { flex: 1; min-width: 0; overflow: auto; padding: 10px 16px 20px; }
.${M}-input { flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: auto; padding: 10px 0 20px 16px; }
.${M}-input[hidden] { display: none; }
.${M}-input:not([hidden]) + .${M}-pane { padding-left: 12px; }
.${M}-input-head { display: flex; align-items: center; justify-content: space-between; min-height: 20px; padding: 0 2px 6px; color: var(--mj-fg-3); font-size: 11px; font-weight: 600; }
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

/** What's compared: the file with the output, or one tool's step. */
type Scope = 'all' | ToolId;

export interface MinifyPage {
  close: () => void;
  /** Add files (drop or picker). Test seam. */
  addFiles: (files: File[]) => Promise<void>;
  /** Add typed or pasted text as a new file (empty: opens the editor on it). Test seam. */
  addText: (text?: string) => Promise<void>;
  /** The output of the selected file with the tools on. */
  output: () => string;
  /** The two sides on show. Test seam. */
  compared: () => { before: string; after: string } | null;
  /** Pick what's compared. Test seam. */
  setScope: (scope: Scope) => void;
}

export function openMinify(editor: Editor, onClose: () => void = () => undefined): MinifyPage {
  ensureMinifyCss();
  // The checker's settings: the same tools are on here and there.
  const settings: PageSettings = loadSettings(DEFAULT_VARIANT);
  let files: HtmlFile[] = [];
  let selected: HtmlFile | null = null;
  let run: ToolRun | null = null;
  let scope: Scope = 'all';
  let diffStyle: DiffStyleMode = readDiffStyle();
  let diff: MountedDiffHandle | null = null;
  let diffModule: Promise<typeof import('../workspace/ui/diffView')> | null = null;
  /** Bumped per diff: a slow load never lands over a newer one. */
  let diffGen = 0;
  let closed = false;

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
  textBtn.title = 'New from text: type or paste HTML or Velocity (or paste anywhere here)';
  textBtn.setAttribute('aria-label', 'New from text');
  textBtn.addEventListener('click', () => addText());
  const clearAll = clearAllButton(CLS, () => removeAll());
  filesHead.append(clearAll.el, textBtn, addBtn);
  const fileList = h('div', `${CLS}-filelist`);
  /* Fix characters' settings: detergent's options, in groups, under its row. */
  const CHARS_OPEN_KEY = 'mahmail.minify.charsOpen';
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
      const b = h('button', `${M}-opt`, `<span class="${M}-sw"></span><span class="${M}-opt-name">${esc(info.label)}</span>`);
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
  /** A setting changed: save, and show what Fix characters now does. */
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
      const why = info.overridden && settings.chars[info.overridden] ? ` (no effect while “${charLabel(info.overridden)}” is on)` : info.under && !settings.chars[info.under] ? ` (needs “${charLabel(info.under)}”)` : '';
      b.title = `${info.title}${why}${off ? '\nFix characters is off.' : ''}`;
    });
    charsReset.hidden = (Object.keys(DEFAULT_CHARS) as CharOptionId[]).every((k) => settings.chars[k] === DEFAULT_CHARS[k]);
  };
  const charLabel = (id: CharOptionId) => CHAR_GROUPS.flatMap((g) => g.items).find((i) => i.id === id)!.label;
  let charsOpen = true;
  try {
    charsOpen = globalThis.localStorage?.getItem(CHARS_OPEN_KEY) !== '0';
  } catch {
    // private mode
  }
  setCharsOpen(charsOpen);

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
      // Turning a tool on shows what it does; turning off the one on show goes back to all.
      if (settings.tools[t.id]) scope = t.id;
      else if (scope === t.id) scope = 'all';
      recompute();
    });
    if (t.id !== 'chars') {
      toolsBox.appendChild(b);
      return b;
    }
    // Fix characters: its settings open under it.
    const row = h('div', `${M}-toolrow`);
    row.append(b, charsToggle);
    toolsBox.append(row, charsPanel);
    return b;
  });
  const leftScroll = h('div', `${CLS}-scroll`);
  leftScroll.append(brandBar(editor, () => close()), filesHead, fileList, toolsBox, fileInput);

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

  /* --- main: size, bar, tabs, diff --- */
  const main = h('main', `${M}-main`);
  const head = h('header', `${M}-head`);
  const top = h('div', `${M}-top`);
  const docName = h('div', `${CLS}-doc`);
  const seg = h('span', `${CLS}-seg`);
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-label', 'Diff layout');
  const styleBtn = (style: DiffStyleMode, label: string, title: string) => {
    const b = h('button', '', label);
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
  editBtn.title = 'Edit the email here and watch the output, sizes and changes follow as you type';
  editBtn.addEventListener('click', () => setEditing(!editing));
  const size = h('div', `${M}-size`);
  top.append(docName, size, editBtn, seg, closeBtn);

  const bar = h('div', `${M}-bar`);
  bar.setAttribute('role', 'img');
  const tabs = h('div', `${M}-tabs`);
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Compare');
  head.append(top, bar, tabs);

  const body = h('div', `${M}-body`);
  // Edit input: the email, editable, beside the changes.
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
  main.append(head, body);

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
      row.setAttribute('aria-current', String(f === selected));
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
    // A file added again under the same name replaces the one in the list.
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
    say(`${plural(html.length, 'file')} added`, 'ok');
    select(first);
  };
  /** Text typed or pasted in: a new file, "Pasted text.html", "Pasted text 2.html"… */
  const addText = async (text = '') => {
    const velocity = /#(if|foreach|set|macro)\s*\(|\$!?\{?[A-Za-z]/.test(text) && !/<html[\s>]/i.test(text);
    const ext = velocity ? 'vm' : 'html';
    const taken = new Set(files.map((f) => f.name));
    let name = `Pasted text.${ext}`;
    for (let n = 2; taken.has(name); n++) name = `Pasted text ${n}.${ext}`;
    const rec: HtmlFile = { id: newId(), name, html: text, addedAt: Date.now() };
    await saveFile(rec);
    if (closed) return;
    files = [rec, ...files];
    select(rec);
    if (text) return say('Text added', 'ok');
    // An empty file: straight into the editor to type or paste into.
    if (!editing) return setEditing(true);
    diffModule?.then(() => editorHandle?.ready.then(() => editorHandle?.focus()));
  };
  /** Paste outside any field: the clipboard's text becomes a new file. */
  const onPaste = (ev: ClipboardEvent) => {
    const t = ev.target as HTMLElement | null;
    if (t?.closest?.('input, textarea, [contenteditable=""], [contenteditable="true"]') || inputPane.contains(t)) return;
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

  /* ---------- tools, size, bar, tabs ---------- */

  const recompute = () => {
    run = selected ? runTools(selected.html, settings.tools, settings.chars) : null;
    if (scope !== 'all' && !run?.steps.some((s) => s.id === scope)) scope = 'all';
    paintTools();
    paintHead();
    renderDiff();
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

  const label = (id: ToolId) => TOOLS.find((t) => t.id === id)!.label;

  const paintHead = () => {
    run ? delete head.dataset.empty : (head.dataset.empty = '');
    seg.querySelectorAll<HTMLElement>('[data-style]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.style === diffStyle)));
    // While editing, the changes sit in half the width: one column.
    seg.hidden = editing;
    editBtn.setAttribute('aria-pressed', String(editing));
    if (!run || !selected) return;
    docName.textContent = selected.name;
    const t = titleOf(selected.html, '');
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
    bar.dataset.scope = scope;
    const kept = h('i', 'is-kept');
    kept.style.flexGrow = String(after / total);
    kept.title = `Left: ${kb(after)}`;
    bar.appendChild(kept);
    const cuts: string[] = [];
    run.steps.forEach((s) => {
      const cut = s.before - s.after;
      if (cut <= 0) return;
      const seg = h('i');
      seg.style.flexGrow = String(cut / total);
      seg.style.setProperty('--seg', TOOL_COLOR[s.id]);
      seg.title = `${label(s.id)}: ${deltaText(s)}`;
      seg.dataset.tool = s.id;
      if (scope === s.id) seg.dataset.current = '';
      seg.addEventListener('click', () => setScope(s.id));
      bar.appendChild(seg);
      cuts.push(`${label(s.id)} ${deltaText(s)}`);
    });
    bar.setAttribute('aria-label', `${kb(after)} left of ${kb(before)}${cuts.length ? `; ${cuts.join(', ')}` : ''}`);

    // Tabs: All changes, then each tool that ran, with what it saved.
    tabs.innerHTML = '';
    const tab = (id: Scope, text: string, delta: string, title: string, color?: string) => {
      const b = h('button', `${M}-tab`, `${color ? `<i class="${M}-dot"></i>` : ''}<span></span>${delta ? `<span class="${CLS}-delta">${esc(delta)}</span>` : ''}`);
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
    tab('all', 'All changes', run.steps.length ? deltaText({ before, after }) : '', 'The file as added, next to the output with every tool on');
    run.steps.forEach((s) => tab(s.id, label(s.id), deltaText(s), `Just before ${label(s.id)}, next to just after it`, TOOL_COLOR[s.id]));
  };

  // Left/right walks the tabs (and shows each).
  tabs.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft' && ev.key !== 'Home' && ev.key !== 'End') return;
    const all = Array.from(tabs.querySelectorAll<HTMLElement>(`.${M}-tab`));
    const at = all.findIndex((b) => b.dataset.scope === scope);
    const next = ev.key === 'Home' ? 0 : ev.key === 'End' ? all.length - 1 : (at + (ev.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length;
    ev.preventDefault();
    setScope(all[next].dataset.scope as Scope);
    (tabs.querySelector(`[data-scope="${all[next].dataset.scope}"]`) as HTMLElement | null)?.focus();
  });

  const setScope = (next: Scope) => {
    if (next === scope) return;
    scope = next;
    paintHead();
    renderDiff();
  };

  const setDiffStyle = (style: DiffStyleMode) => {
    if (style === diffStyle) return;
    diffStyle = style;
    storeDiffStyle(style);
    paintHead();
    sides.dataset.style = style;
    diff && !editing ? diff.setDiffStyle(style) : renderDiff();
  };

  /* ---------- the diff ---------- */

  const sides = h('div', `${M}-sides`, '<span></span><span></span>');

  const compared = (): { before: string; after: string } | null => {
    if (!run || !selected) return null;
    if (scope === 'all') return { before: selected.html, after: run.html };
    const i = run.steps.findIndex((s) => s.id === scope);
    if (i < 0) return null;
    return { before: i ? run.steps[i - 1].html : selected.html, after: run.steps[i].html };
  };

  const renderDiff = () => {
    diffGen++;
    diff?.cleanUp();
    diff = null;
    diffPane.innerHTML = '';
    run ? delete root.dataset.empty : (root.dataset.empty = '');
    if (!run || !selected) {
      head.dataset.empty = '';
      const empty = h('div', `${CLS}-empty`);
      const b = h('button', `${CLS}-drop`, `${uiIcon('upload')}<strong>Drop HTML or .vm files</strong><span>.html, .htm or .vm · or <u>choose files</u></span>`);
      b.type = 'button';
      b.addEventListener('click', () => fileInput.click());
      const t = h('button', `${CLS}-example`, `${uiIcon('tText')}<span>Type or paste text</span>`);
      t.type = 'button';
      t.title = 'Start from text: HTML or Velocity. Pasting anywhere here works too.';
      t.addEventListener('click', () => addText());
      empty.append(b, t, exampleButton(addFiles));
      diffPane.appendChild(empty);
      return;
    }
    if (!run.steps.length) {
      diffPane.appendChild(h('div', `${M}-note`, 'Turn on a tool to see what it changes.'));
      return;
    }
    const pair = compared()!;
    const [l, r] = Array.from(sides.children) as HTMLElement[];
    l.textContent = scope === 'all' ? `Original · ${kb(bytesOf(pair.before))}` : `Before ${label(scope)} · ${kb(bytesOf(pair.before))}`;
    r.textContent = scope === 'all' ? `Output · ${kb(bytesOf(pair.after))}` : `After ${label(scope)} · ${kb(bytesOf(pair.after))}`;
    const style: DiffStyleMode = editing ? 'unified' : diffStyle;
    sides.dataset.style = style;
    const host = h('div', `${M}-diff`);
    diffPane.append(sides, host);
    // .vm and .htm highlight as HTML.
    const path = /\.html$/i.test(selected.name) ? selected.name : `${selected.name.replace(/\.(htm|vm)$/i, '')}.html`;
    const my = ++diffGen;
    // @pierre/diffs loads with the first diff (it's not needed anywhere else on the way here).
    (diffModule = diffModule || import('../workspace/ui/diffView'))
      .then(({ mountPierreDiff }) => {
        if (closed || my !== diffGen) return;
        diff = mountPierreDiff(host, {
          path,
          before: pair.before,
          after: pair.after,
          diffStyle: style,
          emptyText: scope === 'all' ? 'The tools changed nothing in this file.' : `${label(scope as ToolId)} had nothing to change in this file.`,
          options: {
            // Minified lines run long: wrap them rather than scroll sideways.
            overflow: 'wrap',
            disableFileHeader: true,
            lineDiffType: 'word-alt',
            hunkSeparators: 'line-info',
          },
        });
        // The empty note replaces the view: no side labels over nothing.
        if (host.querySelector('.mjws-diff-empty')) sides.remove();
      })
      .catch(() => {
        if (closed || my !== diffGen) return;
        sides.remove();
        host.replaceWith(h('div', `${M}-note`, 'The diff view couldn’t load. Reload the page to try again.'));
      });
  };

  /* ---------- edit input ---------- */

  const EDIT_KEY = 'mahmail.minify.edit';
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
    inputPane.hidden = !(editing && f);
    if (!editing || !f) return;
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
            // Tools run once typing pauses; the file is saved a little later.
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

  const setEditing = (on: boolean) => {
    if (on === editing) return;
    editing = on;
    try {
      globalThis.localStorage?.setItem(EDIT_KEY, on ? '1' : '0');
    } catch {
      // private mode
    }
    paintHead();
    renderDiff();
    mountInput();
    if (on) editorHandle ? editorHandle.focus() : diffModule?.then(() => editorHandle?.ready.then(() => editorHandle?.focus()));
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
    // An armed Remove all takes Esc for itself (back to the icon).
    if ((document.activeElement as HTMLElement | null)?.dataset?.armed !== undefined) return;
    // Esc while editing is the editor's (it closes its search, drops a selection).
    if (inputPane.contains(ev.target as Node)) return;
    ev.stopPropagation();
    close();
  };
  document.addEventListener('keydown', onKey, true);

  const close = () => {
    if (closed) return;
    closed = true;
    diffGen++;
    diff?.cleanUp();
    diff = null;
    clearTimeout(typingTimer);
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
  renderDiff();
  mountInput();
  loadFiles().then((list) => {
    if (closed) return;
    const ids = new Set(files.map((f) => f.id));
    files = [...files, ...list.filter((f) => !ids.has(f.id))];
    selected ? paintFiles() : select(files[0] || null);
  });

  return { close, addFiles, addText, output, compared, setScope };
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
