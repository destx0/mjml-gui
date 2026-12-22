/**
 * Opens an email's links and images for real and says which are dead
 * (tools/url-check-api.js on the server: a browser can't read other sites).
 * Runs only when asked: it needs internet. Links with template code have no
 * address yet, and unsubscribe links could unsubscribe someone: both are
 * left out and counted.
 */
import { hasTemplate, hostOf, isLocalHost } from './hrefs';

export interface EmailUrl {
  url: string;
  kind: 'link' | 'image';
}
export interface UrlResult {
  url: string;
  /** HTTP status; 0 = never answered. */
  status: number;
  /** Why it never answered. */
  error?: string;
  /** No internet, rather than a dead link. */
  offline?: boolean;
  /** Where redirects ended. */
  final?: string;
  bytes?: number;
  type?: string;
}
export interface UrlFinding extends EmailUrl {
  level: 'error' | 'warn' | 'info';
  text: string;
  detail: string;
}

const decode = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/gi, '"')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .trim();

/** Opening these does something, rather than show something. */
const ACTS = /unsub|opt-?out|\/(confirm|verify|activate|delete)\b/i;

/** The compiled email's web addresses, each once, and how many were left out (and why). */
export function emailUrls(html: string): { urls: EmailUrl[]; templated: number; acts: number } {
  const seen = new Map<string, EmailUrl>();
  const templated = new Set<string>();
  const acts = new Set<string>();
  const add = (raw: string, kind: EmailUrl['kind']) => {
    const url = decode(raw);
    const at = url.startsWith('//') ? `https:${url}` : url;
    if (hasTemplate(at) && (kind === 'link' || !/^(data|cid):/i.test(at))) {
      // `mailto:$x` and `#$x` have no page either way.
      /^(mailto|tel|sms|#)/i.test(at) || templated.add(at);
      return;
    }
    if (!/^https?:\/\/[^/?#]/i.test(at) || isLocalHost(hostOf(at))) return;
    if (kind === 'link' && ACTS.test(at)) return void acts.add(at);
    seen.has(`${kind} ${at}`) || seen.set(`${kind} ${at}`, { url: at, kind });
  };
  html.replace(/<(a|area|v:[a-z]+)\b[^>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (m, _t, a, b) => (add(a ?? b, 'link'), m));
  html.replace(/<(?:img|v:fill|v:image|input)\b[^>]*?\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (m, a, b) => (add(a ?? b, 'image'), m));
  html.replace(/\sbackground\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (m, a, b) => (add(a ?? b, 'image'), m));
  html.replace(/background(?:-image)?\s*:[^;"'}]*url\(\s*(?:&quot;|["'])?([^"')&]+(?:&amp;[^"')&]+)*)/gi, (m, a) => (add(a, 'image'), m));
  return { urls: Array.from(seen.values()), templated: templated.size, acts: acts.size };
}

export const URL_CHECK_API = '/api/check-urls';
const BATCH = 40;

/** Ask the server to open them. Throws (with a readable message) when it can't. */
export async function checkEmailUrls(urls: EmailUrl[], onProgress?: (done: number) => void): Promise<UrlResult[]> {
  const out: UrlResult[] = [];
  for (let i = 0; i < urls.length; i += BATCH) {
    let res: Response;
    try {
      res = await fetch(URL_CHECK_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ urls: urls.slice(i, i + BATCH) }) });
    } catch {
      throw new Error('The mahMail server isn’t reachable.');
    }
    const body = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(body?.results)) throw new Error(body?.error || 'This server can’t check links (update it, or run the app with node serve.js).');
    out.push(...body.results);
    onProgress?.(out.length);
  }
  return out;
}

const short = (url: string) => {
  const s = url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
  return s.length > 60 ? `${s.slice(0, 40)}…${s.slice(-18)}` : s;
};
/** Sites that turn robots away answer these to a working link too. */
const GUARDED = new Set([401, 403, 405, 406, 429, 451, 503, 999]);
const BIG_IMAGE = 1024 * 1024;

/** What to say about each address that isn't simply fine, worst first. */
export function urlFindings(urls: EmailUrl[], results: UrlResult[]): UrlFinding[] {
  const out: UrlFinding[] = [];
  urls.forEach((u, i) => {
    const r = results[i];
    if (!r || r.offline) return;
    const what = u.kind === 'image' ? 'Image' : 'Link';
    const add = (level: UrlFinding['level'], text: string, detail = '') =>
      out.push({ ...u, level, text: `${text}: ${short(u.url)}`, detail: [u.url, r.final && r.final !== u.url ? `→ ${r.final}` : '', detail].filter(Boolean).join('\n') });
    if (r.error) return add('error', r.error);
    if (r.status === 404 || r.status === 410) return add('error', `Dead ${what.toLowerCase()} (${r.status})`);
    if (GUARDED.has(r.status)) return add('info', `${what} answers ${r.status} to a robot`, 'It may still work for people: open it once to be sure.');
    if (r.status >= 400) return add('error', `${what} fails (${r.status})`);
    if (u.kind === 'image') {
      if (r.type && !/^image\//.test(r.type) && r.type !== 'application/octet-stream') return add('error', 'Not an image', `The address answers with ${r.type}.`);
      if (/svg/.test(r.type || '')) return add('warn', 'SVG image', 'Gmail and Outlook don’t show SVG.');
      if ((r.bytes || 0) > BIG_IMAGE) return add('warn', `Image of ${((r.bytes || 0) / 1024 / 1024).toFixed(1)} MB`, 'Slow on phones: make it smaller.');
      return;
    }
    // A page that moved to the site's front page is usually gone.
    if (r.final) {
      try {
        const from = new URL(u.url);
        const to = new URL(r.final);
        if (from.pathname.length > 1 && to.pathname === '/' && !to.search) add('warn', 'Link ends on the front page', 'The page itself is probably gone.');
      } catch {
        // not an address: nothing to compare
      }
    }
  });
  const order = { error: 0, warn: 1, info: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}
