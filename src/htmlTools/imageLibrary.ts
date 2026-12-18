/**
 * Studio's image library (2026-12-18): images that `cid:` references (and
 * plain file paths) in the emails stand for. `cid:logo` takes logo.png,
 * logo.jpg… from the library, in any case; `src="images/logo.png"` takes
 * logo.png. Two sources: images you add (kept in this browser, IndexedDB)
 * and images in the folder open in Studio (read again on Sync). Added ones
 * win when names clash.
 *
 * The preview draws them from object URLs; a message (send, .eml, the
 * Windows worker) carries them as inline parts under the template's own
 * cid (`cid:logo` stays `cid:logo`), as the Java side sends them.
 */
import type { InlinePart } from '../exportImages';

export interface LibImage {
  /** File name ("logo.png"). */
  name: string;
  type: string;
  blob: Blob;
  source: 'added' | 'folder';
  /** Where it is in the opened folder ("images/logo.png"). */
  path?: string;
}

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|bmp)$/i;
export const isImageFile = (f: { name: string; type?: string }) => IMAGE_EXT.test(f.name) || /^image\//.test(f.type || '');

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp' };
export const mimeOf = (name: string, type = '') => type || MIME[(/\.([a-z0-9]+)$/i.exec(name)?.[1] || '').toLowerCase()] || 'application/octet-stream';

/* ---------- matching ---------- */

const stem = (name: string) => name.replace(/\.[a-z0-9]+$/i, '');
/** Of several with one stem (logo.png, logo.jpg): this order. */
const EXT_RANK = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'];
const rank = (name: string) => {
  const i = EXT_RANK.indexOf((/\.([a-z0-9]+)$/i.exec(name)?.[1] || '').toLowerCase());
  return i < 0 ? EXT_RANK.length : i;
};

export interface ImageIndex {
  /** Every image in use, winners only (added before folder), by name. */
  images: LibImage[];
  find(ref: string): LibImage | null;
}

/** The library as one index: `find("logo")`, `find("Logo.PNG")`, `find("img/logo.png")`. */
export function indexImages(added: LibImage[], folder: LibImage[]): ImageIndex {
  const byName = new Map<string, LibImage>();
  [...added, ...folder].forEach((img) => {
    const k = img.name.toLowerCase();
    if (!byName.has(k)) byName.set(k, img);
  });
  const byStem = new Map<string, LibImage>();
  Array.from(byName.values())
    .sort((a, b) => (a.source === b.source ? 0 : a.source === 'added' ? -1 : 1) || rank(a.name) - rank(b.name))
    .forEach((img) => {
      const k = stem(img.name).toLowerCase();
      if (!byStem.has(k)) byStem.set(k, img);
    });
  return {
    images: Array.from(byName.values()),
    find(ref: string) {
      let base = ref.replace(/^cid:/i, '').replace(/[?#].*$/, '').replace(/@.*$/, '').trim();
      base = base.slice(base.lastIndexOf('/') + 1);
      try {
        base = decodeURIComponent(base);
      } catch {
        // as written
      }
      const k = base.toLowerCase();
      if (!k) return null;
      return byName.get(k) || byStem.get(k) || byStem.get(stem(k)) || null;
    },
  };
}

/* ---------- references in the HTML ---------- */

const ATTR_RE = /(\s(?:src|background)\s*=\s*)(["'])([^"']*)\2/gi;
const URL_RE = /url\((['"]?)([^'")]+)\1\)/gi;
/** A plain file path: no scheme, not protocol-relative, no template code. */
const isPath = (src: string) => !!src && !/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(src) && !/[$#{}]/.test(src) && IMAGE_EXT.test(src.replace(/[?#].*$/, ''));

/** What a source stands for: "cid:logo" → cid "logo"; "images/a.png" → a path. */
function refOf(src: string): { cid: string } | { path: string } | null {
  const s = src.trim();
  if (/^cid:/i.test(s)) return s.length > 4 ? { cid: s.slice(4) } : null;
  return isPath(s) ? { path: s } : null;
}

/** Rewrites each image source the library has (`to` gets the source and the image; null keeps it). */
function rewrite(html: string, to: (src: string, ref: { cid: string } | { path: string }, img: LibImage) => string | null, index: ImageIndex) {
  const swap = (src: string) => {
    const ref = refOf(src);
    if (!ref) return null;
    const img = index.find('cid' in ref ? ref.cid : ref.path);
    return img ? to(src, ref, img) : null;
  };
  return html
    .replace(ATTR_RE, (m, a, q, src) => {
      const next = swap(src);
      return next === null ? m : `${a}${q}${next}${q}`;
    })
    .replace(URL_RE, (m, q, src) => {
      const next = swap(src);
      return next === null ? m : `url(${q}${next}${q})`;
    });
}

/** `cid:` names the HTML uses that the library doesn't have. */
export function missingCids(html: string, index: ImageIndex): string[] {
  const out = new Map<string, string>();
  const note = (src: string) => {
    const ref = refOf(src);
    if (ref && 'cid' in ref && !/[$#{}]/.test(ref.cid) && !index.find(ref.cid)) out.set(ref.cid.toLowerCase(), ref.cid);
  };
  html.replace(ATTR_RE, (m, _a, _q, src) => (note(src), m));
  html.replace(URL_RE, (m, _q, src) => (note(src), m));
  return Array.from(out.values()).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

/** The preview: library images drawn from their object URLs. */
export function previewImages(html: string, index: ImageIndex, urlOf: (img: LibImage) => string): string {
  return index.images.length ? rewrite(html, (_src, _ref, img) => urlOf(img), index) : html;
}

/** Marks for `markImages`: a scheme nothing else rewrites, put back as `cid:` by `unmarkImages`. */
const MARK = 'mahlib:';

/**
 * A message: each library image the HTML uses becomes `mahlib:<cid>` (the
 * template's cid, or the file name for a path), so other rewriting
 * (`resolveAssets`) leaves it; `used` holds what each cid is.
 */
export function markImages(html: string, index: ImageIndex): { html: string; used: Map<string, LibImage> } {
  const used = new Map<string, LibImage>();
  const taken = new Map<string, string>();
  if (!index.images.length) return { html, used };
  const out = rewrite(
    html,
    (_src, ref, img) => {
      let cid = 'cid' in ref ? ref.cid.trim() : img.name;
      const k = cid.toLowerCase();
      // One part per cid (any case), the first spelling.
      if (taken.has(k)) cid = taken.get(k)!;
      else taken.set(k, cid);
      used.set(cid, img);
      return `${MARK}${cid}`;
    },
    index,
  );
  return { html: out, used };
}
export const unmarkImages = (html: string) => html.split(MARK).join('cid:');

const b64Cache = new WeakMap<Blob, Promise<string>>();
async function base64Of(blob: Blob): Promise<string> {
  let p = b64Cache.get(blob);
  if (!p) {
    p = blob.arrayBuffer().then((buf) => {
      const bytes = new Uint8Array(buf);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
      return btoa(bin);
    });
    b64Cache.set(blob, p);
  }
  return p;
}

/** The inline parts for `used` (Content-ID = the cid). */
export async function inlineParts(used: Map<string, LibImage>): Promise<InlinePart[]> {
  return Promise.all(Array.from(used, async ([cid, img]) => ({ cid, filename: img.name, contentType: mimeOf(img.name, img.type), data: await base64Of(img.blob) })));
}

/* ---------- kept in this browser ---------- */

interface Stored {
  key: string;
  name: string;
  type: string;
  blob: Blob;
  addedAt: number;
}

const DB_NAME = 'mahmail-image-library';
const STORE = 'images';
let memory: Stored[] = [];
let dbPromise: Promise<IDBDatabase | null> | undefined;
const openDb = () =>
  (dbPromise =
    dbPromise ||
    new Promise<IDBDatabase | null>((resolve) => {
      try {
        if (typeof indexedDB === 'undefined') return resolve(null);
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => req.result.objectStoreNames.contains(STORE) || req.result.createObjectStore(STORE, { keyPath: 'key' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    }));
async function withStore<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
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

const toImage = (s: Stored): LibImage => ({ name: s.name, type: s.type, blob: s.blob, source: 'added' });

/** The images you added, in the order added. */
export async function loadAddedImages(): Promise<LibImage[]> {
  const db = await openDb();
  const all = db ? ((await withStore<Stored[]>('readonly', (s) => s.getAll())) || []) : memory;
  return all.slice().sort((a, b) => a.addedAt - b.addedAt).map(toImage);
}

/** Adds image files (the same name again replaces it). */
export async function addImages(files: File[]): Promise<number> {
  const now = Date.now();
  const recs: Stored[] = files.filter(isImageFile).map((f, i) => ({ key: f.name.toLowerCase(), name: f.name, type: mimeOf(f.name, f.type), blob: f, addedAt: now + i }));
  for (const r of recs) {
    memory = [...memory.filter((m) => m.key !== r.key), r];
    await withStore('readwrite', (s) => s.put(r));
  }
  return recs.length;
}

export async function removeImage(name: string): Promise<void> {
  const key = name.toLowerCase();
  memory = memory.filter((m) => m.key !== key);
  await withStore('readwrite', (s) => s.delete(key));
}

export async function clearAddedImages(): Promise<void> {
  memory = [];
  await withStore('readwrite', (s) => s.clear());
}

/** Test seam. */
export function resetImageMemory() {
  memory = [];
}
