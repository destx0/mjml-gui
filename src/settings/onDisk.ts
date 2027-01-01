/**
 * The settings, kept by the app's own server too (data/settings.json): every
 * browser on this computer has the same, and clearing one loses nothing. Each
 * part of the app still reads and writes localStorage as it always did; here
 * what changes there is sent on, and what changes elsewhere is put in.
 *
 * On a first meeting the file's value wins, and what only this browser has is
 * added to it. Later, what was changed here while the server was off wins
 * (`marks`). Nothing of this without a server (the public copy).
 */
import { type DaemonNews, daemon, daemonJson, onDaemonNews, pageId } from '../core/daemon';
import { reloadSettings } from './reload';
import { isPreference } from './settingsFile';

/** Where this browser was, not how someone likes it. */
const HERE = ['mahmail.views', 'mahmail.palette', 'mahmail.studio.tree', 'mjml-recent-files', 'mahmail.firstPaint'];
const isShared = (k: string) => isPreference(k) && !HERE.includes(k) && !k.startsWith('mahmail.tabs.');

/** Shown at once in other tabs. The rest (a panel's width, what was folded) is there the next time: nothing moves under someone's hands. */
const LIVE = ['mahmail.app.prefs', 'mjml-theme', 'mahmail.look', 'mahmail.iconPack', 'mahmail.keys', 'mahmail.layouts', 'mahmail.emulators', 'mahmail.views.prefs', 'mahmail.outlookWorker', 'mahmail.outputMode', 'mahmail-compat-settings', 'mahmail-export-images', 'mahmail-export-fonts', 'mah-outlook-engine', 'mah-outlook-worker', 'mjml-canvas-desk', 'mjml-canvas-desk-color'];

const API = '/api/daemon/settings';
const WAIT_MS = 400;
type Values = Record<string, string | null>;

/** What the server has, as far as known: only what differs from it is sent. */
const known = new Map<string, string | null>();
let changed = new Set<string>();
let timer: ReturnType<typeof setTimeout> | undefined;
let quiet = false;

/** What each was when this browser and the file last agreed, in short. Not one of our own names: no backup or reset takes it. */
const MARKS = 'mah.settings.synced';
let marks: Record<string, string> = {};
const sign = (v: string | null) => {
  let n = 5381;
  for (let i = 0; i < (v ?? '').length; i++) n = (n * 33) ^ v!.charCodeAt(i);
  return v === null ? '-' : `${v.length}.${(n >>> 0).toString(36)}`;
};
function agree(values: Values) {
  for (const [k, v] of Object.entries(values)) marks[k] = sign(v);
  try {
    // Together with what other tabs wrote meanwhile.
    marks = { ...JSON.parse(localStorage.getItem(MARKS) || '{}'), ...marks };
    localStorage.setItem(MARKS, JSON.stringify(marks));
  } catch {
    // no room: the file wins next time
  }
}

function send(keepalive = false) {
  clearTimeout(timer);
  timer = undefined;
  const set: Values = {};
  for (const k of changed) {
    const v = localStorage.getItem(k);
    if ((known.get(k) ?? null) !== v) set[k] = v;
  }
  changed = new Set();
  if (!Object.keys(set).length) return;
  for (const [k, v] of Object.entries(set)) known.set(k, v);
  // Not there now: what it has is asked for again when it is back, and what differs then is sent.
  daemonJson(API, { set }, { keepalive }).then(
    () => agree(set),() => Object.keys(set).forEach((k) => (known.delete(k), changed.add(k))),
  );
}
function note(key: string) {
  if (quiet || !isShared(key)) return;
  changed.add(key);
  timer ??= setTimeout(() => send(), WAIT_MS);
}

/** Puts what the server has in this browser; the keys that were different. */
function take(values: Values, first = false): string[] {
  const other: string[] = [];
  const same: Values = {};
  quiet = true;
  try {
    for (const [k, v] of Object.entries(values)) {
      // Changed here a moment ago: that is the newer one, and on its way.
      if (!isShared(k) || changed.has(k)) continue;
      known.set(k, v);
      const own = localStorage.getItem(k);
      if (first && own !== v && marks[k] && marks[k] !== sign(own)) {
        changed.add(k);
        continue;
      }
      same[k] = v;
      if (own === v) continue;
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
      other.push(k);
    }
  } finally {
    quiet = false;
  }
  agree(same);
  return other;
}

async function meet(): Promise<string[]> {
  const { values } = await daemonJson<{ values: Values }>(API);
  try {
    marks = JSON.parse(localStorage.getItem(MARKS) || '{}') || {};
  } catch {
    marks = {};
  }
  const other = take(values, true);
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!;
    if (!(k in values) && isShared(k)) changed.add(k);
  }
  if (changed.size) timer ??= setTimeout(() => send(), WAIT_MS);
  return other;
}

/** Every way to write localStorage goes through these two (sessionStorage too: `send` finds nothing new then). */
function listen(): () => void {
  const { setItem, removeItem } = Storage.prototype;
  Storage.prototype.setItem = function (key, value) {
    setItem.call(this, key, value);
    note(String(key));
  };
  Storage.prototype.removeItem = function (key) {
    removeItem.call(this, key);
    note(String(key));
  };
  return () => Object.assign(Storage.prototype, { setItem, removeItem });
}

function hear(news: DaemonNews) {
  if (news.type === 'hello' && news.again) return void meet().then((other) => other.some((k) => LIVE.includes(k)) && reloadSettings(), () => undefined);
  if (news.type !== 'settings' || news.by.client === pageId) return;
  take(news.values);
  // Another tab of this browser wrote it: storage has it already, this page doesn't show it yet.
  if (Object.keys(news.values).some((k) => LIVE.includes(k))) reloadSettings();
}

/** Before the app starts: what it reads first is what the server has. Returns what ends it. */
export async function settingsOnDisk(): Promise<() => void> {
  if (!daemon() || daemon()!.role !== 'owner') return () => undefined;
  const silent = listen();
  try {
    if ((await meet()).length) reloadSettings();
  } catch {
    // Too old, or just gone: this browser's own, as without it.
  }
  const deaf = onDaemonNews(hear);
  const leave = () => send(true);
  addEventListener('pagehide', leave);
  return () => {
    clearTimeout(timer);
    timer = undefined;
    changed = new Set();
    known.clear();
    removeEventListener('pagehide', leave);
    deaf();
    silent();
  };
}
