/**
 * The app's own server on this computer (tools/daemon): folders on disk, and
 * news of what changes in them. Asked for once, when the app starts; without
 * it (the public copy, an older server) `daemon()` stays null and the browser
 * opens folders itself.
 */
export interface DaemonInfo {
  version: string;
  /** Another one: the server was started again. */
  boot: string;
  session: string;
  platform: string;
  /** What this page may do, and as whom. */
  role: Role;
  actor: string;
}

export type Role = 'owner' | 'editor' | 'viewer';
/** Who changed something: a page and the person at it; no page (`disk`) when another program did. */
export interface ChangedBy {
  client: string | null;
  actor: string;
}

export type DaemonNews =
  /** The stream is there; `again` after a break, in which news may have been missed. */
  | { type: 'hello'; boot: string; again?: boolean }
  /** `all`: too many to name. */
  | { type: 'files'; ws: string; paths: string[]; all?: boolean; by: ChangedBy }
  /** Another commit, branch or index, in these folders. */
  | { type: 'git'; ws: string; dirs: string[] }
  | { type: 'settings'; values: Record<string, string | null>; by: ChangedBy };

export class DaemonError extends Error {
  status: number;
  code: string;
  /** With a conflict: the file as it is now (null: gone). */
  current?: { rev: string; mtime: number } | null;
  constructor(status: number, data: { error?: string; code?: string; current?: DaemonError['current'] } | null) {
    super(data?.error || `mahMail’s server answered ${status}`);
    this.name = data?.code === 'ENOENT' ? 'NotFoundError' : 'DaemonError';
    this.status = status;
    this.code = data?.code || 'EFAILED';
    this.current = data?.current;
  }
}

/** This page: sent with everything it asks, so that it knows its own changes in the news. */
export const pageId = Math.random().toString(36).slice(2) + Date.now().toString(36);

let info: DaemonInfo | null = null;
let asked: Promise<DaemonInfo | null> | null = null;

/** The server, when it is there. */
export const daemon = () => info;

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/;

async function ask(ms: number): Promise<DaemonInfo | null> {
  // The public copy has none, whatever it answers.
  if (typeof location === 'undefined' || !LOCAL.test(location.hostname) || typeof fetch !== 'function') return null;
  try {
    const res = await fetch('/api/daemon/info', { signal: AbortSignal.timeout(ms), cache: 'no-store' });
    const data = res.ok ? await res.json() : null;
    return data?.app === 'mahmail-daemon' && data.session ? (data as DaemonInfo) : null;
  } catch {
    return null;
  }
}

/** Looks for the server. The app waits for it: what it opens first depends on it. */
export const findDaemon = (ms = 2500): Promise<DaemonInfo | null> => (asked ??= ask(ms).then((found) => (info = found)));

/** The server was started again: its new session, asked for once by all that noticed. */
let renewing: Promise<boolean> | null = null;
const renew = () =>
  (renewing ??= ask(5000)
    .then((found) => {
      if (found) info = found;
      return !!found;
    })
    .finally(() => (renewing = null)));

export async function daemonFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const send = () => fetch(path, { ...init, headers: { ...(init.headers as Record<string, string>), 'X-Mahmail-Session': info?.session ?? '', 'X-Mahmail-Client': pageId } });
  let res: Response;
  try {
    res = await send();
    if (res.status === 401 && (await renew())) res = await send();
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    throw new DaemonError(0, { error: 'mahMail’s server doesn’t answer: is it still running?', code: 'EOFFLINE' });
  }
  if (!res.ok && res.status !== 304) throw new DaemonError(res.status, await res.json().catch(() => null));
  return res;
}

export async function daemonJson<T = any>(path: string, body?: unknown, init: RequestInit = {}): Promise<T> {
  const res = await daemonFetch(path, body === undefined ? init : { ...init, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return res.json();
}

/** A file of a folder the server has open. */
export interface DiskRef {
  ws: string;
  path: string;
}
/** The file behind an address the server gives pictures at (`FolderDisk.url`), or null. */
export function diskRef(url: string): DiskRef | null {
  if (!info || !url.includes('/api/ws/')) return null;
  try {
    const u = new URL(url, location.href);
    const ws = u.origin === location.origin && /^\/api\/ws\/([a-f0-9]{16})\/file$/.exec(u.pathname)?.[1];
    const path = u.searchParams.get('path');
    return ws && path ? { ws, path } : null;
  } catch {
    return null;
  }
}

/* ---------------- news ---------------- */

const listeners = new Set<(news: DaemonNews) => void>();
let stopNews: (() => void) | null = null;
const tell = (news: DaemonNews) => listeners.forEach((fn) => fn(news));

/**
 * One stream for all tabs: a browser has six connections to a server, and a
 * stream keeps one for good. The tab that has the lock listens and passes the
 * news on; when it closes, the next one takes over.
 */
function startNews(): () => void {
  let source: EventSource | null = null;
  let stopped = false;
  let heard = false;
  let release: () => void = () => undefined;
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('mahmail-news') : null;
  const listen = () => {
    if (stopped) return;
    source = new EventSource(`/api/events?client=${pageId}`);
    source.onmessage = (ev) => {
      let news: DaemonNews = JSON.parse(ev.data);
      if (news.type === 'hello') {
        news = { ...news, ...(heard ? { again: true } : {}) };
        heard = true;
      }
      tell(news);
      channel?.postMessage(news);
    };
    source.onerror = () => {
      // A refused stream (an old session) isn't tried again by the browser.
      if (source?.readyState !== EventSource.CLOSED) return;
      setTimeout(() => void renew().then(listen), 1500);
    };
  };
  if (channel) channel.onmessage = (ev) => tell(ev.data);
  if (channel && navigator.locks) {
    void navigator.locks.request('mahmail-news', () => {
      // Taken over from a tab that closed: what happened in between isn't known.
      listen();
      return new Promise<void>((done) => (release = done));
    });
  } else listen();
  return () => {
    stopped = true;
    source?.close();
    channel?.close();
    release();
  };
}

/** News from the server, until the returned function is called. Nothing without a server. */
export function onDaemonNews(fn: (news: DaemonNews) => void): () => void {
  if (!info) return () => undefined;
  listeners.add(fn);
  if (!stopNews && typeof EventSource === 'function') stopNews = startNews();
  return () => {
    listeners.delete(fn);
    if (listeners.size) return;
    stopNews?.();
    stopNews = null;
  };
}

/** Test seam: this server from now on (null: none), and news as if it sent them. */
export function setDaemon(next: DaemonInfo | null) {
  info = next;
  asked = next ? Promise.resolve(next) : null;
}
export const sendNews = tell;
