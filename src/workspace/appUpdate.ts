/**
 * Updating the portable copy from the app (the wordmark menu → Check for
 * updates). Only where the local server can do it: the package's
 * `node serve.js` on this PC answers GET /api/update/local; the hosted app
 * and the dev server don't, and then the menu has no such item.
 *
 * The server downloads the newest build (update.js, the same as
 * `node update.js`), keeps .env, and restarts itself when its own code
 * changed; the page reloads once the new server answers.
 */
import { openToast, toast } from './ui/kit';

interface Build {
  version?: string;
  commit?: string;
  builtAt?: string;
}
interface LocalInfo {
  can: boolean;
  supervised: boolean;
  here: Build;
  updating: boolean;
}

const HEADERS = { 'X-Mahmail': 'update', Accept: 'application/json' };
const label = (b?: Build) => `${b?.version || '?'}${b?.commit ? ` · ${b.commit}` : ''}`;

const isLocalHost = () =>
  typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

let known: LocalInfo | null = null;
let probe: Promise<LocalInfo | null> | null = null;

async function getLocal(): Promise<LocalInfo | null> {
  try {
    const res = await fetch('/api/update/local', { headers: HEADERS, cache: 'no-store' });
    if (!res.ok) return null;
    const d = (await res.json()) as LocalInfo;
    return d?.can ? d : null;
  } catch {
    return null;
  }
}

/** Asks the local server once (only on localhost) whether it can update this copy. */
export function probeAppUpdate(): Promise<LocalInfo | null> {
  if (!probe)
    probe = isLocalHost() && typeof fetch === 'function' ? getLocal().then((v) => (known = v)) : Promise.resolve(null);
  return probe;
}

/** The menu shows "Check for updates" (known after the first probe). */
export const canUpdateApp = () => !!known?.can;

async function post(what: 'check' | 'install') {
  const res = await fetch(`/api/update/${what}`, { method: 'POST', headers: HEADERS, cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(String(data?.error || `the server answered ${res.status}`));
  return data;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits for the restarted server (with the new build), then reloads the page. */
async function reloadWhenBack(commit: string | undefined) {
  const until = Date.now() + 120e3;
  await pause(1500);
  while (Date.now() < until) {
    const info = await getLocal();
    if (info && (!commit || info.here.commit === commit)) return location.reload();
    await pause(1000);
  }
  toast('The app didn’t come back on its own. Start node serve.js again, then reload this page.', {
    kind: 'error',
    ms: 20000,
  });
}

async function installUpdate() {
  const busy = openToast('Updating mahMail… (downloading the new version)', { ms: 180e3, kind: 'busy' });
  let r: { updated: boolean; latest: Build; restart: 'auto' | 'manual' | 'none'; worker: boolean };
  try {
    r = await post('install');
  } catch (err) {
    busy();
    toast(`The update failed: ${(err as Error).message}`, { kind: 'error', ms: 12000 });
    return;
  }
  busy();
  if (!r.updated) return void toast(`mahMail is up to date (${label(r.latest)})`, { kind: 'done' });
  if (r.restart === 'auto') {
    toast(`Updated to ${label(r.latest)}. Restarting the app…`, { ms: 120e3, kind: 'busy' });
    return reloadWhenBack(r.latest.commit);
  }
  if (r.restart === 'manual') {
    toast(`Updated to ${label(r.latest)}. Restart node serve.js (Ctrl+C, then start it again) to finish.`, {
      ms: 30000,
      action: 'Reload',
      onAction: () => location.reload(),
    });
    return;
  }
  toast(`Updated to ${label(r.latest)}. Reloading…`, { ms: 5000, kind: 'busy' });
  setTimeout(() => location.reload(), 900);
}

/** Menu → Check for updates. */
export async function checkForAppUpdate() {
  const busy = openToast('Checking for updates…', { ms: 60e3, kind: 'busy' });
  try {
    const c = await post('check');
    busy();
    if (!c.available) toast(`mahMail is up to date (${label(c.here)})`, { kind: 'done' });
    else
      toast(`A new mahMail is ready: ${label(c.latest)} (you have ${label(c.here)})`, {
        action: 'Update now',
        onAction: () => void installUpdate(),
        ms: 30000,
      });
  } catch (err) {
    busy();
    toast(`Couldn’t check for updates: ${(err as Error).message}`, { kind: 'error', ms: 10000 });
  }
}
