/** The page's calls to tools/reviews/. */
import type { At, Review, Scene } from './types';

const ROOT = '/api/review';

/** A tab nobody looks at only asks now and then: a browser has six connections for all of them. */
export const waiting = (rev: number | null) => (rev === null ? '' : `?since=${rev}${document.hidden ? '&wait=0' : ''}`);
/** Also over as soon as somebody looks. */
export const pause = (ms: number) =>
  new Promise<void>((ok) => {
    const done = () => (clearTimeout(timer), document.removeEventListener('visibilitychange', done), ok());
    const timer = setTimeout(done, ms);
    document.addEventListener('visibilitychange', done);
  });

async function answer<T>(res: Response): Promise<T> {
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !json) throw new Error(json?.error ?? (res.status === 404 ? 'Reviews only work on the computer mahMail runs on: open this page at http://localhost:24817/review.' : `mahMail answered ${res.status}.`));
  return json;
}

export const get = async <T>(path: string, signal?: AbortSignal) => answer<T>(await fetch(`${ROOT}${path}`, { signal }));
export const post = async <T>(path: string, body: unknown = {}) => answer<T>(await fetch(`${ROOT}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));

/** The last ones looked at: going back to one shows it at once. */
const known = new Map<string, Review>();

/** Keeps giving the newest version of a review, until the returned function is called. */
export function follow(id: string, onnews: (rv: Review) => void, onerror: (text: string) => void): () => void {
  const stop = new AbortController();
  const had = known.get(id);
  if (had) onnews(had);
  void (async () => {
    let rev: number | null = had?.rev ?? null;
    while (!stop.signal.aborted) {
      try {
        const rv: Review & { same?: boolean } = await get(`/${id}${waiting(rev)}`, stop.signal);
        if (!rv.same) {
          onnews(rv);
          known.delete(id);
          known.set(id, rv);
          for (const old of [...known.keys()].slice(0, -12)) known.delete(old);
        }
        onerror('');
        rev = rv.rev;
        if (document.hidden) await pause(4000);
      } catch (err) {
        if (stop.signal.aborted) return;
        const text = (err as Error).message;
        const gone = /There is no review|only work on/.test(text);
        onerror(gone ? text : 'mahMail doesn’t answer. Trying again…');
        if (gone) return;
        await new Promise((ok) => setTimeout(ok, 2500));
      }
    }
  })();
  return () => stop.abort();
}

/** `v`: as in tools/reviews/index.js, for the browser's own copies. */
export const shotUrl = (id: string, round: number, at: At, dark: boolean, ext: 'png' | 'json', part = 0) => `${ROOT}/${id}/shot/${round}/${at.t}/${at.c}/${encodeURIComponent(at.client)}/${dark ? 'dark' : 'light'}${part ? `.${part}` : ''}.${ext}?v=2`;

export const shownUrl = (id: string, file: string) => `${ROOT}/${id}/shown/${file}`;

const scenes = new Map<string, Promise<Scene>>();
/** What is where in a picture. Kept: the same few are looked at again and again. */
export function sceneOf(url: string): Promise<Scene> {
  let job = scenes.get(url);
  if (!job) {
    job = fetch(url).then((r) => answer<Scene>(r));
    scenes.set(url, job);
    job.catch(() => scenes.delete(url));
    for (const old of [...scenes.keys()].slice(0, -200)) scenes.delete(old);
  }
  return job;
}
