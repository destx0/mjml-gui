/**
 * The painted artworks are not part of the app: each is downloaded once from
 * the server (/api/artwork, tools/artwork-api.js) and kept in this browser's
 * Cache Storage, so it is there offline too. Where that isn't allowed (plain
 * http from another PC) it stays until the page closes.
 */
import { toast } from '../../workspace/ui/kit';
import { type FootArtChoice, paintedArt } from './arts';
import { PAINTED_ARTS, type PaintedArtId } from './painted';

/** Not `mahmail-app-…`: the service worker clears those with each new build. */
const CACHE = 'mahmail-artwork';
const address = (file: string) => `/api/artwork/${file}`;

const urls = new Map<PaintedArtId, string>();
const loading = new Map<PaintedArtId, Promise<boolean>>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((fn) => fn());

/** Calls `fn` when a picture arrives, starts to, or is removed. */
export function onArts(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export const artUrl = (id: FootArtChoice) => urls.get(id as PaintedArtId);
export const artReady = (id: PaintedArtId) => urls.has(id);
export const artsLoading = () => [...loading.keys()];

const store = async () => (typeof caches === 'undefined' ? null : caches.open(CACHE).catch(() => null));

/** A proxy's sign-in page also answers 200: only a WebP counts. */
async function isPicture(blob: Blob) {
  const head = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const text = String.fromCharCode(...head);
  return text.startsWith('RIFF') && text.endsWith('WEBP');
}

function keep(id: PaintedArtId, blob: Blob) {
  if (!urls.has(id)) urls.set(id, URL.createObjectURL(blob));
}

async function fromStore(id: PaintedArtId, file: string): Promise<boolean> {
  const hit = await (await store())?.match(address(file));
  if (!hit) return false;
  keep(id, await hit.blob());
  return true;
}

async function fromServer(id: PaintedArtId, file: string): Promise<void> {
  const res = await fetch(address(file));
  if (!res.ok) throw new Error(String(res.status));
  const blob = await res.blob();
  if (!(await isPicture(blob))) throw new Error('not a picture');
  const cache = await store();
  if (cache) {
    // An older version of the same picture makes room.
    for (const old of await cache.keys()) if (new URL(old.url).pathname.startsWith(address(`${id}.`))) await cache.delete(old);
    // Full or refused: it still shows until the page closes.
    await cache.put(address(file), new Response(blob, { headers: { 'Content-Type': 'image/webp' } })).catch(() => undefined);
  }
  keep(id, blob);
}

/** Gets a picture ready: from this browser, or else from the server. False (and a message, unless `quiet`) when it can't. */
export function loadArt(choice: FootArtChoice, quiet = false): Promise<boolean> {
  const art = paintedArt(choice);
  if (!art || urls.has(art.id)) return Promise.resolve(true);
  const running = loading.get(art.id);
  if (running) return running;
  const job = (async () => {
    try {
      if (!(await fromStore(art.id, art.file).catch(() => false))) await fromServer(art.id, art.file);
      return true;
    } catch {
      if (!quiet) toast(`“${art.label}” didn’t download. Check the internet connection, then choose it again.`, { kind: 'error' });
      return false;
    } finally {
      loading.delete(art.id);
      changed();
    }
  })();
  loading.set(art.id, job);
  changed();
  return job;
}

/** All of them, two at a time. One message when some didn't come. */
export async function loadAllArts(): Promise<void> {
  const list = PAINTED_ARTS.filter((a) => !urls.has(a.id));
  const total = list.length;
  let failed = 0;
  const next = async () => {
    for (let a = list.shift(); a; a = list.shift()) if (!(await loadArt(a.id, true))) failed++;
  };
  await Promise.all([next(), next()]);
  if (failed) toast(`${failed} of ${total} pictures didn’t download. Check the internet connection, then try again.`, { kind: 'error' });
}

/** Finds the ones downloaded on an earlier visit. */
export async function readArts(): Promise<void> {
  const before = urls.size;
  await Promise.all(PAINTED_ARTS.filter((a) => !urls.has(a.id)).map((a) => fromStore(a.id, a.file).catch(() => false)));
  if (urls.size !== before) changed();
}

/** Deletes the pictures from this browser; the one in use stays. */
export async function removeArts(inUse: FootArtChoice): Promise<void> {
  const cache = await store();
  for (const art of PAINTED_ARTS) {
    if (art.id === inUse) continue;
    await cache?.delete(address(art.file));
    const url = urls.get(art.id);
    if (url) URL.revokeObjectURL(url);
    urls.delete(art.id);
  }
  changed();
}
