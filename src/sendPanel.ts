import type { Editor } from 'grapesjs';
import { buildEml } from './eml';
import { EmlAddress, ParsedEml, decodeCharset, formatAddress, parseEml, previewHtml, readEmlFile } from './emlParse';
import { uiIcon } from './icons';
import {
  SendPart,
  SendRequest,
  forgetRecipient,
  isEmail,
  lastRecipients,
  postSend,
  recentRecipients,
  recipientNames,
  rememberRecipients,
  saveRecentRecipients,
  sendPause,
  sendPayload,
  sendStatus,
} from './sendTest';
import { cmdSendPanel, evSendPanel } from './core/contracts';
import { openSendingSettings } from './sendSettings';
import { plural } from './core/dom';
import { pref } from './settings/preferences';
import { confirm } from './workspace/ui/kit';
import { paletteButton } from './ui/paletteButton';
import { provideSendPlace } from './sendPalette';

/**
 * Send test: a small mail client, full screen over the editor. Left, the emails you can send — the open
 * design plus .eml files dropped in (kept in IndexedDB, on this device only).
 * Right, the selected email: subject (editable), recipients, and its raw
 * source with the headers this send changes — or a rendered preview.
 *
 * Tick several emails (dropping two or more files ticks them) and one Send
 * delivers each of them, in turn, to everyone in To.
 *
 * A folder on disk (picked, or dropped onto the page) lists every .eml in it,
 * subfolders too, read in place and never copied. The folder is remembered
 * and rescanned when the page opens or the window gets focus.
 *
 * Sending goes through `/api/send` (tools/mail-api.js), which always sends
 * from its verified address. The file's own To/Cc never receive the test;
 * they are one-click suggestions and are kept as `X-Original-To`.
 */
export { cmdSendPanel, evSendPanel };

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
/** Small keyed values: the open folder's handle, and what was sent from it. */
const KV = 'kv';
let memory: StoredEml[] = [];
let dbPromise: Promise<IDBDatabase | null> | undefined;

const openDb = () =>
  (dbPromise =
    dbPromise ||
    new Promise<IDBDatabase | null>((resolve) => {
      try {
        if (typeof indexedDB === 'undefined') return resolve(null);
        const req = indexedDB.open(DB_NAME, 2);
        req.onupgradeneeded = () => {
          const db = req.result;
          db.objectStoreNames.contains(STORE) || db.createObjectStore(STORE, { keyPath: 'id' });
          db.objectStoreNames.contains(KV) || db.createObjectStore(KV);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    }));

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void, name = STORE): Promise<T | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(name, mode);
      const req = run(tx.objectStore(name));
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

const memoryKv = new Map<string, unknown>();

async function kvGet<T>(key: string): Promise<T | undefined> {
  if (memoryKv.has(key)) return memoryKv.get(key) as T;
  return withStore<T>('readonly', (s) => s.get(key) as IDBRequest<T>, KV);
}

async function kvSet(key: string, value: unknown) {
  value === undefined ? memoryKv.delete(key) : memoryKv.set(key, value);
  await withStore('readwrite', (s) => void (value === undefined ? s.delete(key) : s.put(value, key)), KV);
}

/* ---------- a folder of .eml files ---------- */

const FOLDER_KEY = 'folder';
/** Most files listed from one folder. */
export const MAX_FOLDER_FILES = 300;
const MAX_DEPTH = 6;

interface FolderMeta {
  sentAt?: number;
  subject?: string;
}

/** What's remembered about the open folder, by path inside it. */
interface SavedFolder {
  handle: FileSystemDirectoryHandle;
  meta: Record<string, FolderMeta>;
}

export interface FolderFile {
  /** Path inside the folder, `/`-separated. */
  path: string;
  file: File;
}

const isEmlName = (name: string) => /\.eml$/i.test(name);

/** Every .eml under a folder (subfolders too; hidden ones skipped), newest first. */
export async function scanFolder(dir: FileSystemDirectoryHandle, max = MAX_FOLDER_FILES): Promise<FolderFile[]> {
  const out: FolderFile[] = [];
  const walk = async (d: any, prefix: string, depth: number) => {
    const it = d.values();
    for (let r = await it.next(); !r.done && out.length < max; r = await it.next()) {
      const h = r.value;
      if (h.name.startsWith('.')) continue;
      if (h.kind === 'directory') depth < MAX_DEPTH && (await walk(h, `${prefix}${h.name}/`, depth + 1));
      else if (isEmlName(h.name)) out.push({ path: prefix + h.name, file: await h.getFile() });
    }
  };
  await walk(dir, '', 0);
  return out.sort((a, b) => b.file.lastModified - a.file.lastModified || a.path.localeCompare(b.path));
}

/** Read access to a remembered folder; asking needs a click (Chrome forgets it after a restart). */
async function canRead(handle: FileSystemDirectoryHandle, ask: boolean) {
  const h = handle as any;
  if (typeof h.queryPermission !== 'function') return true;
  if ((await h.queryPermission({ mode: 'read' })) === 'granted') return true;
  return ask ? (await h.requestPermission({ mode: 'read' })) === 'granted' : false;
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

/** What's typed in the To field: addresses, or `Name <address>`, split on commas and spaces. */
export function parseTyped(text: string): EmlAddress[] {
  const out: EmlAddress[] = [];
  text.split(/[,;]+/).forEach((seg) => {
    const m = seg.match(/^\s*"?([^"<]*?)"?\s*<([^>]*)>\s*$/);
    if (m) m[2].trim() && out.push({ name: m[1].trim(), address: m[2].trim() });
    else seg.split(/\s+/).filter(Boolean).forEach((address) => out.push({ name: '', address }));
  });
  return out;
}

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
  /** Why the last send of this email failed. */
  sendError?: string;
  /** In the open folder: its path there, and the file's modified time. */
  path?: string;
  modified?: number;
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
.${CLS} {
  position: fixed; inset: 0; z-index: 900; display: grid; grid-template-rows: minmax(0, 1fr);
  background: var(--mj-bg, #232429); font: 12px/1.5 var(--mj-font, sans-serif); color: var(--mj-fg);
}
.${CLS} *, .${CLS} *::before, .${CLS} *::after { box-sizing: border-box; }
.${CLS}-close { flex: none; width: 30px; height: 30px; border-radius: 6px; display: grid; place-items: center; color: var(--mj-fg-2); }
.${CLS}-close:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${CLS} .${CLS}-close svg { width: 16px; height: 16px; }
.${CLS}-main { display: grid; grid-template-columns: 280px minmax(0, 1fr); min-height: 0; }
:where(.${CLS}) :where(button) { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
.${CLS} svg { width: 14px; height: 14px; flex: none; display: block; }

/* Library */
.${CLS}-lib { display: flex; flex-direction: column; min-height: 0; border-right: 1px solid var(--mj-line); transition: background .15s; }
.${CLS}.is-drop .${CLS}-lib { background: var(--mj-accent-soft); }
.${CLS}-list { flex: 1; overflow: auto; padding: 8px; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 2px; }
.${CLS}-item { position: relative; border-radius: 8px; }
.${CLS}-item:hover { background: var(--mj-hover); }
.${CLS}-item.is-on { background: var(--mj-active); }
.${CLS}-pick { display: block; width: 100%; padding: 8px 30px 8px 34px; text-align: left; border-radius: 8px; }
/* Tick to send several at once */
.${CLS}-check {
  position: absolute; top: 9px; left: 6px; width: 24px; height: 24px; border-radius: 5px; display: grid; place-items: center; opacity: 0;
}
.${CLS}-check::before {
  content: ''; grid-area: 1 / 1; width: 14px; height: 14px; border-radius: 4px; box-shadow: inset 0 0 0 1.5px var(--mj-fg-3);
}
.${CLS} .${CLS}-check svg { grid-area: 1 / 1; width: 10px; height: 10px; color: var(--mj-accent-fg); stroke-width: 3; visibility: hidden; }
.${CLS}-check:hover::before { box-shadow: inset 0 0 0 1.5px var(--mj-fg); }
.${CLS}-check[aria-checked="true"]::before { background: var(--mj-accent); box-shadow: none; }
.${CLS} .${CLS}-check[aria-checked="true"] svg { visibility: visible; }
.${CLS}-item:hover .${CLS}-check, .${CLS}-check:focus-visible, .${CLS}-list.has-checks .${CLS}-check { opacity: 1; }
.${CLS}-sel { display: flex; align-items: center; gap: 2px; margin: 0 8px 6px; padding: 0 2px 0 10px; min-height: 28px; color: var(--mj-fg-2); }
.${CLS}-sel[hidden] { display: none; }
.${CLS}-sel > span { flex: 1; font-weight: 600; }
.${CLS}-sel button { height: 24px; padding: 0 8px; border-radius: 5px; color: var(--mj-fg-3); }
.${CLS}-sel button:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${CLS}-sel button[hidden] { display: none; }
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
.${CLS}-adds { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin: 0 8px 8px; }
.${CLS}-add {
  height: 44px; border-radius: 8px; border: 1px dashed var(--mj-line-2, var(--mj-line)); white-space: nowrap;
  display: flex; align-items: center; justify-content: center; gap: 7px; color: var(--mj-fg-3);
}
/* The open folder */
.${CLS}-dir { position: relative; display: flex; align-items: center; gap: 6px; min-height: 34px; margin-top: 8px; padding: 0 4px 0 34px; color: var(--mj-fg-2); }
.${CLS}-dir:first-child { margin-top: 0; }
.${CLS}-dir .n { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 0; font-weight: 600; }
.${CLS}-dir .n span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${CLS}-dir .c { flex: none; color: var(--mj-fg-3); font-variant-numeric: tabular-nums; }
.${CLS}-dir > button:not(.${CLS}-check) { flex: none; width: 24px; height: 24px; border-radius: 5px; display: grid; place-items: center; color: var(--mj-fg-3); }
.${CLS}-dir > button:not(.${CLS}-check):hover { background: var(--mj-hover); color: var(--mj-fg); }
.${CLS} .${CLS}-dir > button svg { width: 13px; height: 13px; }
.${CLS}-dir .${CLS}-check { top: 5px; opacity: 1; }
.${CLS}-dir .is-spin { animation: ${CLS}-spin .8s linear infinite; }
.${CLS} .${CLS}-dir > .${CLS}-reconnect { width: auto; padding: 0 8px; color: var(--mj-accent); font-weight: 600; }
.${CLS}-check[aria-checked="mixed"]::before { background: var(--mj-accent); box-shadow: none; }
.${CLS}-check[aria-checked="mixed"]::after { content: ''; grid-area: 1 / 1; width: 8px; height: 2px; border-radius: 1px; background: var(--mj-accent-fg); }
.${CLS}-item.is-dir .${CLS}-check { opacity: 1; }
.${CLS}-note { padding: 4px 10px 8px 34px; color: var(--mj-fg-3); }
.${CLS}-add:hover, .${CLS}.is-drop .${CLS}-add, .${CLS}-add:focus-visible { border-color: var(--mj-accent); color: var(--mj-accent); }

/* Message */
.${CLS}-pane { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.${CLS}-head { padding: 12px 12px 10px 20px; border-bottom: 1px solid var(--mj-line); }
.${CLS}-foot { padding: 12px 16px 12px 20px; border-top: 1px solid var(--mj-line); display: grid; gap: 8px; }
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
.${CLS}-to-row { position: relative; display: flex; align-items: flex-start; gap: 10px; }
.${CLS}-to-row > .${CLS}-go { flex: none; }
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
/* Remembered recipients, as you type */
.${CLS}-suggest {
  position: absolute; z-index: 3; bottom: calc(100% + 6px); left: 32px; width: min(420px, calc(100% - 32px)); max-height: 296px; overflow: auto;
  padding: 4px; border-radius: 9px; background: var(--mj-bg);
  box-shadow: 0 0 0 1px var(--mj-line-2, var(--mj-line)), 0 12px 32px rgba(0, 0, 0, .35);
}
.${CLS}-suggest[hidden] { display: none; }
.${CLS}-opt { position: relative; display: flex; align-items: center; gap: 8px; min-height: 34px; padding: 4px 32px 4px 10px; border-radius: 6px; cursor: pointer; }
.${CLS}-opt.is-active { background: var(--mj-active); }
.${CLS}-opt .n { display: block; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.${CLS}-opt .a { display: block; color: var(--mj-fg-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.${CLS}-opt .n + .a { font-size: 11px; line-height: 1.3; }
.${CLS}-opt .a:only-child { color: var(--mj-fg-2); }
.${CLS}-opt > span { flex: 1; min-width: 0; }
.${CLS}-opt mark { background: none; color: var(--mj-accent); }
.${CLS}-opt .w { flex: none; color: var(--mj-fg-3); font-size: 11px; }
.${CLS}-forget {
  position: absolute; top: 50%; right: 5px; width: 22px; height: 22px; margin-top: -11px; border-radius: 5px;
  display: grid; place-items: center; color: var(--mj-fg-3); opacity: 0;
}
.${CLS}-opt:hover .${CLS}-forget, .${CLS}-opt.is-active .${CLS}-forget { opacity: 1; }
.${CLS}-forget:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${CLS} .${CLS}-forget svg { width: 11px; height: 11px; }
.${CLS}-people { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; margin: 0 0 0 32px; max-height: 92px; overflow: auto; }
.${CLS}-people:empty { display: none; }
.${CLS}-person {
  display: inline-flex; align-items: center; max-width: 100%; height: 24px; border-radius: 6px;
  border: 1px solid var(--mj-line); color: var(--mj-fg-2); transition: border-color .12s, background .12s, color .12s;
}
.${CLS}-person:hover { border-color: var(--mj-line-2, var(--mj-line)); background: var(--mj-hover); color: var(--mj-fg); }
.${CLS}-person.is-on { border-color: var(--mj-accent); background: var(--mj-accent-soft); color: var(--mj-fg); }
.${CLS}-person-toggle { display: inline-flex; align-items: center; gap: 6px; min-width: 0; height: 100%; padding: 0 2px 0 7px; }
.${CLS}-person-box {
  width: 13px; height: 13px; border-radius: 3.5px; display: grid; place-items: center; flex: none;
  box-shadow: inset 0 0 0 1.5px var(--mj-fg-3);
}
.${CLS}-person-toggle:hover .${CLS}-person-box { box-shadow: inset 0 0 0 1.5px var(--mj-fg); }
.${CLS}-person.is-on .${CLS}-person-box { background: var(--mj-accent); box-shadow: none; }
.${CLS} .${CLS}-person-box svg { width: 9px; height: 9px; color: var(--mj-accent-fg); stroke-width: 3; visibility: hidden; }
.${CLS}-person.is-on .${CLS}-person-box svg { visibility: visible; }
.${CLS}-person-toggle .a { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 220px; }
.${CLS}-person-del {
  width: 18px; height: 18px; margin: 0 2px 0 1px; border-radius: 4px; display: grid; place-items: center;
  color: var(--mj-fg-3); opacity: .35; flex: none;
}
.${CLS}-person:hover .${CLS}-person-del, .${CLS}-person-del:focus-visible { opacity: 1; }
.${CLS}-person-del:hover { background: var(--mj-active); color: var(--mj-fg); }
.${CLS} .${CLS}-person-del svg { width: 10px; height: 10px; }
.${CLS}-people-act { display: inline-flex; align-items: center; gap: 2px; margin-left: 2px; }
.${CLS}-people-act button { height: 22px; padding: 0 7px; border-radius: 5px; color: var(--mj-fg-3); font-size: 11px; }
.${CLS}-people-act button:hover { background: var(--mj-hover); color: var(--mj-fg); }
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
.${CLS} .${CLS}-setup { height: 20px; padding: 0 6px; border-radius: 5px; color: var(--mj-accent); font-size: 11px; font-weight: 600; }
.${CLS} .${CLS}-setup:hover { background: var(--mj-hover); }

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
  .${CLS}-main { grid-template-columns: 1fr; grid-template-rows: auto 1fr; }
  .${CLS}-suggest { left: 0; width: 100%; }
  .${CLS}-lib { border-right: 0; border-bottom: 1px solid var(--mj-line); max-height: 180px; }
  .${CLS}-del, .${CLS}-check { opacity: 1; }
  .${CLS}-head, .${CLS}-bar, .${CLS}-foot { padding-left: 16px; padding-right: 12px; }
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
  let closeOpen: (() => void) | null = null;
  let lastSelected = DESIGN_ID;
  let designSentAt: number | undefined;

  editor.Commands.add(cmdSendPanel, {
    async run() {
      if (closeOpen) return;
      ensureCss();
      let status = await sendStatus();
      const root = el('div', CLS);
      root.setAttribute('role', 'dialog');
      root.setAttribute('aria-label', 'Send test');
      const closeBtn = iconButton('close', 'Close Send test (Esc)', `${CLS}-close`);
      const main = el('div', `${CLS}-main`);

      // State
      const design: Item = { id: DESIGN_ID, name: 'This design', size: 0 };
      const items: Item[] = [design];
      let selected = design;
      let to = lastRecipients();
      let view: 'source' | 'preview' = 'source';
      let busy = false;
      /** Emails ticked to send together; none ticked sends the one on screen. */
      const checked = new Set<Item>();
      let anchor: Item | undefined;
      /** The open folder; `handle` is missing when it came from a plain file input (not remembered). */
      let folder: {
        name: string;
        handle?: FileSystemDirectoryHandle;
        meta: Record<string, FolderMeta>;
        state: 'scanning' | 'ok' | 'locked' | 'error';
        error?: string;
        truncated?: boolean;
      } | null = null;
      /** Names seen this session (typed as `Name <address>`, or in a file's headers), by lowercased address. */
      const names = new Map(Object.entries(recipientNames()));
      const nameOf = (addr: string) => names.get(addr.toLowerCase()) || '';
      const learn = (list: EmlAddress[]) => list.forEach((a) => a.name && isEmail(a.address) && names.set(a.address.toLowerCase(), a.name));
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
      addBtn.innerHTML = `${uiIcon('upload')}<span>Add files</span>`;
      addBtn.addEventListener('click', () => fileInput.click());
      const dirBtn = el('button', `${CLS}-add`);
      dirBtn.type = 'button';
      dirBtn.title = 'List every .eml in a folder on this computer, read in place. Or drop a folder here.';
      dirBtn.innerHTML = `${uiIcon('folder')}<span>Open folder</span>`;
      dirBtn.addEventListener('click', () => pickFolder());
      // Browsers without the folder picker: a folder upload, not remembered.
      const dirInput = el('input');
      dirInput.type = 'file';
      dirInput.hidden = true;
      dirInput.setAttribute('webkitdirectory', '');
      dirInput.addEventListener('change', () => {
        const files = Array.from(dirInput.files || []);
        dirInput.value = '';
        if (!files.length) return;
        const rel = (f: File) => (f as any).webkitRelativePath || f.name;
        const name = rel(files[0]).split('/')[0] || 'Folder';
        const found = files
          .filter((f) => isEmlName(f.name) && !rel(f).split('/').some((part: string) => part.startsWith('.')))
          .map((f) => ({ path: rel(f).split('/').slice(1).join('/') || f.name, file: f }))
          .sort((a, b) => b.file.lastModified - a.file.lastModified)
          .slice(0, MAX_FOLDER_FILES);
        folder = { name, meta: {}, state: 'ok', truncated: found.length >= MAX_FOLDER_FILES };
        applyScan(found);
      });
      const adds = el('div', `${CLS}-adds`);
      adds.append(addBtn, dirBtn);
      fileInput.addEventListener('change', () => fileInput.files && addFiles(Array.from(fileInput.files)).then(() => (fileInput.value = '')));
      const selBar = el('div', `${CLS}-sel`);
      const selCount = el('span');
      const selAll = el('button', '', 'All');
      selAll.type = 'button';
      selAll.title = 'Tick every email';
      const selClear = el('button', '', 'Clear');
      selClear.type = 'button';
      selClear.title = 'Untick all, and send just the open email';
      selAll.addEventListener('click', () => (items.forEach((it) => setChecked(it, true)), sync()));
      selClear.addEventListener('click', () => (checked.clear(), sync()));
      selBar.append(selCount, selAll, selClear);
      lib.append(list, selBar, adds, fileInput, dirInput);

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
      subjRow.append(subj, reset, paletteButton(), closeBtn);
      head.appendChild(subjRow);

      const toRow = el('div', `${CLS}-to-row`);
      const toLabel = el('label', '', 'To');
      const field = el('div', `${CLS}-to`);
      const input = el('input');
      input.type = 'text';
      input.inputMode = 'email';
      input.autocomplete = 'email';
      input.id = `${CLS}-to-input`;
      input.setAttribute('role', 'combobox');
      input.setAttribute('aria-autocomplete', 'list');
      input.setAttribute('aria-expanded', 'false');
      toLabel.htmlFor = input.id;
      field.appendChild(input);
      const suggest = el('div', `${CLS}-suggest`);
      suggest.id = `${CLS}-suggest`;
      suggest.setAttribute('role', 'listbox');
      suggest.setAttribute('aria-label', 'Remembered recipients');
      suggest.hidden = true;
      input.setAttribute('aria-controls', suggest.id);
      toRow.append(toLabel, field, go, suggest);
      const peopleEl = el('div', `${CLS}-people`);
      peopleEl.setAttribute('role', 'group');
      peopleEl.setAttribute('aria-label', 'Saved recipients');
      const hintsEl = el('div', `${CLS}-hints`);
      const statusLine = el('div', `${CLS}-status`);
      statusLine.setAttribute('aria-live', 'polite');
      // Recipients and Send sit under the email, like a reply box.
      const foot = el('div', `${CLS}-foot`);
      foot.append(toRow, peopleEl, hintsEl, statusLine);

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
      pane.append(head, bar, viewEl, foot);
      main.append(lib, pane);
      root.append(main);

      const setStatus = (text = '', state: 'ok' | 'error' | '' = '') => {
        statusLine.textContent = text;
        state ? (statusLine.dataset.state = state) : delete statusLine.dataset.state;
      };

      /** No key (the portable package ships without one): say so, with a way to paste it. */
      const notSetUp = () => {
        setStatus('Sending isn’t set up on this server.', 'error');
        const setup = el('button', `${CLS}-setup`, 'Set up sending…');
        setup.type = 'button';
        setup.addEventListener('click', async () => {
          if (!(await openSendingSettings()) || !root.isConnected) return;
          status = await sendStatus();
          status.enabled ? setStatus(`Sending from ${status.from}.`, 'ok') : notSetUp();
          renderGo();
        });
        statusLine.append(' ', setup);
      };

      /* --- data --- */
      const compileDesign = async () => {
        if (design.compiled || design.error) return;
        try {
          const p = await sendPayload(editor, []);
          design.compiled = { subject: p.subject, html: p.html, text: p.text, inline: p.inline, attachments: [], from: null, to: [], cc: [], replyTo: [] };
        } catch {
          design.error = 'This design couldn’t be compiled.';
        }
      };

      const ensureParsed = (item: Item) => {
        if (item.compiled || item.error || !item.stored) return;
        try {
          const parsed = parseEml(item.stored.raw);
          item.compiled = fromParsed(parsed);
          learn([...parsed.to, ...parsed.cc]);
          if (!parsed.html && !parsed.text) item.error = 'No HTML or text body in this file.';
        } catch {
          item.error = 'This file couldn’t be read as an email.';
        }
      };

      const toItem = (rec: StoredEml): Item => ({ id: rec.id, name: rec.name, size: rec.size, sentAt: rec.sentAt, subject: rec.subject, stored: rec });

      async function addFiles(files: File[]) {
        const skipped: string[] = [];
        const added: Item[] = [];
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
          added.push(item);
          first = first || item;
        }
        // Several at once: ticked, ready to send together.
        if (added.length > 1) added.forEach((it) => setChecked(it, true));
        first ? await select(first) : renderList();
        skipped.length && setStatus(skipped.join('. ') + '.', 'error');
      }

      /* --- the folder --- */
      const folderItems = () => items.filter((it) => it.path !== undefined);

      /** Keep a subject change or send time: in the library, or in the folder's notes. */
      function persist(item: Item) {
        if (item.path === undefined) return item.stored && saveEml(item.stored);
        if (!folder) return;
        const m: FolderMeta = { sentAt: item.sentAt, subject: item.subject };
        m.sentAt || m.subject !== undefined ? (folder.meta[item.path] = m) : delete folder.meta[item.path];
        folder.handle && kvSet(FOLDER_KEY, { handle: folder.handle, meta: folder.meta } as SavedFolder);
      }

      /** Swap in a fresh listing, keeping ticks (and anything parsed) for files that didn't change. */
      async function applyScan(found: FolderFile[]) {
        const f = folder;
        const old = new Map(folderItems().map((it) => [it.path!, it]));
        const next: Item[] = [];
        for (const { path, file } of found) {
          const prev = old.get(path);
          if (prev && prev.modified === file.lastModified && prev.size === file.size) {
            next.push(prev);
            continue;
          }
          const meta = f?.meta[path] || {};
          const big = file.size > MAX_FILE;
          const rec: StoredEml = { id: `dir:${path}`, name: path, raw: big ? '' : await readEmlFile(file), size: file.size, addedAt: file.lastModified, ...meta };
          const item: Item = { ...toItem(rec), path, modified: file.lastModified };
          if (big) item.error = 'Over 10 MB.';
          if (prev && checked.has(prev)) checked.add(item);
          next.push(item);
        }
        if (folder !== f) return;
        const keep = new Set(next);
        old.forEach((it) => keep.has(it) || checked.delete(it));
        items.splice(0, items.length, ...items.filter((it) => it.path === undefined), ...next);
        if (!items.includes(selected)) {
          const updated = selected.path !== undefined ? next.find((it) => it.path === selected.path) : undefined;
          await select(updated || design);
        } else busy ? renderList() : sync();
      }

      let scanning: Promise<void> | null = null;
      /** List the folder again; `ask` (from a click) may bring up the browser's permission prompt. */
      function rescan(ask = false) {
        return (scanning =
          scanning ||
          (async () => {
            const f = folder;
            if (!f?.handle) return;
            try {
              if (!(await canRead(f.handle, ask))) {
                f.state = 'locked';
                return;
              }
              f.state = 'scanning';
              renderList();
              const found = await scanFolder(f.handle);
              if (folder !== f) return;
              f.truncated = found.length >= MAX_FOLDER_FILES;
              f.state = 'ok';
              await applyScan(found);
            } catch (err: any) {
              f.state = 'error';
              f.error = `Couldn’t read the folder: ${err?.message || err}`;
            } finally {
              scanning = null;
              folder === f && renderList();
            }
          })());
      }

      async function openFolder(handle: FileSystemDirectoryHandle) {
        const same = folder?.handle && (await (folder.handle as any).isSameEntry?.(handle));
        if (!same) {
          folderItems().forEach((it) => checked.delete(it));
          items.splice(0, items.length, ...items.filter((it) => it.path === undefined));
          folder = { name: handle.name, handle, meta: {}, state: 'scanning' };
          await kvSet(FOLDER_KEY, { handle, meta: {} } as SavedFolder);
        }
        await rescan(true);
      }

      async function pickFolder() {
        const picker = (window as any).showDirectoryPicker;
        if (typeof picker !== 'function') return dirInput.click();
        try {
          await openFolder(await picker.call(window, { id: 'mahmail-send', mode: 'read' }));
        } catch (err: any) {
          if (err?.name !== 'AbortError') setStatus(`Couldn’t open that folder: ${err?.message || err}`, 'error');
        }
      }

      function closeFolder() {
        folderItems().forEach((it) => checked.delete(it));
        const wasOpen = selected.path !== undefined;
        items.splice(0, items.length, ...items.filter((it) => it.path === undefined));
        folder = null;
        kvSet(FOLDER_KEY, undefined);
        wasOpen ? select(design) : sync();
      }

      /** Header over the folder's files: tick all, name, count, rescan, close. */
      function folderHeader(files: Item[]) {
        const f = folder!;
        const head = el('div', `${CLS}-dir`);
        if (files.length) {
          const on = files.filter((it) => checked.has(it)).length;
          const box = el('button', `${CLS}-check`);
          box.type = 'button';
          box.setAttribute('role', 'checkbox');
          box.setAttribute('aria-checked', on === files.length ? 'true' : on ? 'mixed' : 'false');
          box.setAttribute('aria-label', `Tick every email in ${f.name}`);
          box.title = on === files.length ? 'Untick the whole folder' : 'Tick the whole folder';
          box.innerHTML = uiIcon('check');
          box.addEventListener('click', () => {
            const all = on !== files.length;
            files.forEach((it) => setChecked(it, all));
            sync();
          });
          head.appendChild(box);
        }
        const name = el('span', 'n');
        name.innerHTML = uiIcon('folder');
        name.appendChild(el('span', '', f.name));
        name.title = f.handle ? `${f.name}: read in place, rescanned when you come back to this page` : `${f.name}: a copy, read once`;
        head.appendChild(name);
        if (f.state === 'locked') {
          const again = el('button', `${CLS}-reconnect`, 'Reconnect');
          again.type = 'button';
          again.title = 'The browser asks again for access after a restart';
          again.addEventListener('click', () => rescan(true));
          head.appendChild(again);
        } else {
          const count = el('span', 'c', f.state === 'scanning' && !files.length ? '…' : `${files.length}${f.truncated ? '+' : ''}`);
          count.title = f.truncated ? `Showing the newest ${MAX_FOLDER_FILES} .eml files` : `${files.length} .eml file${files.length === 1 ? '' : 's'}`;
          head.appendChild(count);
          if (f.handle) {
            const again = iconButton('reset', 'Look for new and changed files', '');
            f.state === 'scanning' && again.querySelector('svg')?.classList.add('is-spin');
            again.addEventListener('click', () => rescan(true));
            head.appendChild(again);
          }
        }
        const x = iconButton('close', `Close ${f.name} (files stay on disk)`, '');
        x.addEventListener('click', closeFolder);
        head.appendChild(x);
        return head;
      }

      const subjectOf = (item: Item) => item.subject ?? item.compiled?.subject ?? '';

      function setChecked(item: Item, on: boolean) {
        if (!on) return void checked.delete(item);
        checked.add(item);
        item === design && compileDesign().then(() => busy || sync());
      }

      /** Tick or untick; Shift ticks the run from the last one ticked. */
      function toggleCheck(item: Item, range = false) {
        const on = !checked.has(item);
        if (range && anchor && items.includes(anchor)) {
          const [a, b] = [items.indexOf(anchor), items.indexOf(item)].sort((x, y) => x - y);
          items.slice(a, b + 1).forEach((it) => setChecked(it, on));
        } else setChecked(item, on);
        anchor = item;
        sync();
      }

      /** What Send sends: the ticked emails in list order, or the open one. */
      const batch = () => (checked.size ? items.filter((it) => checked.has(it)) : [selected]);
      const sendable = (item: Item) => !!item.compiled && !item.error;

      /** Header lines this send rewrites in the file. */
      const changesFor = (item: Item): HeaderChange[] => {
        const c = item.compiled;
        if (!c) return [];
        const out: HeaderChange[] = [];
        const fromAddr = addressOf(status.from);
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
        list.classList.toggle('has-checks', checked.size > 0);
        selBar.hidden = checked.size === 0;
        selCount.textContent = `${checked.size} selected`;
        selAll.hidden = checked.size === items.length;
        const inFolder = folderItems();
        const appendFolder = () => {
          list.appendChild(folderHeader(inFolder));
          const note = folder!.state === 'error' ? folder!.error! : folder!.state === 'ok' && !inFolder.length ? 'No .eml files in this folder.' : '';
          note && list.appendChild(el('div', `${CLS}-note`, note));
        };
        items.forEach((item) => {
          if (folder && item === inFolder[0]) appendFolder();
          const row = el('div', `${CLS}-item${item === selected ? ' is-on' : ''}${item.id === DESIGN_ID ? ' is-design' : ''}${item.path !== undefined ? ' is-dir' : ''}`);
          const pick = el('button', `${CLS}-pick`);
          pick.type = 'button';
          pick.setAttribute('aria-current', String(item === selected));
          if (item.stored) ensureParsed(item);
          const title = subjectOf(item) || item.name;
          pick.appendChild(el('span', 's', title));
          const m = el('span', 'm');
          m.appendChild(el('span', 'f', item.id === DESIGN_ID ? 'This design' : item.name));
          if (item.error && item.id !== DESIGN_ID) m.appendChild(el('span', 't is-error', 'Can’t send'));
          else if (item.sendError) m.appendChild(el('span', 't is-error', 'Not sent'));
          else if (item.sentAt) m.appendChild(el('span', 't', fmtSent(item.sentAt)));
          pick.appendChild(m);
          pick.title = item.error || item.sendError || title;
          pick.addEventListener('click', (e) => (e.shiftKey || e.ctrlKey || e.metaKey ? toggleCheck(item, e.shiftKey) : select(item)));
          const box = el('button', `${CLS}-check`);
          box.type = 'button';
          box.setAttribute('role', 'checkbox');
          box.setAttribute('aria-checked', String(checked.has(item)));
          box.setAttribute('aria-label', `Send ${title}`);
          box.title = checked.has(item) ? 'Leave out of this send' : 'Tick to send with others (Shift for a range)';
          box.innerHTML = uiIcon('check');
          box.addEventListener('click', (e) => toggleCheck(item, e.shiftKey));
          row.append(pick, box);
          if (item.stored && item.path === undefined) {
            const del = iconButton('close', `Remove ${item.name}`, `${CLS}-del`);
            del.addEventListener('click', async () => {
              await removeEml(item.id);
              items.splice(items.indexOf(item), 1);
              checked.delete(item);
              item === selected ? select(design) : renderList();
            });
            row.appendChild(del);
          }
          list.appendChild(row);
        });
        if (folder && !inFolder.length) appendFolder();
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
        peopleEl.textContent = '';
        hintsEl.textContent = '';
        to.forEach((addr) => {
          const chip = el('span', `${CLS}-chip${isEmail(addr) ? '' : ' is-bad'}`);
          chip.title = isEmail(addr) ? (nameOf(addr) ? `${nameOf(addr)} <${addr}>` : addr) : 'Not a valid email address';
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
        const has = (a: string) => to.some((v) => sameAddr(v, a));
        // Saved people: tick who gets this send instead of retyping each time.
        const saved = recentRecipients();
        const savedSet = new Set(saved.map((a) => a.toLowerCase()));
        saved.forEach((addr) => {
          const on = has(addr);
          const pill = el('span', `${CLS}-person${on ? ' is-on' : ''}`);
          const toggle = el('button', `${CLS}-person-toggle`);
          toggle.type = 'button';
          toggle.setAttribute('role', 'checkbox');
          toggle.setAttribute('aria-checked', String(on));
          toggle.setAttribute('aria-label', `Send to ${addr}`);
          toggle.title = nameOf(addr) ? `${nameOf(addr)} <${addr}>` : addr;
          const box = el('span', `${CLS}-person-box`);
          box.innerHTML = uiIcon('check');
          toggle.append(box, el('span', 'a', addr));
          toggle.addEventListener('click', () => {
            to = has(addr) ? to.filter((v) => !sameAddr(v, addr)) : [...to, addr];
            sync();
          });
          const del = iconButton('close', `Forget ${addr}`, `${CLS}-person-del`);
          del.addEventListener('click', (e) => {
            e.stopPropagation();
            forgetRecipient(addr);
            names.delete(addr.toLowerCase());
            to = to.filter((v) => !sameAddr(v, addr));
            sync();
          });
          pill.append(toggle, del);
          peopleEl.appendChild(pill);
        });
        if (saved.length > 1) {
          const onCount = saved.filter(has).length;
          const act = el('span', `${CLS}-people-act`);
          if (onCount < saved.length) {
            const allBtn = el('button', '', 'All');
            allBtn.type = 'button';
            allBtn.title = 'Tick everyone in your saved list';
            allBtn.addEventListener('click', () => {
              to = [...to, ...saved.filter((a) => !has(a))];
              sync();
            });
            act.appendChild(allBtn);
          }
          if (onCount > 0) {
            const clearBtn = el('button', '', 'Clear');
            clearBtn.type = 'button';
            clearBtn.title = 'Untick everyone in your saved list';
            clearBtn.addEventListener('click', () => {
              to = to.filter((v) => !savedSet.has(v.toLowerCase()));
              sync();
            });
            act.appendChild(clearBtn);
          }
          act.children.length && peopleEl.appendChild(act);
        }
        // One click away: the file's own recipients not already in the saved checklist.
        const c = selected.compiled;
        const hints: [string, string][] = [];
        c?.to.forEach((a) => !has(a.address) && !savedSet.has(a.address.toLowerCase()) && hints.push([a.address, 'In the file’s To']));
        c?.cc.forEach((a) => !has(a.address) && !savedSet.has(a.address.toLowerCase()) && !hints.some(([h]) => sameAddr(h, a.address)) && hints.push([a.address, 'In the file’s Cc']));
        hints.slice(0, 4).forEach(([addr, why]) => {
          const hint = el('button', `${CLS}-hint`);
          hint.type = 'button';
          hint.title = `${nameOf(addr) ? `${nameOf(addr)}. ` : ''}${why}. Click to add.`;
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
      const recipients = () => [...to, ...parseTyped(input.value).map((a) => a.address)];

      /* --- remembered recipients, as you type --- */
      interface Suggestion {
        address: string;
        name: string;
        /** Only remembered ones can be forgotten; the file's own are just shown. */
        recent: boolean;
      }
      let matches: Suggestion[] = [];
      let active = -1;
      const mark = (text: string, q: string) => {
        const span = el('span', 'x');
        const i = q ? text.toLowerCase().indexOf(q) : -1;
        if (i < 0) return (span.textContent = text), span;
        span.append(text.slice(0, i), el('mark', '', text.slice(i, i + q.length)), text.slice(i + q.length));
        return span;
      };
      function closeSuggest() {
        suggest.hidden = true;
        matches = [];
        active = -1;
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
      }
      /** Matches for what's being typed: the file's own recipients, then everyone sent to before. */
      function renderSuggest(force = false) {
        const q = input.value.trim().toLowerCase();
        if (document.activeElement !== input || (!q && !force)) return closeSuggest();
        const pool: Suggestion[] = [];
        const seen = new Set(to.map((a) => a.toLowerCase()));
        const add = (address: string, recent: boolean) => {
          const key = address.toLowerCase();
          if (seen.has(key) || !isEmail(address)) return;
          seen.add(key);
          pool.push({ address, name: nameOf(address), recent });
        };
        const c = selected.compiled;
        [...(c?.to || []), ...(c?.cc || [])].forEach((a) => add(a.address, false));
        recentRecipients().forEach((a) => add(a, true));
        const hit = (s: Suggestion) => (!q ? 0 : s.address.toLowerCase().startsWith(q) || s.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) ? 1 : s.address.toLowerCase().includes(q) || s.name.toLowerCase().includes(q) ? 2 : 0);
        matches = pool
          .map((s, n) => ({ s, n, rank: hit(s) }))
          .filter((m) => !q || m.rank)
          .sort((a, b) => a.rank - b.rank || a.n - b.n)
          .slice(0, 8)
          .map((m) => m.s);
        // Typed a whole address that's the only match: nothing to suggest.
        if (!matches.length || (matches.length === 1 && sameAddr(matches[0].address, q))) return closeSuggest();
        active = Math.min(Math.max(active, isEmail(q) ? -1 : 0), matches.length - 1);
        suggest.textContent = '';
        matches.forEach((m, n) => {
          const opt = el('div', `${CLS}-opt${n === active ? ' is-active' : ''}`);
          opt.id = `${CLS}-opt-${n}`;
          opt.setAttribute('role', 'option');
          opt.setAttribute('aria-selected', String(n === active));
          const text = el('span');
          m.name && text.appendChild(Object.assign(mark(m.name, q), { className: 'n' }));
          text.appendChild(Object.assign(mark(m.address, q), { className: 'a' }));
          opt.appendChild(text);
          if (!m.recent) opt.appendChild(el('span', 'w', 'In the file'));
          else {
            const forget = iconButton('close', `Forget ${m.address}`, `${CLS}-forget`);
            forget.tabIndex = -1;
            forget.addEventListener('click', (e) => {
              e.stopPropagation();
              forgetRecipient(m.address);
              names.delete(m.address.toLowerCase());
              renderSuggest(true);
              renderTo();
            });
            opt.appendChild(forget);
          }
          opt.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus in the field
          opt.addEventListener('mousemove', () => active !== n && ((active = n), paintActive()));
          opt.addEventListener('click', () => pick(m));
          suggest.appendChild(opt);
        });
        suggest.hidden = false;
        input.setAttribute('aria-expanded', 'true');
        paintActive();
      }
      function paintActive() {
        Array.from(suggest.children).forEach((opt, n) => {
          opt.classList.toggle('is-active', n === active);
          opt.setAttribute('aria-selected', String(n === active));
          n === active && (opt as HTMLElement).scrollIntoView?.({ block: 'nearest' });
        });
        active >= 0 ? input.setAttribute('aria-activedescendant', `${CLS}-opt-${active}`) : input.removeAttribute('aria-activedescendant');
      }
      function pick(m: Suggestion) {
        input.value = '';
        to.some((x) => sameAddr(x, m.address)) || to.push(m.address);
        closeSuggest();
        sync();
        input.focus();
      }

      function renderGo() {
        if (busy) return;
        go.classList.remove('is-done');
        const all = recipients();
        const valid = all.length > 0 && all.every(isEmail);
        const emails = batch();
        const ready = emails.filter(sendable);
        const many = checked.size > 0 && emails.length > 1;
        go.disabled = !valid || !ready.length;
        go.innerHTML = `${uiIcon('mail')}<span>${many ? `Send ${ready.length}` : 'Send'}</span>`;
        const left = emails.length - ready.length;
        const what = many ? `${ready.length} emails${left ? ` (${left} can’t be sent)` : ''}` : '';
        go.title =
          (!ready.length && (emails[0]?.error || 'Nothing to send')) ||
          (!all.length ? 'Add an address first' : !valid ? 'Fix the address in red' : `Send ${what ? `${what} ` : ''}to ${all.join(', ')} from ${status.from}  (Ctrl+Enter)`);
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
          const eml = buildEml(c.html, { from: status.from || 'sender', to: to.join(', ') || '(add an address)', subject: subjectOf(selected), text: c.text }, openedAt, c.inline as any);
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
        const typed = parseTyped(input.value);
        input.value = '';
        closeSuggest();
        if (!typed.length) return false;
        learn(typed);
        saveRecentRecipients(typed);
        typed.forEach(({ address }) => !to.some((x) => sameAddr(x, address)) && to.push(address));
        sync();
        return true;
      };
      input.addEventListener('keydown', (e) => {
        const open = !suggest.hidden && matches.length > 0;
        if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
          e.preventDefault();
          const n = matches.length;
          active = e.key === 'ArrowDown' ? (active + 1) % n : active <= 0 ? n - 1 : active - 1;
          return paintActive();
        }
        if (!open && e.key === 'ArrowDown') {
          e.preventDefault();
          return renderSuggest(true);
        }
        if (open && e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          return closeSuggest();
        }
        const mod = e.ctrlKey || e.metaKey;
        if (open && active >= 0 && (e.key === 'Enter' || e.key === 'Tab') && !mod) {
          e.preventDefault();
          return pick(matches[active]);
        }
        // A space ends an address, but not a name being typed (“Jane Doe <…>”, or searching “jane d”).
        const ends = ['Enter', ',', ';', 'Tab'].includes(e.key) || (e.key === ' ' && isEmail(input.value));
        if (ends && input.value.trim() && !(e.key === 'Enter' && mod)) {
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
      input.addEventListener('input', () => {
        active = -1;
        renderSuggest();
        renderGo();
      });
      input.addEventListener('blur', () => commit());
      field.addEventListener('mousedown', (e) => e.target === field && (e.preventDefault(), input.focus()));

      const commitSubject = () => {
        const text = (subj.textContent || '').replace(/\s+/g, ' ').trim();
        const original = selected.compiled?.subject ?? '';
        selected.subject = text === original ? undefined : text;
        if (selected.stored) {
          selected.stored.subject = selected.subject;
          persist(selected);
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
          persist(selected);
        }
        sync();
      });

      const payloadFor = (item: Item, c: Compiled): SendRequest => {
        const payload: SendRequest = { to, subject: subjectOf(item) || '(no subject)', html: c.html, text: c.text || undefined, inline: c.inline };
        if (item.stored) {
          Object.assign(payload, {
            attachments: c.attachments,
            replyTo: c.replyTo.map((a) => a.address),
            fromName: c.from?.name || undefined,
            originalTo: [...c.to, ...c.cc].map((a) => a.address),
          });
        }
        return payload;
      };

      const markSent = (item: Item) => {
        item.sentAt = Date.now();
        item.sendError = undefined;
        if (item.stored) {
          item.stored.sentAt = item.sentAt;
          persist(item);
        } else designSentAt = item.sentAt;
      };

      go.addEventListener('click', async () => {
        commit();
        if (busy || !to.length || !to.every(isEmail)) return renderGo();
        const emails = batch();
        if (emails.includes(design)) await compileDesign();
        const ready = emails.filter(sendable);
        if (!ready.length || busy) return renderGo();
        busy = true;
        const total = ready.length * to.length;
        const over = pref('sendAskOver');
        if (over && total > over && !(await confirm('Send them all?', `${plural(ready.length, 'email')} to ${plural(to.length, 'address', 'addresses')}: ${total} messages.`, 'Send'))) {
          busy = false;
          return renderGo();
        }
        go.disabled = true;
        setStatus();
        const id = ready.length > 1 ? `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}` : '';
        const sent: Item[] = [];
        const failed: Item[] = [];
        let stopped = '';
        let delivered: string[] = to;
        for (let n = 0; n < ready.length; n++) {
          const item = ready[n];
          if (n) await sendPause();
          go.innerHTML = `${uiIcon('reset', 'is-spin')}<span>${ready.length > 1 ? `Sending ${n + 1} of ${ready.length}…` : 'Sending…'}</span>`;
          const res = await postSend(payloadFor(item, item.compiled!), id);
          if (res.ok) {
            delivered = res.to;
            markSent(item);
            sent.push(item);
          } else {
            item.sendError = res.error;
            failed.push(item);
            // Limits, setup and network problems fail the rest too; a bad email only fails itself.
            if (res.status !== 400 && res.status !== 413) {
              stopped = res.error;
              break;
            }
          }
          renderList();
        }
        busy = false;
        if (sent.length) rememberRecipients(delivered, Object.fromEntries(delivered.map((a) => [a, nameOf(a)]).filter(([, n]) => n)));
        // What failed stays ticked to retry; when all went, the ticks stay for the next address.
        if (failed.length && ready.length > 1) {
          checked.clear();
          ready.filter((it) => !sent.includes(it)).forEach((it) => checked.add(it));
        }
        const who = delivered.length > 2 ? `${delivered.length} people` : delivered.join(' and ');
        const name = (it: Item) => it.stored?.name || 'This design';
        if (!sent.length) setStatus(ready.length > 1 ? `Nothing sent. ${failed[0].sendError}` : failed[0].sendError, 'error');
        else if (!failed.length) setStatus(ready.length > 1 ? `Sent ${sent.length} emails to ${who}` : `Sent to ${who}`, 'ok');
        else if (stopped) setStatus(`Sent ${sent.length} of ${ready.length}, then stopped: ${stopped}`, 'error');
        else setStatus(`Sent ${sent.length} of ${ready.length}. ${failed.map((it) => `${name(it)}: ${it.sendError}`).join(' ')}`, 'error');
        sync();
        if (failed.length) return;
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
        // A dropped folder opens as the folder (Chromium hands over a handle; must be asked for now, in the event).
        const handles = Array.from(e.dataTransfer?.items || [])
          .filter((it) => it.kind === 'file' && typeof (it as any).getAsFileSystemHandle === 'function')
          .map((it) => (it as any).getAsFileSystemHandle() as Promise<FileSystemHandle | null>);
        const files = Array.from(e.dataTransfer?.files || []);
        Promise.all(handles)
          .catch(() => [] as (FileSystemHandle | null)[])
          .then(async (got) => {
            const dirs = got.filter((h): h is FileSystemDirectoryHandle => h?.kind === 'directory');
            const loose = files.filter((f) => !dirs.some((d) => d.name === f.name));
            loose.length && (await addFiles(loose));
            dirs[0] && (await openFolder(dirs[0]));
          });
      });

      // Esc closes the page, unless something inside used it (the subject, the suggestions).
      const onKey = (e: KeyboardEvent) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        e.preventDefault();
        close();
      };
      // Back from the file manager: pick up new and changed files.
      const onFocus = () => folder?.handle && folder.state === 'ok' && !busy && rescan();
      const close = () => {
        if (!root.isConnected) return;
        closeOpen = null;
        document.removeEventListener('keydown', onKey);
        window.removeEventListener('focus', onFocus);
        offPalette();
        root.remove();
        editor.stopCommand(cmdSendPanel);
        editor.trigger(evSendPanel, false);
      };
      closeBtn.addEventListener('click', close);
      document.addEventListener('keydown', onKey);
      const offPalette = provideSendPlace({
        emails: () =>
          items.map((it) => ({ id: it.id, name: it.name, detail: it === design ? subjectOf(it) : it.subject ?? it.compiled?.subject, open: it === selected, ticked: checked.has(it), show: () => select(it), toggle: () => toggleCheck(it) })),
        ready: () => !go.disabled && !busy,
        send: () => go.click(),
        add: () => fileInput.click(),
        folder: { pick: () => pickFolder(), rescan: () => rescan(true), close: () => closeFolder(), name: () => folder?.name || null },
        people: () => recentRecipients().map((address) => ({ address, name: nameOf(address) })),
        to: () => to,
        addTo: (typed) => {
          const found = parseTyped(typed).filter((a) => isEmail(a.address));
          learn(found);
          saveRecentRecipients(found);
          to = [...to, ...found.map((a) => a.address).filter((a) => !to.some((x) => sameAddr(x, a)))];
          sync();
        },
        removeTo: (address) => {
          to = to.filter((a) => !sameAddr(a, address));
          sync();
        },
        tickAll: () => (items.forEach((it) => setChecked(it, true)), sync()),
        tickNone: () => (checked.clear(), sync()),
        view: { now: () => view, set: (v) => ((view = v), renderView()) },
        close,
      });
      document.body.appendChild(root);
      closeOpen = close;
      editor.trigger(evSendPanel, true);

      (await loadLibrary()).forEach((rec) => items.push(toItem(rec)));
      const wanted = lastSelected;
      const again = items.find((it) => it.id === wanted) || design;
      await select(again);
      status.enabled || notSetUp();
      if (again !== design) compileDesign();
      if (!to.length) input.focus();
      window.addEventListener('focus', onFocus);

      // The folder from last time: listed again if the browser still allows it, else one click to reconnect.
      const saved = await kvGet<SavedFolder>(FOLDER_KEY);
      if (saved?.handle && root.isConnected && !folder) {
        folder = { name: saved.handle.name, handle: saved.handle, meta: saved.meta || {}, state: 'scanning' };
        await rescan();
        const last = selected === design && wanted !== DESIGN_ID ? items.find((it) => it.id === wanted) : undefined;
        last && root.isConnected && (await select(last));
      }
    },
    stop() {
      closeOpen?.();
    },
  });
  editor.on('destroy', () => closeOpen?.());
};
