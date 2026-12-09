import type { Editor } from 'grapesjs';
import { buildEml } from './eml';
import { EmlAddress, ParsedEml, decodeCharset, formatAddress, parseEml, previewHtml, readEmlFile } from './emlParse';
import { uiIcon } from './icons';
import { SendPart, SendRequest, isEmail, lastRecipients, postSend, recentRecipients, rememberRecipients, sendPayload, sendStatus } from './sendTest';

/**
 * Send test: a small mail client. Left, the emails you can send — the open
 * design plus .eml files dropped in (kept in IndexedDB, on this device only).
 * Right, the selected email: subject (editable), recipients, and its raw
 * source with the headers this send changes — or a rendered preview.
 *
 * Sending goes through `/api/send` (tools/mail-api.js), which always sends
 * from its verified address. The file's own To/Cc never receive the test;
 * they are one-click suggestions and are kept as `X-Original-To`.
 */
export const cmdSendPanel = 'mjml-send-panel';
/** Fired with `true` when the panel opens and `false` when it closes (the app's router puts it at /send). */
export const evSendPanel = 'mjml:send-panel';

const MAX_FILE = 10 * 1024 * 1024;
const DESIGN_ID = 'design';
const CLS = 'mjml-send';

/* ---------- library (IndexedDB, memory fallback) ---------- */

interface StoredEml {
  id: string;
  name: string;
  /** File bytes as a binary string. */
  raw: string;
  size: number;
  addedAt: number;
  sentAt?: number;
  /** Subject typed over the file's. */
  subject?: string;
}

const DB_NAME = 'mahmail-send';
const STORE = 'emls';
let memory: StoredEml[] = [];
let dbPromise: Promise<IDBDatabase | null> | undefined;

const openDb = () =>
  (dbPromise =
    dbPromise ||
    new Promise<IDBDatabase | null>((resolve) => {
      try {
        if (typeof indexedDB === 'undefined') return resolve(null);
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    }));

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = tx.onabort = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

export async function loadLibrary(): Promise<StoredEml[]> {
  const all = (await withStore<StoredEml[]>('readonly', (s) => s.getAll() as IDBRequest<StoredEml[]>)) ?? memory;
  return [...all].sort((a, b) => b.addedAt - a.addedAt);
}

async function saveEml(rec: StoredEml) {
  memory = [rec, ...memory.filter((m) => m.id !== rec.id)];
  await withStore('readwrite', (s) => void s.put(rec));
}

async function removeEml(id: string) {
  memory = memory.filter((m) => m.id !== id);
  await withStore('readwrite', (s) => void s.delete(id));
}

/* ---------- helpers ---------- */

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const node = document.createElement(tag);
  cls && (node.className = cls);
  text && (node.textContent = text);
  return node;
};

const iconButton = (icon: Parameters<typeof uiIcon>[0], title: string, cls: string) => {
  const b = el('button', cls);
  b.type = 'button';
  b.title = title;
  b.setAttribute('aria-label', title);
  b.innerHTML = uiIcon(icon);
  return b;
};

const fmtSize = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

const fmtSent = (t: number) => {
  const d = new Date(t);
  const now = new Date();
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return d.toDateString() === now.toDateString() ? `Sent ${time}` : `Sent ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
};

const addressOf = (from: string) => (from.match(/<([^>]+)>/)?.[1] || from).trim();
const sameAddr = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

interface Compiled {
  subject: string;
  html: string;
  text: string;
  inline: SendPart[];
  attachments: SendPart[];
  from: EmlAddress | null;
  to: EmlAddress[];
  cc: EmlAddress[];
  replyTo: EmlAddress[];
}

interface Item {
  id: string;
  name: string;
  size: number;
  sentAt?: number;
  /** Subject typed over the original. */
  subject?: string;
  stored?: StoredEml;
  compiled?: Compiled;
  /** Raw source as text, for the Source view. */
  source?: string;
  error?: string;
}

const fromParsed = (p: ParsedEml): Compiled => ({
  subject: p.subject,
  html: p.html,
  text: p.text,
  inline: p.inline,
  attachments: p.attachments,
  from: p.from,
  to: p.to,
  cc: p.cc,
  replyTo: p.replyTo,
});

/* ---------- styles ---------- */

const CSS = `
.${CLS}-modal .gjs-mdl-dialog { width: calc(100vw - 48px); max-width: 1120px; margin-top: 24px; }
.${CLS}-modal .gjs-mdl-content { padding: 0; }
.${CLS} {
  display: grid; grid-template-columns: 248px minmax(0, 1fr); height: min(720px, calc(100vh - 112px));
  font: 12px/1.5 var(--mj-font, sans-serif); color: var(--mj-fg);
}
:where(.${CLS}) :where(button) { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
.${CLS} svg { width: 14px; height: 14px; flex: none; display: block; }

/* Library */
.${CLS}-lib { display: flex; flex-direction: column; min-height: 0; border-right: 1px solid var(--mj-line); transition: background .15s; }
.${CLS}.is-drop .${CLS}-lib { background: var(--mj-accent-soft); }
.${CLS}-list { flex: 1; overflow: auto; padding: 8px; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 2px; }
.${CLS}-item { position: relative; border-radius: 8px; }
.${CLS}-item:hover { background: var(--mj-hover); }
.${CLS}-item.is-on { background: var(--mj-active); }
.${CLS}-pick { display: block; width: 100%; padding: 8px 30px 8px 10px; text-align: left; border-radius: 8px; }
.${CLS}-pick .s { display: block; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.${CLS}-pick .m { display: flex; gap: 8px; color: var(--mj-fg-3); margin-top: 1px; }
.${CLS}-pick .f { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.${CLS}-pick .t { flex: none; color: var(--mj-success); }
.${CLS}-pick .t.is-error { color: var(--mj-danger); }
.${CLS}-item.is-design .s { color: var(--mj-accent); }
.${CLS}-del {
  position: absolute; top: 7px; right: 6px; width: 22px; height: 22px; border-radius: 5px;
  display: grid; place-items: center; color: var(--mj-fg-3); opacity: 0;
}
.${CLS}-item:hover .${CLS}-del, .${CLS}-del:focus-visible { opacity: 1; }
.${CLS}-del:hover { background: var(--mj-active); color: var(--mj-fg); }
.${CLS}-del svg { width: 12px; height: 12px; }
.${CLS}-add {
  margin: 0 8px 8px; height: 52px; border-radius: 8px; border: 1px dashed var(--mj-line-2, var(--mj-line));
  display: flex; align-items: center; justify-content: center; gap: 8px; color: var(--mj-fg-3);
}
.${CLS}-add:hover, .${CLS}.is-drop .${CLS}-add { border-color: var(--mj-accent); color: var(--mj-accent); }

/* Message */
.${CLS}-pane { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.${CLS}-head { padding: 14px 16px 12px 20px; border-bottom: 1px solid var(--mj-line); display: grid; gap: 8px; }
.${CLS}-subj-row { display: flex; align-items: center; gap: 8px; min-height: 32px; }
.${CLS}-subj {
  flex: 1; min-width: 0; font-size: 15px; font-weight: 600; line-height: 1.35; letter-spacing: -.01em;
  outline: 0; border-radius: 4px; padding: 2px 4px; margin-left: -4px; cursor: text; overflow-wrap: anywhere;
}
.${CLS}-subj:hover { background: var(--mj-hover); }
.${CLS}-subj:focus { background: var(--mj-input); }
.${CLS}-subj.is-changed { color: var(--mj-override); }
.${CLS}-subj:empty::before { content: attr(data-placeholder); color: var(--mj-fg-3); font-weight: 400; }
.${CLS}-reset { width: 24px; height: 24px; border-radius: 5px; display: grid; place-items: center; color: var(--mj-override); }
.${CLS}-reset:hover { background: var(--mj-override-soft); }
.${CLS}-reset[hidden] { display: none; }
.${CLS}-go {
  display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 32px; min-width: 96px; padding: 0 14px;
  border-radius: 7px; background: var(--mj-accent); color: var(--mj-accent-fg); font-weight: 600;
  transition: background .2s;
}
.${CLS}-go:hover { background: var(--mj-accent-2, var(--mj-accent)); }
.${CLS}-go:disabled { background: var(--mj-bg-3, var(--mj-active)); color: var(--mj-fg-3); cursor: default; }
.${CLS}-go.is-done { background: var(--mj-success); }
.${CLS}-go svg { width: 13px; height: 13px; }
.${CLS}-go .is-spin { animation: ${CLS}-spin .8s linear infinite; }
@keyframes ${CLS}-spin { to { transform: rotate(360deg); } }
.${CLS}-to-row { display: flex; align-items: flex-start; gap: 10px; }
.${CLS}-to-row > label { flex: none; width: 22px; padding-top: 7px; color: var(--mj-fg-3); }
.${CLS}-to {
  flex: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-height: 32px; padding: 4px; cursor: text;
  border-radius: 7px; background: var(--mj-input, var(--mj-bg-2)); box-shadow: inset 0 0 0 1px transparent; transition: box-shadow .12s;
}
.${CLS}-to:focus-within { box-shadow: inset 0 0 0 1px var(--mj-accent); }
.${CLS}-to input {
  flex: 1; min-width: 140px; height: 22px; padding: 0 4px; border: 0; outline: 0; background: none;
  color: var(--mj-fg); font: 12px var(--mj-font, sans-serif);
}
.${CLS}-to input::placeholder { color: var(--mj-fg-3); }
.${CLS}-chip {
  display: inline-flex; align-items: center; gap: 2px; max-width: 100%; height: 22px; padding: 0 2px 0 8px; border-radius: 11px;
  background: var(--mj-bg-3, var(--mj-active)); white-space: nowrap;
}
.${CLS}-chip > span { overflow: hidden; text-overflow: ellipsis; }
.${CLS}-chip.is-bad { background: var(--mj-override-soft); color: var(--mj-danger); }
.${CLS}-chip button { width: 18px; height: 18px; border-radius: 9px; display: grid; place-items: center; color: var(--mj-fg-3); }
.${CLS}-chip button:hover { background: var(--mj-active); color: var(--mj-fg); }
.${CLS}-chip button svg { width: 10px; height: 10px; }
.${CLS}-hints { display: flex; flex-wrap: wrap; gap: 4px; margin: -2px 0 0 32px; }
.${CLS}-hints:empty { display: none; }
.${CLS}-hint {
  display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 8px 0 6px; border-radius: 11px; white-space: nowrap;
  color: var(--mj-fg-3); box-shadow: inset 0 0 0 1px var(--mj-line-2, var(--mj-line));
}
.${CLS}-hint:hover { color: var(--mj-fg); box-shadow: inset 0 0 0 1px var(--mj-fg-3); }
.${CLS}-hint svg { width: 10px; height: 10px; }
.${CLS}-status { min-height: 0; margin: -2px 0 0 32px; font-size: 11px; color: var(--mj-fg-3); }
.${CLS}-status:empty { display: none; }
.${CLS}-status[data-state="error"] { color: var(--mj-danger); }
.${CLS}-status[data-state="ok"] { color: var(--mj-success); }

/* Source / preview */
.${CLS}-bar { display: flex; align-items: center; gap: 10px; padding: 8px 16px 8px 20px; border-bottom: 1px solid var(--mj-line); }
.${CLS}-seg { display: inline-flex; padding: 2px; border-radius: 7px; background: var(--mj-bg-2); }
.${CLS}-seg button { display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 10px; border-radius: 5px; color: var(--mj-fg-3); font-weight: 500; }
.${CLS}-seg button:hover { color: var(--mj-fg); }
.${CLS}-seg button.is-on { background: var(--mj-bg-3, var(--mj-active)); color: var(--mj-fg); }
.${CLS}-seg svg { width: 13px; height: 13px; }
.${CLS}-meta { margin-left: auto; color: var(--mj-fg-3); }
.${CLS}-view { flex: 1; min-height: 0; position: relative; background: var(--mj-canvas); }
.${CLS}-src {
  position: absolute; inset: 0; margin: 0; overflow: auto; padding: 14px 20px 24px;
  font: 11px/1.7 var(--mj-mono, monospace); color: var(--mj-fg-2); white-space: pre-wrap; overflow-wrap: anywhere; tab-size: 2;
}
.${CLS}-src .k { color: var(--mj-accent); }
.${CLS}-src .b { color: var(--mj-fg-3); }
.${CLS}-src .del { color: var(--mj-fg-3); text-decoration: line-through; }
.${CLS}-src .add { color: var(--mj-override); }
.${CLS}-src .del .k, .${CLS}-src .add .k { color: inherit; }
.${CLS}-fold { color: var(--mj-fg-3); border-radius: 4px; padding: 0 6px; margin-left: -6px; font: inherit; }
.${CLS}-fold:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${CLS}-frame { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: #fff; }
.${CLS}-empty { position: absolute; inset: 0; display: grid; place-items: center; color: var(--mj-fg-3); }

@media (prefers-reduced-motion: reduce) {
  .${CLS} *, .${CLS} { transition: none !important; }
  .${CLS}-go .is-spin { animation: none; }
}
@media (max-width: 720px) {
  .${CLS}-modal .gjs-mdl-dialog { width: 100vw; margin: 0; border-radius: 0; }
  .${CLS} { grid-template-columns: 1fr; grid-template-rows: auto 1fr; height: calc(100vh - 48px); }
  .${CLS}-lib { border-right: 0; border-bottom: 1px solid var(--mj-line); max-height: 180px; }
  .${CLS}-del { opacity: 1; }
  .${CLS}-head, .${CLS}-bar { padding-left: 16px; padding-right: 12px; }
}
`;

const ensureCss = () => {
  if (document.head.querySelector(`style[data-${CLS}]`)) return;
  const style = document.createElement('style');
  style.setAttribute(`data-${CLS}`, '');
  style.textContent = CSS;
  document.head.appendChild(style);
};

/* ---------- source view ---------- */

interface HeaderChange {
  name: string;
  /** New value; undefined removes the header. */
  value?: string;
}

const B64_LINE = /^[A-Za-z0-9+/]{24,}={0,2}$/;
const FOLD_AFTER = 3;

/** Raw message → highlighted source, with this send's header changes and long base64 runs folded. */
export function renderSource(target: HTMLElement, text: string, changes: HeaderChange[] = []) {
  const frag = document.createDocumentFragment();
  const nl = () => frag.appendChild(document.createTextNode('\n'));
  const headerLine = (line: string, parent: Node = frag) => {
    const i = line.indexOf(':');
    if (i > 0 && !/\s/.test(line.slice(0, i))) {
      parent.appendChild(el('span', 'k', line.slice(0, i + 1)));
      parent.appendChild(document.createTextNode(line.slice(i + 1)));
    } else parent.appendChild(document.createTextNode(line));
  };

  const lines = text.split(/\r?\n/);
  let i = 0;
  // Top-level headers, continuation lines grouped with their header.
  const head: string[][] = [];
  for (; i < lines.length && lines[i] !== ''; i++) {
    if (/^[ \t]/.test(lines[i]) && head.length) head[head.length - 1].push(lines[i]);
    else head.push([lines[i]]);
  }
  const pending = new Map(changes.map((c) => [c.name.toLowerCase(), c]));
  const add = (name: string, value: string) => {
    const span = el('span', 'add');
    headerLine(`${name}: ${value}`, span);
    frag.appendChild(span);
    nl();
  };
  head.forEach((group) => {
    const name = group[0].slice(0, Math.max(0, group[0].indexOf(':'))).trim().toLowerCase();
    const change = pending.get(name);
    if (!change) {
      group.forEach((line) => (headerLine(line), nl()));
      return;
    }
    pending.delete(name);
    const del = el('span', 'del');
    group.forEach((line, n) => (headerLine(line, del), n < group.length - 1 && del.appendChild(document.createTextNode('\n'))));
    frag.appendChild(del);
    nl();
    change.value !== undefined && add(group[0].slice(0, group[0].indexOf(':')), change.value);
  });
  pending.forEach((c) => c.value !== undefined && add(c.name, c.value));

  // Body: boundaries dim, part headers highlighted, base64 runs folded.
  let inPartHead = false;
  while (i < lines.length) {
    const line = lines[i];
    if (/^--\S+$/.test(line)) {
      frag.appendChild(el('span', 'b', line));
      nl();
      inPartHead = !line.endsWith('--') || line.length < 5;
      i++;
      continue;
    }
    if (inPartHead) {
      if (line === '') inPartHead = false;
      headerLine(line);
      nl();
      i++;
      continue;
    }
    if (B64_LINE.test(line)) {
      let j = i;
      while (j < lines.length && B64_LINE.test(lines[j])) j++;
      const run = lines.slice(i, j);
      run.slice(0, FOLD_AFTER).forEach((l) => (frag.appendChild(document.createTextNode(l)), nl()));
      if (run.length > FOLD_AFTER) {
        const rest = run.slice(FOLD_AFTER);
        const fold = el('button', `${CLS}-fold`, `… ${rest.length} more line${rest.length === 1 ? '' : 's'} of base64`);
        fold.type = 'button';
        fold.addEventListener('click', () => fold.replaceWith(document.createTextNode(rest.join('\n'))));
        frag.appendChild(fold);
        nl();
      }
      i = j;
      continue;
    }
    frag.appendChild(document.createTextNode(line));
    i < lines.length - 1 && nl();
    i++;
  }
  target.textContent = '';
  target.appendChild(frag);
}

/* ---------- panel ---------- */

export default (editor: Editor) => {
  let lastSelected = DESIGN_ID;
  let designSentAt: number | undefined;

  editor.Commands.add(cmdSendPanel, {
    async run() {
      ensureCss();
      const status = await sendStatus();
      const fromAddr = addressOf(status.from);
      const root = el('div', CLS);

      // State
      const design: Item = { id: DESIGN_ID, name: 'This design', size: 0 };
      const items: Item[] = [design];
      let selected = design;
      let to = lastRecipients();
      let view: 'source' | 'preview' = 'source';
      let busy = false;
      design.sentAt = designSentAt;
      const openedAt = new Date();

      /* --- library --- */
      const lib = el('aside', `${CLS}-lib`);
      lib.setAttribute('aria-label', 'Emails');
      const list = el('div', `${CLS}-list`);
      const fileInput = el('input');
      fileInput.type = 'file';
      fileInput.accept = '.eml,message/rfc822';
      fileInput.multiple = true;
      fileInput.hidden = true;
      const addBtn = el('button', `${CLS}-add`);
      addBtn.type = 'button';
      addBtn.title = 'Choose .eml files, or drop them anywhere here';
      addBtn.innerHTML = `${uiIcon('upload')}<span>Add .eml files</span>`;
      addBtn.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', () => fileInput.files && addFiles(Array.from(fileInput.files)).then(() => (fileInput.value = '')));
      lib.append(list, addBtn, fileInput);

      /* --- message pane --- */
      const pane = el('section', `${CLS}-pane`);
      const head = el('div', `${CLS}-head`);
      const subjRow = el('div', `${CLS}-subj-row`);
      const subj = el('div', `${CLS}-subj`);
      subj.contentEditable = 'true';
      subj.spellcheck = false;
      subj.setAttribute('role', 'textbox');
      subj.setAttribute('aria-label', 'Subject');
      subj.dataset.placeholder = 'No subject';
      const reset = iconButton('reset', 'Back to the original subject', `${CLS}-reset`);
      const go = el('button', `${CLS}-go`);
      go.type = 'button';
      subjRow.append(subj, reset, go);

      const toRow = el('div', `${CLS}-to-row`);
      const toLabel = el('label', '', 'To');
      const field = el('div', `${CLS}-to`);
      const input = el('input');
      input.type = 'text';
      input.inputMode = 'email';
      input.autocomplete = 'email';
      input.id = `${CLS}-to-input`;
      toLabel.htmlFor = input.id;
      field.appendChild(input);
      toRow.append(toLabel, field);
      const hintsEl = el('div', `${CLS}-hints`);
      const statusLine = el('div', `${CLS}-status`);
      statusLine.setAttribute('aria-live', 'polite');
      head.append(subjRow, toRow, hintsEl, statusLine);

      const bar = el('div', `${CLS}-bar`);
      const seg = el('div', `${CLS}-seg`);
      seg.setAttribute('role', 'group');
      seg.setAttribute('aria-label', 'View');
      const segBtn = (value: typeof view, label: string, icon: Parameters<typeof uiIcon>[0]) => {
        const b = el('button');
        b.type = 'button';
        b.dataset.view = value;
        b.innerHTML = `${uiIcon(icon)}<span>${label}</span>`;
        b.addEventListener('click', () => ((view = value), renderView()));
        return b;
      };
      seg.append(segBtn('source', 'Source', 'code'), segBtn('preview', 'Preview', 'eye'));
      const meta = el('span', `${CLS}-meta`);
      bar.append(seg, meta);
      const viewEl = el('div', `${CLS}-view`);
      pane.append(head, bar, viewEl);
      root.append(lib, pane);

      const setStatus = (text = '', state: 'ok' | 'error' | '' = '') => {
        statusLine.textContent = text;
        state ? (statusLine.dataset.state = state) : delete statusLine.dataset.state;
      };

      /* --- data --- */
      const compileDesign = async () => {
        if (design.compiled || design.error) return;
        try {
          const p = await sendPayload(editor, []);
          design.compiled = { subject: p.subject, html: p.html, text: '', inline: p.inline, attachments: [], from: null, to: [], cc: [], replyTo: [] };
        } catch {
          design.error = 'This design couldn’t be compiled.';
        }
      };

      const ensureParsed = (item: Item) => {
        if (item.compiled || item.error || !item.stored) return;
        try {
          const parsed = parseEml(item.stored.raw);
          item.compiled = fromParsed(parsed);
          if (!parsed.html && !parsed.text) item.error = 'No HTML or text body in this file.';
        } catch {
          item.error = 'This file couldn’t be read as an email.';
        }
      };

      const toItem = (rec: StoredEml): Item => ({ id: rec.id, name: rec.name, size: rec.size, sentAt: rec.sentAt, subject: rec.subject, stored: rec });

      async function addFiles(files: File[]) {
        const skipped: string[] = [];
        let first: Item | undefined;
        for (const file of files) {
          if (!/\.eml$/i.test(file.name) && file.type !== 'message/rfc822') {
            skipped.push(`${file.name} isn’t an .eml file`);
            continue;
          }
          if (file.size > MAX_FILE) {
            skipped.push(`${file.name} is over 10 MB`);
            continue;
          }
          const rec: StoredEml = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, name: file.name, raw: await readEmlFile(file), size: file.size, addedAt: Date.now() };
          await saveEml(rec);
          const item = toItem(rec);
          items.splice(1, 0, item);
          first = first || item;
        }
        first ? await select(first) : renderList();
        skipped.length && setStatus(skipped.join('. ') + '.', 'error');
      }

      const subjectOf = (item: Item) => item.subject ?? item.compiled?.subject ?? '';

      /** Header lines this send rewrites in the file. */
      const changesFor = (item: Item): HeaderChange[] => {
        const c = item.compiled;
        if (!c) return [];
        const out: HeaderChange[] = [];
        if (fromAddr && c.from && !sameAddr(c.from.address, fromAddr)) out.push({ name: 'From', value: formatAddress({ name: c.from.name, address: fromAddr }) });
        const fileTo = c.to.map((a) => a.address);
        const same = fileTo.length === to.length && fileTo.every((a, n) => sameAddr(a, to[n]));
        if (!same) out.push({ name: 'To', value: to.length ? to.join(', ') : undefined });
        c.cc.length && out.push({ name: 'Cc' });
        out.push({ name: 'Bcc' });
        item.subject !== undefined && item.subject !== c.subject && out.push({ name: 'Subject', value: item.subject });
        !same && fileTo.length && out.push({ name: 'X-Original-To', value: [...fileTo, ...c.cc.map((a) => a.address)].join(', ') });
        return out;
      };

      /* --- render --- */
      function renderList() {
        list.textContent = '';
        items.forEach((item) => {
          const row = el('div', `${CLS}-item${item === selected ? ' is-on' : ''}${item.id === DESIGN_ID ? ' is-design' : ''}`);
          const pick = el('button', `${CLS}-pick`);
          pick.type = 'button';
          pick.setAttribute('aria-current', String(item === selected));
          if (item.stored) ensureParsed(item);
          const title = subjectOf(item) || item.name;
          pick.appendChild(el('span', 's', title));
          const m = el('span', 'm');
          m.appendChild(el('span', 'f', item.id === DESIGN_ID ? 'This design' : item.name));
          if (item.error && item.id !== DESIGN_ID) m.appendChild(el('span', 't is-error', 'Can’t send'));
          else if (item.sentAt) m.appendChild(el('span', 't', fmtSent(item.sentAt)));
          pick.appendChild(m);
          pick.title = item.error || title;
          pick.addEventListener('click', () => select(item));
          row.appendChild(pick);
          if (item.stored) {
            const del = iconButton('close', `Remove ${item.name}`, `${CLS}-del`);
            del.addEventListener('click', async () => {
              await removeEml(item.id);
              items.splice(items.indexOf(item), 1);
              item === selected ? select(design) : renderList();
            });
            row.appendChild(del);
          }
          list.appendChild(row);
        });
      }

      function renderSubject() {
        const original = selected.compiled?.subject ?? '';
        if (document.activeElement !== subj) subj.textContent = subjectOf(selected);
        const changed = selected.subject !== undefined && selected.subject !== original;
        subj.classList.toggle('is-changed', changed);
        reset.hidden = !changed;
        reset.title = `Back to “${original || 'no subject'}”`;
        subj.title = changed ? `Was: ${original || 'no subject'}` : 'Click to change the subject for this send';
      }

      function renderTo() {
        field.querySelectorAll(`.${CLS}-chip`).forEach((n) => n.remove());
        hintsEl.textContent = '';
        to.forEach((addr) => {
          const chip = el('span', `${CLS}-chip${isEmail(addr) ? '' : ' is-bad'}`);
          !isEmail(addr) && (chip.title = 'Not a valid email address');
          chip.appendChild(el('span', '', addr));
          const x = iconButton('close', `Remove ${addr}`, '');
          x.addEventListener('click', (e) => {
            e.stopPropagation();
            to = to.filter((v) => v !== addr);
            sync();
            input.focus();
          });
          chip.appendChild(x);
          field.insertBefore(chip, input);
        });
        // One click away: the file's own recipients, then people sent to before.
        const has = (a: string) => to.some((v) => sameAddr(v, a));
        const c = selected.compiled;
        const hints: [string, string][] = [];
        c?.to.forEach((a) => !has(a.address) && hints.push([a.address, 'In the file’s To']));
        c?.cc.forEach((a) => !has(a.address) && hints.push([a.address, 'In the file’s Cc']));
        recentRecipients().forEach((a) => !has(a) && !hints.some(([h]) => sameAddr(h, a)) && hints.push([a, 'Sent to before']));
        hints.slice(0, 4).forEach(([addr, why]) => {
          const hint = el('button', `${CLS}-hint`);
          hint.type = 'button';
          hint.title = `${why}. Click to add.`;
          hint.innerHTML = uiIcon('plus');
          hint.appendChild(el('span', '', addr));
          hint.addEventListener('click', (e) => {
            e.stopPropagation();
            to = [...to, addr];
            sync();
          });
          hintsEl.appendChild(hint);
        });
        input.placeholder = to.length ? '' : 'Add addresses';
      }

      /** Chips plus whatever is typed but not yet a chip. */
      const recipients = () => [...to, ...input.value.split(/[\s,;]+/).filter(Boolean)];

      function renderGo() {
        if (busy) return;
        go.classList.remove('is-done');
        const all = recipients();
        const valid = all.length > 0 && all.every(isEmail);
        const ready = !!selected.compiled && !selected.error;
        go.disabled = !valid || !ready;
        go.innerHTML = `${uiIcon('mail')}<span>Send</span>`;
        go.title = selected.error || (!all.length ? 'Add an address first' : !valid ? 'Fix the address in red' : `Send to ${all.join(', ')} from ${status.from}  (Ctrl+Enter)`);
      }

      function renderView() {
        seg.querySelectorAll('button').forEach((b) => {
          const on = b.dataset.view === view;
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-pressed', String(on));
        });
        const c = selected.compiled;
        const parts = c ? c.inline.length + c.attachments.length : 0;
        meta.textContent = selected.stored
          ? `${fmtSize(selected.size)}${c?.attachments.length ? `, ${c.attachments.length} attachment${c.attachments.length === 1 ? '' : 's'}` : ''}`
          : parts
            ? `${parts} image${parts === 1 ? '' : 's'} embedded`
            : '';
        viewEl.textContent = '';
        if (!c) {
          viewEl.appendChild(el('div', `${CLS}-empty`, selected.error || 'Compiling…'));
          return;
        }
        if (view === 'preview') {
          const frame = el('iframe', `${CLS}-frame`);
          frame.setAttribute('sandbox', '');
          frame.title = 'Email preview';
          const esc = (s: string) => s.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]!);
          frame.srcdoc = c.html
            ? previewHtml(c.html, c.inline)
            : `<pre style="margin:0;padding:24px;white-space:pre-wrap;font:13px/1.6 ui-monospace,monospace;color:#222">${esc(c.text)}</pre>`;
          viewEl.appendChild(frame);
          return;
        }
        const pre = el('pre', `${CLS}-src`);
        pre.tabIndex = 0;
        pre.setAttribute('aria-label', 'Email source');
        if (selected.stored) {
          selected.source = selected.source ?? decodeCharset(selected.stored.raw);
          renderSource(pre, selected.source, changesFor(selected));
        } else {
          const eml = buildEml(c.html, { from: status.from || 'sender', to: to.join(', ') || '(add an address)', subject: subjectOf(selected) }, openedAt, c.inline as any);
          renderSource(pre, eml);
        }
        viewEl.appendChild(pre);
      }

      function sync() {
        renderList();
        renderSubject();
        renderTo();
        renderGo();
        renderView();
      }

      async function select(item: Item) {
        selected = item;
        lastSelected = item.id;
        busy || setStatus();
        ensureParsed(item);
        sync();
        if (item === design && !design.compiled) {
          await compileDesign();
          selected === design && sync();
        }
      }

      /* --- events --- */
      const commit = () => {
        const typed = input.value.split(/[\s,;]+/).map((v) => v.trim()).filter(Boolean);
        input.value = '';
        if (!typed.length) return false;
        typed.forEach((v) => !to.some((x) => sameAddr(x, v)) && to.push(v));
        sync();
        return true;
      };
      input.addEventListener('keydown', (e) => {
        if (['Enter', ',', ';', ' ', 'Tab'].includes(e.key) && input.value.trim() && !(e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
          if (e.key !== 'Tab') e.preventDefault();
          commit();
          return;
        }
        if (e.key === 'Backspace' && !input.value && to.length) {
          to = to.slice(0, -1);
          sync();
        }
      });
      input.addEventListener('paste', () => setTimeout(commit));
      input.addEventListener('input', () => renderGo());
      input.addEventListener('blur', () => commit());
      field.addEventListener('mousedown', (e) => e.target === field && (e.preventDefault(), input.focus()));

      const commitSubject = () => {
        const text = (subj.textContent || '').replace(/\s+/g, ' ').trim();
        const original = selected.compiled?.subject ?? '';
        selected.subject = text === original ? undefined : text;
        if (selected.stored) {
          selected.stored.subject = selected.subject;
          saveEml(selected.stored);
        }
        sync();
      };
      subj.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !(e.ctrlKey || e.metaKey)) (e.preventDefault(), subj.blur());
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          subj.textContent = subjectOf(selected);
          subj.blur();
        }
      });
      subj.addEventListener('paste', (e) => {
        e.preventDefault();
        const text = e.clipboardData?.getData('text/plain') || '';
        document.execCommand?.('insertText', false, text.replace(/\s+/g, ' '));
      });
      subj.addEventListener('blur', commitSubject);
      reset.addEventListener('click', () => {
        selected.subject = undefined;
        if (selected.stored) {
          selected.stored.subject = undefined;
          saveEml(selected.stored);
        }
        sync();
      });

      go.addEventListener('click', async () => {
        commit();
        const item = selected;
        const c = item.compiled;
        if (busy || !c || item.error || !to.length || !to.every(isEmail)) return renderGo();
        busy = true;
        go.disabled = true;
        go.innerHTML = `${uiIcon('reset', 'is-spin')}<span>Sending…</span>`;
        setStatus();
        const payload: SendRequest = { to, subject: subjectOf(item) || '(no subject)', html: c.html };
        if (item.stored) {
          Object.assign(payload, {
            text: c.text || undefined,
            inline: c.inline,
            attachments: c.attachments,
            replyTo: c.replyTo.map((a) => a.address),
            fromName: c.from?.name || undefined,
            originalTo: [...c.to, ...c.cc].map((a) => a.address),
          });
        } else payload.inline = c.inline;
        const res = await postSend(payload);
        busy = false;
        if (!res.ok) {
          setStatus(res.error, 'error');
          return renderGo();
        }
        item.sentAt = Date.now();
        if (item.stored) {
          item.stored.sentAt = item.sentAt;
          saveEml(item.stored);
        } else designSentAt = item.sentAt;
        rememberRecipients(res.to);
        const who = res.to.length > 2 ? `${res.to.length} people` : res.to.join(' and ');
        setStatus(`Sent to ${who}`, 'ok');
        sync();
        go.classList.add('is-done');
        go.innerHTML = `${uiIcon('check')}<span>Sent</span>`;
        setTimeout(() => go.classList.contains('is-done') && renderGo(), 1600);
      });

      root.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          commit();
          document.activeElement === subj && subj.blur();
          go.click();
        }
      });

      // Drop .eml files anywhere on the panel.
      let depth = 0;
      const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types || []).includes('Files');
      root.addEventListener('dragenter', (e) => hasFiles(e) && (e.preventDefault(), depth++, root.classList.add('is-drop')));
      root.addEventListener('dragover', (e) => hasFiles(e) && e.preventDefault());
      root.addEventListener('dragleave', () => --depth <= 0 && ((depth = 0), root.classList.remove('is-drop')));
      root.addEventListener('drop', (e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth = 0;
        root.classList.remove('is-drop');
        addFiles(Array.from(e.dataTransfer?.files || []));
      });

      editor.Modal.open({ title: 'Send test', content: root, attributes: { class: `${CLS}-modal` } }).onceClose(() => {
        editor.stopCommand(cmdSendPanel);
        editor.trigger(evSendPanel, false);
      });
      editor.trigger(evSendPanel, true);

      (await loadLibrary()).forEach((rec) => items.push(toItem(rec)));
      const again = items.find((it) => it.id === lastSelected) || design;
      await select(again);
      status.enabled || setStatus('Sending isn’t set up on this server.', 'error');
      if (again !== design) compileDesign();
      if (!to.length) input.focus();
    },
    stop() {
      editor.Modal.close();
    },
  });
};
