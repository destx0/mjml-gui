/**
 * Studio's image library (2026-12-18): images that `cid:` references (and
 * plain file paths) in the emails stand for. `cid:logo` takes logo.png,
 * logo.jpg… from the library, in any case; `src="images/logo.png"` takes
 * logo.png. When an email's `cid:` ID doesn't match the image filename, a
 * CID map (`images/cid-map.json` in an opened folder, or browser storage
 * otherwise) maps image IDs to filenames/paths. Two sources: images you add
 * (saved to `images/` in an opened folder, or IndexedDB without a folder) and
 * images already in the folder open in Studio (read again on Sync). Added
 * ones win when names clash.
 *
 * The preview draws them from object URLs; a message (send, .eml, the
 * Windows worker) carries them as inline parts under the template's own
 * cid (`cid:logo` stays `cid:logo`), as the Java side sends them.
 */
import { diskRef } from '../core/daemon';
import { type InlinePart, partOf } from '../exportImages';

export interface LibImage {
  /** File name ("logo.png"). */
  name: string;
  type: string;
  /** Its bytes, when this page has them. */
  blob?: Blob;
  /** Else where the app's server has them: fetched when needed, never kept here. */
  onDisk?: { url: string; size: number; rev: string; load: () => Promise<Blob> };
  source: 'added' | 'folder';
  /** Where it is in the opened folder ("images/logo.png"). */
  path?: string;
}

/** Maps a template's `cid:` ID (without `cid:`) to an image filename or relative path. */
export type CidMap = Record<string, string>;

const BAD_KEY = /^(__proto__|constructor|prototype)$/;

export const CID_MAP_NAME = 'cid-map.json';
export const IMAGES_FOLDER = 'images';
export const CID_MAP_PATH = `${IMAGES_FOLDER}/${CID_MAP_NAME}`;

/** Strip optional `cid:` prefix and surrounding whitespace from a map key. */
export const normalizeCidKey = (raw: string) => raw.trim().replace(/^cid:/i, '').trim();

/** Parse JSON text into a `CidMap` without throwing. */
export function parseCidMap(text: string): { map: CidMap; error: string } {
  const trimmed = text.trim();
  if (!trimmed) return { map: {}, error: '' };
  try {
    const raw = JSON.parse(trimmed);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { map: {}, error: 'Expected a JSON object mapping image IDs to filenames, e.g. { "headerLogo": "logo.png" }' };
    }
    const map: CidMap = {};
    for (const [k, v] of Object.entries(raw)) {
      const key = normalizeCidKey(k);
      if (!key || BAD_KEY.test(key) || typeof v !== 'string') continue;
      map[key] = v.trim();
    }
    return { map, error: '' };
  } catch (err) {
    return { map: {}, error: err instanceof Error ? err.message : 'Invalid JSON' };
  }
}

export function serializeCidMap(map: CidMap): string {
  const entries = Object.entries(map)
    .map(([k, v]) => [normalizeCidKey(k), typeof v === 'string' ? v.trim() : ''] as const)
    .filter(([k]) => !!k && !BAD_KEY.test(k))
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  return `${JSON.stringify(Object.fromEntries(entries), null, 2)}\n`;
}

const CID_MAP_KEY = 'mahmail.imageLibrary.cidMap';

export function loadCidMap(): CidMap {
  try {
    const raw = globalThis.localStorage?.getItem(CID_MAP_KEY);
    return raw ? parseCidMap(raw).map : {};
  } catch {
    return {};
  }
}

export function saveCidMap(map: CidMap): void {
  try {
    const keys = Object.keys(map);
    if (!keys.length) globalThis.localStorage?.removeItem(CID_MAP_KEY);
    else globalThis.localStorage?.setItem(CID_MAP_KEY, serializeCidMap(map));
  } catch {
    // private mode
  }
}

/** Tells an image from the same one changed. */
export const imageStamp = (img: LibImage) => (img.onDisk ? img.onDisk.rev : `${img.blob?.size ?? 0}:${(img.blob as File | undefined)?.lastModified || 0}`);

export const IMAGE_ENDINGS = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp'];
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

const normRelPath = (p: string) => p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '').toLowerCase();

/** The library as one index: `find("logo")`, `find("Logo.PNG")`, `find("img/logo.png")`, plus explicit `cid:` → filename mappings. */
export function indexImages(added: LibImage[], folder: LibImage[], cidMap: CidMap = {}): ImageIndex {
  const byName = new Map<string, LibImage>();
  const byPath = new Map<string, LibImage>();
  [...added, ...folder].forEach((img) => {
    const k = img.name.toLowerCase();
    if (!byName.has(k)) byName.set(k, img);
    if (img.path) {
      const p = normRelPath(img.path);
      if (!byPath.has(p)) byPath.set(p, img);
      const underImages = p.startsWith(`${IMAGES_FOLDER}/`) ? p.slice(IMAGES_FOLDER.length + 1) : '';
      if (underImages && !byPath.has(underImages)) byPath.set(underImages, img);
    }
  });
  const byStem = new Map<string, LibImage>();
  Array.from(byName.values())
    .sort((a, b) => (a.source === b.source ? 0 : a.source === 'added' ? -1 : 1) || rank(a.name) - rank(b.name))
    .forEach((img) => {
      const k = stem(img.name).toLowerCase();
      if (!byStem.has(k)) byStem.set(k, img);
    });

  const mapped = new Map<string, string>();
  for (const [k, v] of Object.entries(cidMap)) {
    const key = normalizeCidKey(k).toLowerCase();
    const target = typeof v === 'string' ? v.trim() : '';
    if (key && target) mapped.set(key, target);
  }

  const lookupFile = (target: string): LibImage | null => {
    let clean = target.replace(/[?#].*$/, '').trim();
    try {
      clean = decodeURIComponent(clean);
    } catch {
      // as written
    }
    const rel = normRelPath(clean);
    if (!rel) return null;
    const hit = byPath.get(rel);
    if (hit) return hit;
    const base = rel.slice(rel.lastIndexOf('/') + 1);
    if (!base) return null;
    return byName.get(base) || byStem.get(base) || byStem.get(stem(base)) || null;
  };

  return {
    images: Array.from(byName.values()),
    find(ref: string) {
      let raw = ref.replace(/^cid:/i, '').replace(/[?#].*$/, '').trim();
      try {
        raw = decodeURIComponent(raw);
      } catch {
        // as written
      }
      const noDomain = raw.replace(/@.*$/, '').trim();
      const base = noDomain.slice(noDomain.lastIndexOf('/') + 1);
      // Explicit CID map wins first (exact ID, or before @domain, or basename).
      const target = mapped.get(raw.toLowerCase()) || mapped.get(noDomain.toLowerCase()) || mapped.get(base.toLowerCase());
      if (target) {
        const hit = lookupFile(target);
        if (hit) return hit;
      }
      if (raw.includes('/')) {
        const byP = byPath.get(normRelPath(raw));
        if (byP) return byP;
      }
      const k = base.toLowerCase();
      if (!k) return null;
      return byName.get(k) || byStem.get(k) || byStem.get(stem(k)) || null;
    },
  };
}

/** Image IDs (`cid:` keys) explicitly mapped to `img`. */
export function cidsForImage(img: LibImage, cidMap: CidMap, index: ImageIndex): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(cidMap)) {
    const key = normalizeCidKey(k);
    if (!key || !v?.trim()) continue;
    const hit = index.find(`cid:${key}`);
    if (hit && hit.name.toLowerCase() === img.name.toLowerCase() && (hit.path || '') === (img.path || '')) {
      out.push(key);
    }
  }
  return out;
}

/** Mapped `cid:` entries whose target filename isn't found in the library. */
export function brokenCidMappings(cidMap: CidMap, index: ImageIndex): Array<{ cid: string; target: string }> {
  const out: Array<{ cid: string; target: string }> = [];
  const plain = indexImages(
    index.images.filter((i) => i.source === 'added'),
    index.images.filter((i) => i.source === 'folder'),
  );
  for (const [k, v] of Object.entries(cidMap)) {
    const cid = normalizeCidKey(k);
    const target = typeof v === 'string' ? v.trim() : '';
    if (!cid || !target) continue;
    if (!plain.find(target)) out.push({ cid, target });
  }
  return out;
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
const encode = async (blob: Blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
  return btoa(bin);
};
async function base64Of({ blob, onDisk }: LibImage): Promise<string> {
  if (!blob) return onDisk ? encode(await onDisk.load()) : '';
  let p = b64Cache.get(blob);
  if (!p) {
    p = encode(blob);
    b64Cache.set(blob, p);
  }
  return p;
}

/** The inline parts for `used` (Content-ID = the cid). */
export async function inlineParts(used: Map<string, LibImage>, byPath = false): Promise<InlinePart[]> {
  const read = async (cid: string, img: LibImage): Promise<InlinePart> => ({ cid, filename: img.name, contentType: mimeOf(img.name, img.type), data: await base64Of(img) });
  return Promise.all(
    Array.from(used, ([cid, img]) => {
      const file = byPath && !img.blob && img.onDisk ? diskRef(img.onDisk.url) : null;
      return file ? partOf(cid, file) : read(cid, img);
    }),
  );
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
