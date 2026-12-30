/**
 * Read a `.eml` file (RFC 5322 + MIME) in the browser: headers, the HTML and
 * plain-text bodies, and every other part (inline `cid:` images and
 * attachments) as base64. Enough for test sends and previews, not a full
 * mail parser: S/MIME, uuencode and message/partial are ignored.
 *
 * Input is a "binary string" (one char per byte, see `readEmlFile`) so 8-bit
 * bodies keep their bytes until their own charset decodes them.
 */

export interface EmlAddress {
  name: string;
  address: string;
}

export interface EmlPart {
  /** Content-ID without angle brackets, when the HTML can reference it as `cid:`. */
  cid?: string;
  filename: string;
  contentType: string;
  /** Base64 body. */
  data: string;
}

export interface ParsedEml {
  /** Top-level headers in file order, unfolded, encoded words decoded. */
  headers: [string, string][];
  subject: string;
  from: EmlAddress | null;
  to: EmlAddress[];
  cc: EmlAddress[];
  replyTo: EmlAddress[];
  date: string;
  html: string;
  text: string;
  /** Parts the HTML references by Content-ID. */
  inline: EmlPart[];
  /** Everything else with a body. */
  attachments: EmlPart[];
}

const CHUNK = 0x8000;

export const bytesToBinary = (bytes: Uint8Array) => {
  let out = '';
  for (let i = 0; i < bytes.length; i += CHUNK) out += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + CHUNK)));
  return out;
};

const binaryToBytes = (bin: string) => {
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i) & 0xff;
  return bytes;
};

/** Bytes (as a binary string) → text in `charset`; unknown charsets fall back to UTF-8. */
export function decodeCharset(bin: string, charset = 'utf-8'): string {
  const bytes = binaryToBytes(bin);
  const label = charset.trim().toLowerCase().replace(/^"|"$/g, '') || 'utf-8';
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

export async function readEmlFile(file: Blob): Promise<string> {
  const buf: ArrayBuffer =
    typeof file.arrayBuffer === 'function'
      ? await file.arrayBuffer()
      : await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as ArrayBuffer);
          reader.onerror = () => reject(reader.error);
          reader.readAsArrayBuffer(file);
        });
  return bytesToBinary(new Uint8Array(buf));
}

export const b64decode = (s: string) => {
  const clean = s.replace(/[^A-Za-z0-9+/]/g, '');
  try {
    return atob(clean + '==='.slice((clean.length + 3) % 4));
  } catch {
    return '';
  }
};

const qpDecode = (s: string, header = false) =>
  (header ? s.replace(/_/g, ' ') : s)
    .replace(/=\r?\n/g, '')
    .replace(/=([0-9A-F]{2})/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));

/** RFC 2047 encoded words (`=?utf-8?B?…?=`); whitespace between two of them is dropped. */
export function decodeWords(value: string): string {
  const re = /=\?([^?\s]+)\?([BbQq])\?([^?\s]*)\?=/g;
  return value
    .replace(/(\?=)\s+(?==\?)/g, '$1')
    .replace(re, (_m, charset: string, enc: string, data: string) =>
      decodeCharset(enc.toUpperCase() === 'B' ? b64decode(data) : qpDecode(data, true), charset.split('*')[0]),
    );
}

/** Header block → [name, value] pairs. Values stay binary until `headerText`. */
function parseHeaderBlock(block: string): [string, string][] {
  const out: [string, string][] = [];
  for (const line of block.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) out.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
  }
  return out;
}

/** Header value as text: raw 8-bit bytes read as UTF-8 (common in practice), then encoded words. */
export const headerText = (bin: string) => decodeWords(/[\x80-\xff]/.test(bin) ? decodeCharset(bin) : bin);

export const getHeader = (headers: [string, string][], name: string) => headers.find(([k]) => k.toLowerCase() === name)?.[1] ?? '';

/**
 * `type/sub; a=1; b="two"` → { value, params }. RFC 2231 values (`name*=utf-8''…`)
 * come back decoded and listed in `decoded`; the rest are still raw header bytes.
 */
export function parseParams(value: string): { value: string; params: Record<string, string>; decoded: Set<string> } {
  const parts: string[] = [];
  let cur = '';
  let quoted = false;
  for (const ch of value) {
    if (ch === '"') quoted = !quoted;
    if (ch === ';' && !quoted) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  parts.push(cur);
  const params: Record<string, string> = {};
  const decoded = new Set<string>();
  parts.slice(1).forEach((p) => {
    const i = p.indexOf('=');
    if (i < 0) return;
    let key = p.slice(0, i).trim().toLowerCase();
    let val = p.slice(i + 1).trim().replace(/^"(.*)"$/s, '$1');
    if (key.endsWith('*')) {
      key = key.replace(/\*\d*\*?$/, '');
      const m = val.match(/^([^']*)'[^']*'(.*)$/);
      const unpct = (s: string) => s.replace(/%([0-9A-F]{2})/gi, (_x, hex) => String.fromCharCode(parseInt(hex, 16)));
      val = decodeCharset(unpct(m ? m[2] : val), (m && m[1]) || 'utf-8');
      decoded.add(key);
    }
    params[key] = (params[key] || '') + val;
  });
  return { value: parts[0].trim().toLowerCase(), params, decoded };
}

/** `"Name" <a@b.c>, d@e.f` → addresses (groups and comments tolerated). */
export function parseAddressList(value: string): EmlAddress[] {
  const out: EmlAddress[] = [];
  let cur = '';
  let quoted = false;
  let angle = 0;
  const push = () => {
    const s = cur.trim();
    cur = '';
    if (!s) return;
    const m = s.match(/^(.*)<([^>]*)>/);
    const address = (m ? m[2] : s.replace(/\([^)]*\)/g, '')).trim().replace(/^.*:/, '');
    const name = m ? m[1].trim().replace(/^"(.*)"$/, '$1').replace(/\\(.)/g, '$1') : '';
    address.includes('@') && out.push({ name, address });
  };
  for (const ch of value) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && ch === '<') angle++;
    if (!quoted && ch === '>') angle = Math.max(0, angle - 1);
    if (!quoted && !angle && (ch === ',' || ch === ';')) push();
    else cur += ch;
  }
  push();
  return out;
}

/** Addresses of a header: split first, names decoded after, so `Müller, Jürgen` written as encoded words is one. */
function headerAddresses(bin: string): EmlAddress[] {
  const words: string[] = [];
  const raw = /[\x80-\xff]/.test(bin) ? decodeCharset(bin) : bin;
  const held = raw.replace(/=\?[^?\s]+\?[BbQq]\?[^?]*\?=(?:\s+=\?[^?\s]+\?[BbQq]\?[^?]*\?=)*/g, (run) => `\ue000${words.push(decodeWords(run)) - 1}\ue001`);
  const back = (s: string) => s.replace(/\ue000(\d+)\ue001/g, (_m, i) => words[Number(i)]);
  const list = parseAddressList(held).map((a) => ({ name: back(a.name), address: back(a.address) }));
  // (Some encode the address with the name.)
  return list.length ? list : parseAddressList(headerText(bin));
}

export interface Entity {
  headers: [string, string][];
  body: string;
}

export const splitEntity = (raw: string): Entity => {
  const m = raw.match(/\r?\n\r?\n/);
  if (!m || m.index === undefined) return { headers: parseHeaderBlock(raw), body: '' };
  return { headers: parseHeaderBlock(raw.slice(0, m.index)), body: raw.slice(m.index + m[0].length) };
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function splitMultipart(body: string, boundary: string): string[] {
  const parts = body.split(new RegExp(`(?:^|\\r?\\n)--${escapeRe(boundary)}`));
  const out: string[] = [];
  for (const part of parts.slice(1)) {
    if (part.startsWith('--')) break;
    out.push(part.replace(/^[ \t]*\r?\n/, ''));
  }
  return out;
}

export const decodeBody = (body: string, cte: string) =>
  cte === 'base64' ? b64decode(body) : cte === 'quoted-printable' ? qpDecode(body) : body;

export function parseEml(raw: string): ParsedEml {
  const top = splitEntity(raw.replace(/^\uFEFF/, ''));
  const out: ParsedEml = {
    headers: top.headers.map(([k, v]) => [k, headerText(v)]),
    subject: '',
    from: null,
    to: [],
    cc: [],
    replyTo: [],
    date: '',
    html: '',
    text: '',
    inline: [],
    attachments: [],
  };
  const h = (name: string) => headerText(getHeader(top.headers, name));
  out.subject = h('subject');
  out.from = headerAddresses(getHeader(top.headers, 'from'))[0] || null;
  out.to = headerAddresses(getHeader(top.headers, 'to'));
  out.cc = headerAddresses(getHeader(top.headers, 'cc'));
  out.replyTo = headerAddresses(getHeader(top.headers, 'reply-to'));
  out.date = h('date');

  let n = 0;
  const walk = (entity: Entity, depth: number) => {
    const ct = parseParams(getHeader(entity.headers, 'content-type') || 'text/plain; charset=us-ascii');
    const cte = getHeader(entity.headers, 'content-transfer-encoding').trim().toLowerCase();
    if (ct.value.startsWith('multipart/') && ct.params.boundary && depth < 12) {
      splitMultipart(entity.body, ct.params.boundary).forEach((p) => walk(splitEntity(p), depth + 1));
      return;
    }
    if (ct.value === 'message/rfc822' && depth < 12) {
      // A forwarded message: treat it as an attachment, not as this email's body.
      out.attachments.push({ filename: `message-${++n}.eml`, contentType: 'message/rfc822', data: btoa(decodeBody(entity.body, cte)) });
      return;
    }
    const disp = parseParams(getHeader(entity.headers, 'content-disposition'));
    const param = (p: ReturnType<typeof parseParams>, key: string) => (p.decoded.has(key) ? p.params[key] : headerText(p.params[key] || ''));
    const filename = param(disp, 'filename') || param(ct, 'name');
    const isAttachment = disp.value === 'attachment' || (!!filename && !ct.value.startsWith('text/'));
    const bin = decodeBody(entity.body, cte);
    if (!isAttachment && ct.value === 'text/html' && !out.html) {
      out.html = decodeCharset(bin, ct.params.charset);
      return;
    }
    if (!isAttachment && ct.value === 'text/plain' && !out.text) {
      out.text = decodeCharset(bin, ct.params.charset);
      return;
    }
    if (!bin) return;
    const cid = getHeader(entity.headers, 'content-id').trim().replace(/^<|>$/g, '');
    const part: EmlPart = {
      filename: filename || (cid ? cid.split('@')[0] : `part-${++n}`),
      contentType: ct.value || 'application/octet-stream',
      data: cte === 'base64' ? entity.body.replace(/[^A-Za-z0-9+/=]/g, '') : btoa(bin),
    };
    if (cid) (part.cid = cid), out.inline.push(part);
    else out.attachments.push(part);
  };
  walk(top, 0);
  return out;
}

/** A stray `%` (`cid:50%off`) isn't an escape: as written. */
const decoded = (id: string): string => {
  try {
    return decodeURIComponent(id);
  } catch {
    return id;
  }
};

/** HTML for a preview: `cid:` references point at data URLs of their parts. */
export function previewHtml(html: string, inline: EmlPart[]): string {
  const byCid = new Map(inline.filter((p) => p.cid).map((p) => [p.cid!.toLowerCase(), `data:${p.contentType};base64,${p.data}`]));
  return html.replace(/cid:([^"'\s)>]+)/gi, (m, id: string) => byCid.get(decoded(id).toLowerCase()) || m);
}

export const formatAddress = (a: EmlAddress) => (a.name ? `${a.name} <${a.address}>` : a.address);
