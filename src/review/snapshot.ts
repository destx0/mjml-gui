/** The email as pages that stand on their own: its files inside, and as each inbox draws it. */
import { CLIENT_VARIANTS, type ClientVariant } from '../clientPreview/clients';
import { drawEmail } from '../clientPreview/draw';
import { FONT_PATH, loadModels } from '../clientPreview/models';
import { mapCssUrls } from '../core/cssUrl';
import { createStore } from './build';
import type { Deck, DeckView } from './types';

export interface Case {
  name: string;
  /** Ready to show: images by an address the app can read. */
  html: string;
}

const MAX_FILE = 8 * 1024 * 1024;

export async function dataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(s)}`;
}

/** Puts files into pages; what couldn't be read is in `missing`. */
export function createEmbedder(read: (url: string) => Promise<Blob> = fetchBlob) {
  const got = new Map<string, Promise<string | null>>();
  const missing = new Set<string>();
  const load = (url: string) => {
    let p = got.get(url);
    if (!p) {
      p = read(url)
        .then((b) => (b.size > MAX_FILE ? null : dataUrl(b)))
        .catch(() => null)
        .then((r) => (r || missing.add(url), r));
      got.set(url, p);
    }
    return p;
  };
  const wanted = (url: string) => /^(?:https?:|blob:|\/)/i.test(url.trim());
  const plain = (s: string) => s.trim().replace(/&amp;/g, '&');

  async function embed(html: string): Promise<string> {
    const refs = new Set<string>();
    const ATTR = /(<(?:img|source|input|td|th|table|tr|body|video)\b[^>]*?\s(?:src|background|poster)\s*=\s*)("([^"]*)"|'([^']*)')/gi;
    // A smaller picture for other screens: the one in `src` will do.
    html = html.replace(/(<img\b[^>]*?)\ssrcset\s*=\s*(?:"[^"]*"|'[^']*')/gi, '$1').replace(/<source\b[^>]*\ssrcset\s*=[^>]*>/gi, '');
    // Stylesheets from the web wouldn't load; the fonts they bring have fallbacks.
    html = html.replace(/<link\b[^>]*>/gi, '').replace(/@import\s+(?:url\([^)]*\)|"[^"]*"|'[^']*')[^;]*;/gi, '');
    html.replace(ATTR, (m, _a, _q, d, s) => (wanted(d ?? s ?? '') && refs.add(plain(d ?? s)), m));
    mapCssUrls(html, (ref) => (wanted(ref) && refs.add(plain(ref)), undefined));
    const files = new Map<string, string | null>(await Promise.all(Array.from(refs, async (r): Promise<[string, string | null]> => [r, await load(r)])));
    html = html.replace(ATTR, (m, a: string, _q, d, s) => {
      const url = files.get(plain(d ?? s ?? ''));
      return url ? `${a}"${url}"` : m;
    });
    return mapCssUrls(html, (ref) => files.get(plain(ref)) || undefined);
  }
  return { embed, missing };
}

async function fetchBlob(url: string): Promise<Blob> {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000), credentials: 'omit' });
  if (!r.ok) throw new Error(String(r.status));
  return r.blob();
}

/** No scripts, no way out: a page other people open. */
export const tame = (html: string) =>
  html
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?(?:refresh|content-security-policy)[^>]*>/gi, '')
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/<(iframe|object)\b[^>]*>(?:[\s\S]*?<\/\1\s*>)?|<embed\b[^>]*>/gi, '');

/** The drawn page as text, without the preview's own fonts: the reader's computer has Arial. */
export function pageOf(doc: Document): string {
  const html = `<!doctype html>${doc.documentElement.outerHTML}`;
  return html.replace(/@font-face\s*\{[^}]*\}/gi, (rule) => (rule.includes(FONT_PATH) ? '' : rule));
}

export const DESIGN: DeckView = { id: 'design', name: 'As designed', group: '', device: 'any', width: 0, dark: true };

/** The four most people read in. */
export const USUAL_CLIENTS: readonly string[] = ['outlook', 'gmail', 'gmail-app', 'apple-mail.iphone'];

export interface ShootOptions {
  title: string;
  subject: string;
  note: string;
  cases: Case[];
  clients: string[];
  onStep?: (done: number, all: number) => void;
  isStopped?: () => boolean;
}

export interface Shot {
  deck: Deck;
  /** Pictures that stay on the web, by address. */
  missing: string[];
  /** Inboxes that couldn't be drawn. */
  failed: string[];
}

export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 16);

export async function shoot(o: ShootOptions): Promise<Shot | null> {
  const variants = CLIENT_VARIANTS.filter((v) => o.clients.includes(v.id));
  const { embed, missing } = createEmbedder();
  const store = createStore();
  const shots: Deck['shots'] = {};
  const failed = new Set<string>();
  const jobs: { at: number; html: string; v: ClientVariant; dark: boolean }[] = [];
  let done = 0;
  for (const [i, c] of o.cases.entries()) {
    const html = tame(await embed(c.html));
    if (o.isStopped?.()) return null;
    shots[`${i}|design|l`] = shots[`${i}|design|d`] = store.add(html);
    for (const v of variants) for (const dark of v.dark ? [false, true] : [false]) jobs.push({ at: i, html, v, dark });
  }
  o.onStep?.(0, jobs.length);
  if (jobs.length) {
    const models = await loadModels();
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-20000px;top:0;width:900px;pointer-events:none';
    host.setAttribute('aria-hidden', 'true');
    document.body.append(host);
    try {
      const next = async (): Promise<void> => {
        const job = jobs.shift();
        if (!job || o.isStopped?.()) return;
        const slot = document.createElement('div');
        host.append(slot);
        const { frame, findings } = await drawEmail(models, slot, job.html, job.v, job.dark, o.isStopped);
        const doc = frame?.contentDocument;
        if (doc && findings.ready !== 'error') shots[`${job.at}|${job.v.id}|${job.dark ? 'd' : 'l'}`] = store.add(tame(pageOf(doc)));
        else failed.add(job.v.name);
        slot.remove();
        o.onStep?.(++done, done + jobs.length);
        return next();
      };
      await Promise.all([next(), next(), next()]);
    } finally {
      host.remove();
    }
  }
  if (o.isStopped?.()) return null;
  const drawn = variants.filter((v) => Object.keys(shots).some((k) => k.split('|')[1] === v.id));
  return {
    deck: {
      v: 1,
      id: newId(),
      title: o.title,
      subject: o.subject,
      note: o.note,
      at: Date.now(),
      cases: o.cases.map((c) => c.name),
      views: [DESIGN, ...drawn.map((v): DeckView => ({ id: v.id, name: v.name, group: v.group, device: v.device, width: v.width, dark: Object.keys(shots).some((k) => k.endsWith(`|${v.id}|d`)) }))],
      shots,
      pages: store.pages,
      files: store.files,
    },
    missing: Array.from(missing).filter((u) => /^https?:/i.test(u) && !u.startsWith(location.origin)),
    failed: Array.from(failed),
  };
}
