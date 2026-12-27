/**
 * Running the Classic Outlook worker from the app (Settings → Emulators).
 *
 * Opened from mahMail on this PC (`node serve.js`), its server starts, stops
 * and restarts the worker and says why it doesn't run
 * (tools/outlook-worker-host.js). From mahmail.pugg.in there is no such
 * server: the commands below start the same worker by hand, and the page can
 * still stop it.
 */
import { WORKER_DOWNLOAD, resetOutlookStatus, setFoundWorker, setWorkerFinder, setWorkerUrl, workerUrl } from './realOutlook';

export interface WorkerOptions {
  /** Start it with mahMail. */
  auto: boolean;
  port: number;
  /** Word copies at once; 0: from the PC's cores and memory. */
  wordWorkers: number;
  idleMinutes: number;
  /** Outlook's own engine too, not only Word. */
  outlook: boolean;
  cacheMB: number;
  maxHeightPx: number;
}

export const WORKER_DEFAULTS: WorkerOptions = { auto: true, port: 24818, wordWorkers: 0, idleMinutes: 10, outlook: true, cacheMB: 300, maxHeightPx: 12000 };

export interface WorkerHost {
  /** `external`: running, but started by hand (or in its own window). */
  state: 'off' | 'starting' | 'running' | 'external' | 'failed';
  port: number;
  url: string;
  reason: { id: string; line: string } | null;
  log: string[];
  options: WorkerOptions;
  /** The worker's script and the double-click launcher, on this PC. */
  file: string;
  launcher: string;
}

const API = '/api/outlook-worker';

/** This page comes from a server on this PC. */
export const isLocalPage = (host = globalThis.location?.hostname || '') => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(host);

const KEY = 'mahmail.outlookWorker';
function kept(): WorkerOptions {
  try {
    return { ...WORKER_DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { ...WORKER_DEFAULTS };
  }
}

let none = false;
let saving = 0;
let host: WorkerHost | null = null;
let options = kept();
const listeners: (() => void)[] = [];
const tell = () => listeners.slice().forEach((fn) => fn());

/** Calls `fn` when the worker's state or options change. */
export function onWorkerHost(fn: () => void): () => void {
  listeners.push(fn);
  return () => {
    const i = listeners.indexOf(fn);
    if (i >= 0) listeners.splice(i, 1);
  };
}

/** What the server last said; null where there is none to run the worker. */
export const lastWorkerHost = () => host;
export const workerOptions = () => options;

/** This browser's own options, read again; a server on this PC has its say the next time it is asked. */
export function reloadWorkerOptions(): void {
  if (!host) options = kept();
  tell();
}

async function call(path: string, init: RequestInit = {}): Promise<WorkerHost | null> {
  if (none || !isLocalPage() || typeof fetch !== 'function') return null;
  const res = await fetch(`${API}${path}`, { ...init, headers: { 'X-Mahmail': 'worker', Accept: 'application/json', 'Content-Type': 'application/json' } });
  // Not Windows, or an older server: nothing to run it.
  if (res.status === 404) {
    none = true;
    return null;
  }
  const d = await res.json().catch(() => null);
  if (!res.ok) throw new Error(d?.error || `The server answered ${res.status}`);
  if (!d?.can) return null;
  if (d.state === 'running' || d.state === 'external') setFoundWorker(d.url);
  host = d as WorkerHost;
  if (!saving) options = { ...WORKER_DEFAULTS, ...host.options };
  tell();
  return host;
}

/** The worker as this PC's server sees it; null where there is no such server. */
export const workerHost = (): Promise<WorkerHost | null> => call('').catch(() => null);

export type WorkerAction = 'start' | 'stop' | 'restart' | 'window';

export function runWorker(action: WorkerAction): Promise<WorkerHost | null> {
  resetOutlookStatus();
  return call(`/${action}`, { method: 'POST' });
}

/**
 * Changes how the worker runs. Kept by this PC's server (used at the next
 * start); from another address, in this browser, for the commands to paste.
 */
export async function setWorkerOptions(patch: Partial<WorkerOptions>): Promise<void> {
  options = { ...options, ...patch };
  tell();
  if (host) {
    saving++;
    try {
      await call('/options', { method: 'POST', body: JSON.stringify(patch) });
    } finally {
      saving--;
    }
    return;
  }
  const own: Record<string, unknown> = {};
  (Object.keys(WORKER_DEFAULTS) as (keyof WorkerOptions)[]).forEach((k) => options[k] !== WORKER_DEFAULTS[k] && (own[k] = options[k]));
  try {
    Object.keys(own).length ? localStorage.setItem(KEY, JSON.stringify(own)) : localStorage.removeItem(KEY);
  } catch {
    // storage unavailable
  }
  if (patch.port) setWorkerUrl(`http://127.0.0.1:${patch.port}`);
}

/** Asks the worker itself to stop. False when it is too old for that, or doesn't answer. */
export async function stopWorkerDirectly(): Promise<boolean> {
  try {
    const res = await fetch(`${workerUrl()}/quit`, { method: 'POST' });
    resetOutlookStatus();
    return res.ok;
  } catch {
    return false;
  }
}

/* ---------------- by hand ---------------- */

/** The worker's arguments: what isn't its default. */
export function workerArguments(o: WorkerOptions): string {
  const d = WORKER_DEFAULTS;
  return [
    o.port !== d.port && `-Port ${o.port}`,
    o.wordWorkers && `-WordWorkers ${o.wordWorkers}`,
    o.idleMinutes !== d.idleMinutes && `-IdleMinutes ${o.idleMinutes}`,
    o.cacheMB !== d.cacheMB && `-CacheMB ${o.cacheMB}`,
    o.maxHeightPx !== d.maxHeightPx && `-MaxHeightPx ${o.maxHeightPx}`,
    !o.outlook && '-NoOutlook',
  ]
    .filter(Boolean)
    .join(' ');
}

const withArgs = (command: string, args: string) => (args ? `${command} ${args}` : command);

export interface WorkerCommands {
  /** Paste in PowerShell or the Command Prompt: nothing to download. */
  paste: string;
  /** The downloaded file, with these options. */
  file: string;
  /** Checks Word alone: draws a sample and opens the picture. */
  selfTest: string;
  /** Ends whatever holds the port (PowerShell). */
  stop: string;
  /** Another PC's worker, brought here. */
  tunnel: string;
  /** mahMail without its own worker. */
  without: string;
}

export function workerCommands(o: WorkerOptions, origin = globalThis.location?.origin || ''): WorkerCommands {
  const args = workerArguments(o);
  const from = `${/^https?:/.test(origin) ? origin : 'https://mahmail.pugg.in'}${WORKER_DOWNLOAD}`;
  const script = `& ([scriptblock]::Create((New-Object Net.WebClient).DownloadString('${from}')))`;
  return {
    paste: `powershell -NoProfile -ExecutionPolicy Bypass -STA -Command "${withArgs(script, args)}"`,
    file: withArgs('.\\mahmail-outlook-worker.bat', args),
    selfTest: '.\\mahmail-outlook-worker.bat -SelfTest',
    stop: `Get-NetTCPConnection -LocalPort ${o.port} -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }`,
    tunnel: `ssh -N -L ${o.port}:127.0.0.1:${o.port} you@that-pc`,
    without: 'node serve.js --no-worker',
  };
}

/** What to do about it: one line for each reason the server gives (reasonOf in tools/outlook-worker-host.js). */
export const WORKER_ADVICE: Record<string, string> = {
  'no-word': 'Install desktop Office (Word) for this Windows user. Word on the web isn’t enough.',
  locked: 'This PC’s policy limits PowerShell. Ask IT to allow it, or run the worker on another PC.',
  policy: 'Windows blocked PowerShell. Start it in its own window; if that is blocked too, ask IT.',
  antivirus: 'The antivirus stopped the script. Allow the file below, or run the worker on another PC.',
  port: 'Something else uses the port. Stop it, or pick another port.',
  'port-blocked': 'Windows keeps that port for itself (Hyper-V, WSL or Docker). Pick another, like 24917.',
  compiler: 'PowerShell couldn’t build its helpers, often a full or locked TEMP folder. Try its own window.',
  'no-powershell': 'Windows PowerShell 5.1 isn’t there. It is part of Windows: turn it on in Windows Features.',
  missing: 'This copy has no worker in it. Update mahMail, or download the worker.',
  window: 'The worker’s own window says why. Leave it open and read its last line.',
  stopped: 'Start it in its own window: its last line says more.',
};

// Not on the usual port: the preview asks this PC's server where it is.
setWorkerFinder(workerHost);
