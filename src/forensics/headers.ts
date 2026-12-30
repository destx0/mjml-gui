/**
 * What an email's headers say of its way here: who checked it (SPF, DKIM,
 * DMARC, ARC), which servers it passed and how long each took.
 *
 * Offline: SPF and signatures aren't checked again (that needs DNS), they are
 * read as the receiving server wrote them down. Only the topmost
 * Authentication-Results counts: those below it came with the email, and
 * anyone can write one. The hash of the body is ours to check.
 */
import { formatAddress } from '../emlParse';
import type { Mail } from './mime';

export type Verdict = 'pass' | 'fail' | 'soft' | 'none';

export interface AuthResult {
  method: 'spf' | 'dkim' | 'dmarc' | 'arc';
  /** As written: `pass`, `softfail`, `none`… */
  result: string;
  verdict: Verdict;
  /** The domain it is about. */
  domain?: string;
  /** The same organisation as the From address (what DMARC asks for). */
  aligned?: boolean;
  detail?: string;
}

export interface DkimSignature {
  domain: string;
  selector: string;
  algorithm: string;
  /** Headers it covers. */
  signed: string[];
  canonical: string;
  bodyHash: string;
  /** Only so many bytes of the body are signed: more can be added after. */
  length?: number;
  expires?: Date;
  aligned: boolean;
}

export interface ArcStep {
  instance: number;
  domain: string;
  /** `none`, `pass`, `fail` (cv=): the chain before it. */
  chain: string;
  /** What that server found. */
  results: string;
}

export interface Hop {
  from: string;
  ip?: string;
  by: string;
  protocol: string;
  tls?: string;
  at?: Date;
  /** Seconds since the one before it (since it was written, for the first). */
  took?: number;
  raw: string;
}

const all = (mail: Mail, name: string) => mail.headers.filter(([k]) => k.toLowerCase() === name).map(([, v]) => v);
export const domainOf = (address: string) => (address.split('@').pop() || '').replace(/[>\s].*$/, '').toLowerCase();

/** Endings two labels long that are nobody's own. */
const PAIRED = /^(?:ac|co|com|edu|gov|gob|ltd|me|ne|net|nhs|or|org|plc|police|sch)\.[a-z]{2}$/;
/** `mail.shop.example.co.uk` → `example.co.uk` (the usual endings; not the whole public suffix list). */
export function orgDomain(domain: string): string {
  const parts = domain.toLowerCase().replace(/\.$/, '').split('.');
  return parts.slice(PAIRED.test(parts.slice(-2).join('.')) ? -3 : -2).join('.');
}
export const sameOrg = (a: string, b: string) => !!a && !!b && orgDomain(a) === orgDomain(b);

/** Split at `;` outside (comments) and "quotes". */
function clauses(value: string): string[] {
  const out: string[] = [];
  let cur = '';
  let depth = 0;
  let quoted = false;
  for (const c of value) {
    if (c === '"') quoted = !quoted;
    else if (!quoted && c === '(') depth++;
    else if (!quoted && c === ')') depth = Math.max(0, depth - 1);
    if (c === ';' && !quoted && !depth) {
      out.push(cur.trim());
      cur = '';
    } else cur += c;
  }
  out.push(cur.trim());
  return out.filter(Boolean);
}

const verdictOf = (result: string): Verdict =>
  result === 'pass' || result === 'bestguesspass' ? 'pass' : /^(?:softfail|neutral|policy|temperror)$/.test(result) ? 'soft' : /^(?:none|skipped)$/.test(result) ? 'none' : 'fail';

function readResults(value: string, from: string): { server: string; results: AuthResult[] } {
  const parts = clauses(value);
  // Microsoft leaves its own name out: it starts with a result at once.
  const named = !/^[a-z-]+\s*=/i.test(parts[0] || '');
  const results = parts.slice(named ? 1 : 0).flatMap((p): AuthResult[] => {
    const m = /^(spf|dkim|dmarc|arc)\s*=\s*([a-z]+)/i.exec(p);
    if (!m) return [];
    const method = m[1].toLowerCase() as AuthResult['method'];
    const result = m[2].toLowerCase();
    const comment = /\(([^()]*(?:\([^()]*\)[^()]*)*)\)/.exec(p)?.[1];
    const prop = (re: RegExp) => re.exec(p.replace(/\([^()]*(?:\([^()]*\)[^()]*)*\)/g, ' '))?.[1]?.replace(/^["<]|[">]$/g, '');
    const about = method === 'spf' ? prop(/smtp\.(?:mailfrom|helo)=(\S+)/i) : method === 'dkim' ? prop(/header\.(?:d|i)=(\S+)/i) : method === 'dmarc' ? prop(/header\.from=(\S+)/i) : undefined;
    const domain = about ? domainOf(about) : undefined;
    return [{ method, result, verdict: verdictOf(result), ...(domain ? { domain, aligned: sameOrg(domain, from) } : {}), ...(comment ? { detail: comment.trim() } : {}) }];
  });
  return { server: named ? parts[0].split(/\s/)[0] : '', results };
}

const tags = (value: string) => Object.fromEntries(clauses(value).map((c) => [c.slice(0, c.indexOf('=')).trim().toLowerCase(), c.slice(c.indexOf('=') + 1).trim()]));

export interface Auth {
  /** The server that checked it, by its own name. */
  checkedBy: string;
  results: AuthResult[];
  signatures: DkimSignature[];
  arc: ArcStep[];
  /** DMARC's own answer, or what follows from SPF and DKIM when no server gave one. */
  dmarc: { verdict: Verdict; said: boolean; policy?: string };
}

export function readAuth(mail: Mail): Auth {
  const from = domainOf(mail.from?.address || '');
  const top = all(mail, 'authentication-results')[0];
  const { server, results } = top ? readResults(top, from) : { server: '', results: [] };
  if (!results.some((r) => r.method === 'spf')) {
    const spf = all(mail, 'received-spf')[0];
    const m = spf && /^([a-z]+)/i.exec(spf);
    if (m) {
      const domain = domainOf(/envelope-from="?<?([^\s;">]+)/i.exec(spf)?.[1] || /domain of\s+(?:transitioning\s+)?(\S+)/i.exec(spf)?.[1] || '');
      results.unshift({ method: 'spf', result: m[1].toLowerCase(), verdict: verdictOf(m[1].toLowerCase()), ...(domain ? { domain, aligned: sameOrg(domain, from) } : {}), detail: /\(([^)]*)\)/.exec(spf)?.[1] });
    }
  }
  const signatures = all(mail, 'dkim-signature').map((v): DkimSignature => {
    const t = tags(v);
    const expires = Number(t.x);
    return {
      domain: (t.d || '').toLowerCase(),
      selector: t.s || '',
      algorithm: t.a || '',
      signed: (t.h || '').split(':').map((h) => h.trim().toLowerCase()).filter(Boolean),
      canonical: t.c || 'simple/simple',
      bodyHash: (t.bh || '').replace(/\s+/g, ''),
      ...(t.l ? { length: Number(t.l) } : {}),
      ...(expires ? { expires: new Date(expires * 1000) } : {}),
      aligned: sameOrg(t.d || '', from),
    };
  });
  const found = all(mail, 'arc-authentication-results');
  const arc = all(mail, 'arc-seal')
    .map((v): ArcStep => {
      const t = tags(v);
      const instance = Number(t.i) || 0;
      const own = found.find((f) => Number(/^\s*i\s*=\s*(\d+)/i.exec(f)?.[1]) === instance);
      const said = own ? readResults(own.replace(/^\s*i\s*=\s*\d+\s*;/i, ''), from).results : [];
      return { instance, domain: (t.d || '').toLowerCase(), chain: (t.cv || '').toLowerCase(), results: said.map((r) => `${r.method.toUpperCase()} ${r.result}`).join(', ') };
    })
    .sort((a, b) => a.instance - b.instance);
  const said = results.find((r) => r.method === 'dmarc');
  const policy = said && /\bp=([a-z]+)/i.exec(said.detail || '')?.[1].toLowerCase();
  const backed = results.some((r) => (r.method === 'spf' || r.method === 'dkim') && r.verdict === 'pass' && r.aligned);
  const checked = results.some((r) => r.method === 'spf' || r.method === 'dkim');
  return { checkedBy: server, results, signatures, arc, dmarc: { verdict: said?.verdict ?? (backed ? 'pass' : checked ? 'fail' : 'none'), said: !!said, ...(policy ? { policy } : {}) } };
}

/* ---------- the body's hash ---------- */

/** The body as DKIM hashes it (RFC 6376, 3.4.3 and 3.4.4). */
export function canonicalBody(raw: string, relaxed: boolean): string {
  const at = /\r?\n\r?\n/.exec(raw);
  let body = at ? raw.slice(at.index + at[0].length) : '';
  body = body.replace(/\r?\n/g, '\r\n');
  if (relaxed) body = body.replace(/[ \t]+/g, ' ').replace(/ \r\n/g, '\r\n').replace(/ $/, '');
  body = body.replace(/(?:\r\n)+$/, '');
  return body ? `${body}\r\n` : relaxed ? '' : '\r\n';
}

/** Is the body what `sig` signed? null: can't tell (no source, another hash). */
export async function bodyIntact(mail: Mail, sig: DkimSignature): Promise<boolean | null> {
  if (!mail.raw || !sig.bodyHash || !globalThis.crypto?.subtle) return null;
  const hash = /sha256/i.test(sig.algorithm) ? 'SHA-256' : /sha1/i.test(sig.algorithm) ? 'SHA-1' : null;
  if (!hash) return null;
  let body = canonicalBody(mail.raw, /\/relaxed$/i.test(sig.canonical));
  if (sig.length !== undefined) body = body.slice(0, sig.length);
  const bytes = Uint8Array.from(body, (c) => c.charCodeAt(0) & 0xff);
  const digest = new Uint8Array(await crypto.subtle.digest(hash, bytes));
  return btoa(String.fromCharCode(...digest)) === sig.bodyHash;
}

/* ---------- the way here ---------- */

const time = (s: string | undefined) => {
  const t = s ? Date.parse(s.replace(/\([^)]*\)/g, '').trim()) : NaN;
  return isNaN(t) ? undefined : new Date(t);
};

/** Every server it passed, first to last. */
export function readHops(mail: Mail): Hop[] {
  let before = time(mail.date);
  return all(mail, 'received')
    .reverse()
    .map((raw) => {
      const cut = raw.lastIndexOf(';');
      const [path, date] = cut < 0 ? [raw, ''] : [raw.slice(0, cut), raw.slice(cut + 1)];
      const at = time(date);
      const word = (re: RegExp) => re.exec(path)?.[1] || '';
      const sender = /(?:^|\s)from\s+(\S+)(?:\s+\(([^()]*(?:\([^()]*\)[^()]*)*)\))?/i.exec(path);
      const ip = /\[(?:IPv6:)?([0-9a-f.:]+)\]|(?:^|\s)((?:\d{1,3}\.){3}\d{1,3})(?:\s|$)/i.exec(sender?.[2] || sender?.[1] || '');
      const protocol = word(/\swith\s+((?:Microsoft SMTP Server)|\S+)/i);
      const tls = /(TLS\s?v?1[._]?\d|TLS1_\d|SSLv\d)/i.exec(path)?.[1].replace(/_/g, '.').replace(/TLS\s?v?/i, 'TLS ') || (/^E?SMTPS|^LMTPS|^UTF8SMTPS|^HTTPS/i.test(protocol) ? 'TLS' : undefined);
      const took = at && before ? Math.round((at.getTime() - before.getTime()) / 1000) : undefined;
      before = at ?? before;
      return { from: sender?.[1].replace(/^\[|\]$/g, '') || '', ...(ip ? { ip: ip[1] || ip[2] } : {}), by: word(/(?:^|\s)by\s+(\S+)/i), protocol, ...(tls ? { tls } : {}), ...(at ? { at } : {}), ...(took === undefined ? {} : { took }), raw };
    });
}

/** `4 s`, `2 min 5 s`, `3 h 10 min`; servers' clocks can differ, so less than nothing is nothing. */
export function duration(seconds: number): string {
  const s = Math.max(0, seconds);
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`;
  if (s < 86400) return `${Math.floor(s / 3600)} h${Math.floor((s % 3600) / 60) ? ` ${Math.floor((s % 3600) / 60)} min` : ''}`;
  return `${Math.floor(s / 86400)} d${Math.floor((s % 86400) / 3600) ? ` ${Math.floor((s % 86400) / 3600)} h` : ''}`;
}

/** From the first time to the last. */
export function journey(mail: Mail, hops: Hop[]): number | null {
  const times = [time(mail.date), ...hops.map((h) => h.at)].filter((t): t is Date => !!t).map((t) => t.getTime());
  return times.length > 1 ? Math.max(0, Math.round((times[times.length - 1] - times[0]) / 1000)) : null;
}

/* ---------- worth a look ---------- */

export interface HeaderNote {
  level: 'warn' | 'info';
  text: string;
  detail?: string;
}

/** Addresses that don't belong together, spam scores, how to unsubscribe. */
export function headerNotes(mail: Mail, auth: Auth): HeaderNote[] {
  const out: HeaderNote[] = [];
  const from = domainOf(mail.from?.address || '');
  const reply = mail.replyTo.find((a) => !sameOrg(domainOf(a.address), from));
  if (from && reply) out.push({ level: 'warn', text: `Replies go to another domain: ${domainOf(reply.address)}`, detail: formatAddress(reply) });
  const shown = /@([a-z0-9.-]+\.[a-z]{2,})/i.exec(mail.from?.name || '')?.[1];
  if (shown && !sameOrg(shown, from)) out.push({ level: 'warn', text: `The sender’s name shows ${shown}, the address is at ${from}` });
  auth.signatures.forEach((s) => {
    if (s.length !== undefined) out.push({ level: 'warn', text: `The ${s.domain} signature covers only ${s.length} bytes of the body`, detail: 'Anything can be added after them and the signature still passes (l=).' });
    if (!s.signed.includes('from')) out.push({ level: 'warn', text: `The ${s.domain} signature doesn’t cover the From address` });
  });
  const h = (name: string) => all(mail, name)[0];
  const unsubscribe = h('list-unsubscribe');
  if (unsubscribe) {
    const click = /one-click/i.test(h('list-unsubscribe-post') || '');
    out.push({ level: 'info', text: click ? 'One-click unsubscribe' : 'Unsubscribe header, without one-click', detail: click ? unsubscribe : `${unsubscribe}\nGmail and Yahoo ask bulk senders for List-Unsubscribe-Post: List-Unsubscribe=One-Click.` });
  } else if (all(mail, 'list-id').length || /bulk|list/i.test(h('precedence') || '')) out.push({ level: 'warn', text: 'A bulk email without an unsubscribe header' });
  const scl = /\bSCL:(-?\d+)/.exec(h('x-forefront-antispam-report') || '')?.[1] ?? h('x-ms-exchange-organization-scl');
  if (scl) out.push({ level: Number(scl) >= 5 ? 'warn' : 'info', text: `Microsoft’s spam score: ${scl} of 9`, detail: '−1 skipped the filter, 0–1 not spam, 5 and up spam.' });
  const spam = h('x-spam-status');
  if (spam) out.push({ level: /^yes/i.test(spam) ? 'warn' : 'info', text: `Spam filter: ${/^yes/i.test(spam) ? 'spam' : 'not spam'}${/score=(-?[\d.]+)/i.exec(spam) ? `, score ${/score=(-?[\d.]+)/i.exec(spam)![1]}` : ''}`, detail: spam });
  if (h('bimi-selector') || h('bimi-indicator')) out.push({ level: 'info', text: 'Brand logo (BIMI) in the headers' });
  return out;
}
