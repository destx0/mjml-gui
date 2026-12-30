import type { Editor } from 'grapesjs';
import { cmdGetHtml } from './core/contracts';
import { packImages } from './clientPreview/packImages';
import { emailWithImages } from './exportImages';
import { getExportName } from './exportFiles';
import { headText } from './inspector/emailSettings';
import { renderTemplateOutput } from './templating/renderExport';
import { loadProduction } from './loadProduction';
import { appPreferences, pref } from './settings/preferences';

/**
 * Test sends go through the hosting server (`tools/mail-api.js`), which holds
 * the Resend key. Static hosts without it simply don't offer sending.
 */
export const SEND_ENDPOINT = '/api/send';
export const SEND_LAST_KEY = 'mahmail.sendLast';
export const SEND_RECENT_KEY = 'mahmail.sendRecent';
/** Display names for remembered addresses (lowercased address → name). */
export const SEND_NAMES_KEY = 'mahmail.sendNames';

export const EMAIL_RE = /^[^\s@<>(),;:"[\]\\]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
export const isEmail = (value: string) => EMAIL_RE.test(value.trim());

export interface SendStatus {
  enabled: boolean;
  from: string;
}

export async function sendStatus(): Promise<SendStatus> {
  try {
    if (typeof fetch !== 'function') return { enabled: false, from: '' };
    const res = await fetch(SEND_ENDPOINT, { headers: { Accept: 'application/json' } });
    if (!res.ok) return { enabled: false, from: '' };
    const data = await res.json();
    return { enabled: Boolean(data?.enabled), from: String(data?.from || '') };
  } catch {
    return { enabled: false, from: '' };
  }
}

/**
 * The compiled email as the server expects it: template rendered, cleaned up
 * and minified (production.ts), `cid:` images plus their parts, and the
 * plain-text version. Every image goes as a part, whatever the export setting:
 * a `cid:` with no file, or this tab's own pictures, would arrive broken.
 */
export async function sendPayload(editor: Editor, to: string[]) {
  // Together, before anything is waited for: another email may be on the canvas after.
  const rawSubject = headText(editor, 'title') || getExportName(editor);
  const rawHtml = ((await editor.Commands.run(cmdGetHtml)) ?? {}).html ?? '';
  const rendered = await renderTemplateOutput(editor, rawHtml, rawSubject);
  const { plainText, productionHtml } = await loadProduction();
  const sent = await emailWithImages(productionHtml(rendered.html), editor, 'clean');
  const { html, inline } = await packImages(sent.html, sent.parts);
  return { to, subject: rendered.subject, html, text: plainText(html), inline };
}

export interface SendPart {
  cid?: string;
  filename: string;
  contentType: string;
  /** Base64 body. */
  data: string;
}

/** What `/api/send` accepts. The server always sends from its verified address. */
export interface SendRequest {
  to: string[];
  subject: string;
  html: string;
  text?: string;
  /** Parts referenced as `cid:` from the HTML. */
  inline?: SendPart[];
  attachments?: SendPart[];
  replyTo?: string[];
  /** Display name for the verified From address. */
  fromName?: string;
  /** The file's own recipients, kept as `X-Original-To`. */
  originalTo?: string[];
}

/** `status` is the HTTP status of a failure; 0 when the server couldn't be reached. */
export type SendResult = { ok: true; to: string[] } | { ok: false; error: string; status: number };

/** What Settings adds to every test: a subject prefix, a sender name, a reply address (the email's own win), no text part. */
export function withSendDefaults(payload: SendRequest): SendRequest {
  const p = appPreferences.get();
  const prefix = p.sendSubjectPrefix.trim();
  const out = { ...payload };
  if (prefix && !out.subject.startsWith(prefix)) out.subject = `${prefix} ${out.subject}`;
  if (!out.fromName && p.sendFromName.trim()) out.fromName = p.sendFromName.trim();
  if (!out.replyTo?.length && isEmail(p.sendReplyTo)) out.replyTo = [p.sendReplyTo.trim()];
  if (!p.sendTextPart) delete out.text;
  return out;
}

/** The pause between the emails of one send (Settings). */
export const sendPause = () => new Promise<void>((resolve) => setTimeout(resolve, pref('sendPauseMs')));

/** `batch` groups the posts of one multi-email send, so the server counts them as one hourly send. */
export async function postSend(payload: SendRequest, batch = ''): Promise<SendResult> {
  try {
    const res = await fetch(SEND_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(batch ? { 'X-Send-Batch': batch } : {}) },
      body: JSON.stringify(withSendDefaults(payload)),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: String(data?.error || `Sending failed (${res.status}).`), status: res.status };
    return { ok: true, to: Array.isArray(data?.to) ? data.to.map(String) : payload.to };
  } catch {
    return { ok: false, error: 'Couldn’t reach the server.', status: 0 };
  }
}

export async function sendTestEmail(editor: Editor, to: string[]): Promise<SendResult> {
  try {
    return await postSend(await sendPayload(editor, to));
  } catch {
    return { ok: false, error: 'The email couldn’t be compiled.', status: 0 };
  }
}

const readList = (key: string): string[] => {
  try {
    const list = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(list) ? list.filter((v) => typeof v === 'string' && isEmail(v)) : [];
  } catch {
    return [];
  }
};

const writeList = (key: string, list: string[]) => {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // Private mode — nothing to remember.
  }
};

const uniq = (list: string[]) => {
  const seen = new Set<string>();
  return list.filter((v) => !seen.has(v.toLowerCase()) && seen.add(v.toLowerCase()));
};

/** Recipients of the last send (prefilled next time). */
export const lastRecipients = () => readList(SEND_LAST_KEY);

/** Everyone sent to before, most recent first. */
export const recentRecipients = () => readList(SEND_RECENT_KEY);

/** Names known for remembered addresses, keyed by lowercased address. */
export function recipientNames(): Record<string, string> {
  try {
    const map = JSON.parse(localStorage.getItem(SEND_NAMES_KEY) || '{}');
    return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
  } catch {
    return {};
  }
}

const writeNames = (map: Record<string, string>) => {
  try {
    localStorage.setItem(SEND_NAMES_KEY, JSON.stringify(map));
  } catch {
    // Private mode — nothing to remember.
  }
};

/** After a send: these go first in the recent list, with any names learned for them. */
export function rememberRecipients(to: string[], names: Record<string, string> = {}) {
  if (!pref('sendRemember')) return;
  writeList(SEND_LAST_KEY, uniq(to));
  const recent = uniq([...to, ...recentRecipients()]).slice(0, pref('sendRecentMax'));
  writeList(SEND_RECENT_KEY, recent);
  const keep = new Set(recent.map((a) => a.toLowerCase()));
  const map = recipientNames();
  Object.entries(names).forEach(([addr, name]) => name.trim() && (map[addr.toLowerCase()] = name.trim()));
  Object.keys(map).forEach((k) => keep.has(k) || delete map[k]);
  writeNames(map);
}

/** Add typed addresses to the saved people list without reordering existing ones. */
export function saveRecentRecipients(entries: { address: string; name?: string }[]) {
  const valid = entries.filter((e) => isEmail(e.address));
  if (!valid.length) return;
  const recent = uniq([...recentRecipients(), ...valid.map((e) => e.address)]).slice(0, pref('sendRecentMax'));
  writeList(SEND_RECENT_KEY, recent);
  const map = recipientNames();
  let changed = false;
  valid.forEach(({ address, name }) => {
    if (name?.trim()) {
      map[address.toLowerCase()] = name.trim();
      changed = true;
    }
  });
  if (changed) writeNames(map);
}

/** Forget every remembered recipient (and the last send's list). */
export function forgetAllRecipients() {
  writeList(SEND_RECENT_KEY, []);
  writeList(SEND_LAST_KEY, []);
  writeNames({});
}

export function forgetRecipient(addr: string) {
  const key = addr.toLowerCase();
  writeList(SEND_RECENT_KEY, recentRecipients().filter((v) => v.toLowerCase() !== key));
  writeList(SEND_LAST_KEY, lastRecipients().filter((v) => v.toLowerCase() !== key));
  const map = recipientNames();
  if (key in map) {
    delete map[key];
    writeNames(map);
  }
}

export const SEND_SETTINGS_ENDPOINT = '/api/send/settings';

/** The server's sending settings; never the key itself, only whether one is set and its last characters. */
export interface SendSettings {
  key: boolean;
  keyHint: string;
  /** The key comes from the server's environment: saving one in .env doesn't change it. */
  keyFromEnv: boolean;
  from: string;
  allowed: string;
  /** Saving works only on the computer that runs the server. */
  writable: boolean;
  enabled: boolean;
}

/** `null` when the server has no settings endpoint (a static host, an older server). */
export async function sendSettings(): Promise<SendSettings | null> {
  try {
    const res = await fetch(SEND_SETTINGS_ENDPOINT, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    return (await res.json()) as SendSettings;
  } catch {
    return null;
  }
}

/** Save into the server's .env; only the fields given change, `key: ''` removes the key. */
export async function saveSendSettings(values: { key?: string; from?: string; allowed?: string }): Promise<SendSettings> {
  const res = await fetch(SEND_SETTINGS_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(values),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Error ${res.status}`);
  return data as SendSettings;
}
