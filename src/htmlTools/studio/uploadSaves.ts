/**
 * Saving the files added to this browser. Each has a timer of its own, so an
 * edit in one never drops the save of another; what is still unsaved when the
 * page goes away is noted and put back the next time.
 *
 * Several Studios (tabs of the app, tabs of the browser) can have the same
 * file open: a save says so to the others, which follow, and none writes over
 * text it hasn't seen (`state.conflicts`, the banner of folderSyncOps).
 */
import { toast } from '../../workspace/ui/kit';
import { type HtmlFile, saveFile, saveFileOver } from '../store';
import { type Doc, newId } from './types';

export const UPLOAD_SAVE_MS = 600;
const NOTE_KEY = 'mahmail.studio.unsaved.';

/* ---------- between Studios ---------- */

type Listener = (file: HtmlFile, from?: symbol) => void;
const listeners = new Set<Listener>();
let channel: BroadcastChannel | null = null;

const listen = (fn: Listener) => {
  listeners.add(fn);
  if (!channel && typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel('mahmail-studio-files');
    channel.onmessage = ({ data }) => typeof data?.id === 'string' && typeof data.html === 'string' && listeners.forEach((l) => l(data));
  }
  return () => {
    listeners.delete(fn);
    if (listeners.size) return;
    channel?.close();
    channel = null;
  };
};
const announce = (file: HtmlFile, from: symbol) => {
  listeners.forEach((l) => l(file, from));
  channel?.postMessage(file);
};

/* ---------- unsaved when the page went away ---------- */

const note = (id: string, value?: { base: string; html: string }) => {
  try {
    if (value) localStorage.setItem(NOTE_KEY + id, JSON.stringify(value));
    else localStorage.removeItem(NOTE_KEY + id);
  } catch {
    // private mode, or too big: the save under way has to make it
  }
};
const noteOf = (id: string): { base: string; html: string } | null => {
  try {
    const v = JSON.parse(localStorage.getItem(NOTE_KEY + id) || 'null');
    return typeof v?.base === 'string' && typeof v.html === 'string' ? v : null;
  } catch {
    return null;
  }
};

/** An added file with edits that aren't in the browser's storage yet (`upload` is what was last read or written there). */
export const isUploadDirty = (d: Doc) => d.kind === 'upload' && !!d.upload && d.text !== null && d.text !== d.upload.html;

export interface UploadSavesDeps {
  state: { docs: Doc[]; browserUploads: Doc[]; conflicts: Doc[] };
  isClosed: () => boolean;
  /** The text of `d` came from elsewhere: show it. */
  adopt: (d: Doc) => void;
  paintBanner: () => void;
  say: (msg: string, level?: '' | 'ok' | 'error') => void;
}

export function createUploadSaves({ state, isClosed, adopt, paintBanner, say }: UploadSavesDeps) {
  const me = Symbol('studio');
  const timers = new Map<string, number>();
  const writes = new Set<Promise<void>>();

  // The folder's files are listed while one is open: these wait in `browserUploads`.
  const uploads = () => [...new Set([...state.docs, ...state.browserUploads])].filter((d) => d.kind === 'upload');
  const waiting = () => uploads().filter((d) => isUploadDirty(d) && !state.conflicts.includes(d));

  const forget = (d: Doc) => {
    clearTimeout(timers.get(d.id));
    timers.delete(d.id);
  };
  const settle = (d: Doc) => {
    state.conflicts = state.conflicts.filter((x) => x !== d);
    paintBanner();
  };
  /** Someone else's text is in the storage, and `d` has edits of its own. */
  const clash = (d: Doc, theirs: HtmlFile) => {
    forget(d);
    d.upload = theirs;
    if (!state.conflicts.includes(d)) state.conflicts.push(d);
    paintBanner();
  };

  const put = async (d: Doc) => {
    const was = d.upload!;
    const text = d.text!;
    const file = { ...was, html: text };
    // From now on: what is typed meanwhile is saved over this.
    d.upload = file;
    const result = await saveFileOver(file, was.html);
    if (result === 'saved') {
      note(d.id);
      announce(file, me);
    } else if (result === 'failed') {
      if (d.upload === file) d.upload = was;
      if (!isClosed()) say(`Couldn’t save ${d.name} in this browser`, 'error');
    } else if (!isClosed()) clash(d, result);
    else {
      // No one left to ask: both are kept.
      const name = d.name.replace(/(\.[^.]+)?$/, '-mine$1');
      await saveFile({ id: newId(), name, html: text, addedAt: Date.now() });
      note(d.id);
      toast(`${d.name} was changed in another tab too: your version is kept as ${name}`);
    }
  };
  /** Save now. */
  const write = (d: Doc): Promise<void> => {
    forget(d);
    if (!isUploadDirty(d) || state.conflicts.includes(d)) return Promise.resolve();
    const done: Promise<void> = put(d).finally(() => writes.delete(done));
    writes.add(done);
    return done;
  };

  const schedule = (d: Doc) => {
    forget(d);
    if (state.conflicts.includes(d)) return;
    timers.set(d.id, window.setTimeout(() => void write(d), UPLOAD_SAVE_MS));
  };

  /** Everything waiting is on its way before this returns; resolved once it is written. */
  const flush = async () => {
    waiting().forEach((d) => void write(d));
    while (writes.size) await Promise.all(writes);
  };

  /** The page may go before the storage answers. */
  const leave = () => uploads().forEach((d) => isUploadDirty(d) && note(d.id, { base: d.upload!.html, html: d.text! }));

  /** Edits a closed page left behind, put back on the file just read. */
  const restore = (d: Doc) => {
    const left = noteOf(d.id);
    if (!left || !d.upload) return;
    if (left.html === d.text) return note(d.id);
    d.text = left.html;
    if (left.base === d.upload.html) void write(d);
    else clash(d, d.upload);
  };

  const off = listen((file, from) => {
    if (from === me || isClosed()) return;
    const d = uploads().find((x) => x.id === file.id);
    if (!d?.upload || d.upload.html === file.html) return;
    const mine = isUploadDirty(d);
    if (mine && d.text !== file.html) return clash(d, file);
    d.upload = file;
    if (mine) return settle(d);
    d.text = file.html;
    adopt(d);
  });

  return {
    schedule,
    write,
    flush,
    leave,
    restore,
    /** Taken off the list; its last edits come back with it. */
    remove(d: Doc) {
      forget(d);
      note(d.id);
      if (d.upload && d.text !== null) d.upload = { ...d.upload, html: d.text };
      settle(d);
    },
    pending: () => waiting().length > 0 || writes.size > 0,
    /** The file was added again: its text goes in, whatever was there. */
    async replace(d: Doc, html: string) {
      forget(d);
      d.upload = { ...d.upload!, html };
      d.text = html;
      settle(d);
      await saveFile(d.upload);
      announce(d.upload, me);
    },
    /** The banner's two answers. */
    useTheirs(d: Doc) {
      d.text = d.upload!.html;
      note(d.id);
      settle(d);
      adopt(d);
    },
    async keepMine(d: Doc) {
      settle(d);
      await write(d);
    },
    dispose() {
      off();
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
    },
  };
}

export type UploadSaves = ReturnType<typeof createUploadSaves>;
