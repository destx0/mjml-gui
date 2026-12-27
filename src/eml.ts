import { downloadFile } from './exportFiles';
import type { InlinePart } from './exportImages';

/**
 * Minimal RFC 5322 / MIME builder for downloading the compiled email as
 * a `.eml` file (opens in Outlook, Thunderbird, Apple Mail, …).
 *
 * Body is base64 (`Content-Transfer-Encoding: base64`, 76-char lines per
 * RFC 2045) so long HTML lines and non-ASCII content survive.
 */

export interface EmlOptions {
  /** `From:` header. @default 'sender@example.com' */
  from?: string;
  /** `To:` header. @default 'recipient@example.com' */
  to?: string;
  /** `Subject:` header. @default 'Email' */
  subject?: string;
  /** Download filename. @default 'template.eml' */
  filename?: string;
  /** Plain-text part: with it the message is multipart/alternative (text, then HTML). */
  text?: string;
  /** `X-Unsent: 1`: Outlook opens it as a message to finish and send. */
  draft?: boolean;
}

export const EML_DEFAULTS = {
  from: 'sender@example.com',
  to: 'recipient@example.com',
  subject: 'Email',
  filename: 'template.eml',
} as const;

/** Strip CR/LF to block header injection via option values. */
export function sanitizeHeader(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function utf8ToBase64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + CHUNK)) as number[]);
  }
  return btoa(binary);
}

/** One encoded word is 75 characters at most, `=?UTF-8?B?` and `?=` included. */
const WORD_MAX = 75;
const WORD_EXTRA = '=?UTF-8?B??='.length;

/**
 * Text as RFC 2047 encoded words, folded so no word is over 75 characters
 * and no line over 76. `used`: what is on the first line already.
 * A character is never split over two words.
 */
export function encodeWords(text: string, used = 0): string {
  const words: string[] = [];
  const bytesFor = (room: number) => Math.max(1, Math.floor((room - WORD_EXTRA) / 4)) * 3;
  let max = bytesFor(Math.min(WORD_MAX, 76 - used));
  let part = '';
  let size = 0;
  for (const ch of text) {
    const bytes = new TextEncoder().encode(ch).length;
    if (part && size + bytes > max) {
      words.push(part);
      part = '';
      size = 0;
      max = bytesFor(WORD_MAX);
    }
    part += ch;
    size += bytes;
  }
  words.push(part);
  return words.map((w) => `=?UTF-8?B?${utf8ToBase64(w)}?=`).join('\r\n ');
}

/** Needs encoding: not plain ASCII, or it would be read as an encoded word. */
const isPlain = (text: string) => /^[\x20-\x7e]*$/.test(text) && !text.includes('=?');

/** The subject as its header has it. */
export const encodeSubject = (subject: string): string => (isPlain(subject) && subject.length < 900 ? subject : encodeWords(subject, 'Subject: '.length));

/** `Name <a@b.c>, …`: the names encoded, the addresses as they are. */
export function encodeAddresses(value: string, used = 0): string {
  if (isPlain(value)) return value;
  // Commas in quotes or brackets, or in a name without quotes (`Müller, Hans <…>`), don't part two addresses.
  const list = (value.match(/(?:"(?:\\.|[^"\\])*"|<[^>]*>|[^,"<]|["<])+/g) || []).reduce<string[]>((out, part) => {
    const last = out[out.length - 1];
    if (last !== undefined && !last.includes('@')) out[out.length - 1] = `${last},${part}`;
    else out.push(part);
    return out;
  }, []);
  return list
    .map((part, i) => {
      const m = /^(.*?)\s*(<[^<>]*>)\s*$/.exec(part.trim());
      const name = (m ? m[1] : part).trim();
      if (isPlain(name) || (!m && name.includes('@'))) return part.trim();
      const said = name.replace(/^"(.*)"$/, '$1').replace(/\\(.)/g, '$1');
      return `${encodeWords(said, i ? 1 : used)}${m ? `\r\n ${m[2]}` : ''}`;
    })
    .join(',\r\n ');
}

/**
 * A file name as a MIME parameter, each on a line of its own. One that isn't
 * plain ASCII goes twice: as encoded words (what Outlook reads), and for
 * `filename` as RFC 2231 too (the standard, which others prefer).
 */
function fileParam(name: 'name' | 'filename', value: string): string {
  const file = sanitizeHeader(value).replace(/["\\]/g, '');
  if (isPlain(file)) return `; ${name}="${file}"`;
  const words = `;\r\n ${name}="${encodeWords(file, name.length + 4)}"`;
  if (name === 'name') return words;
  const pct = encodeURIComponent(file).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${words};\r\n filename*=UTF-8''${pct}`;
}

const wrap76 = (b64: string) => b64.replace(/.{1,76}/g, '$&\r\n').replace(/\r\n$/, '');

const newBoundary = (date: Date, kind: string) => `----=_mahmail_${kind}_${date.getTime().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

const textPart = (content: string, type: string) => [`Content-Type: ${type}; charset=UTF-8`, 'Content-Transfer-Encoding: base64', '', wrap76(utf8ToBase64(content))].join('\r\n');

/** A multipart body: its Content-Type header line and the parts. */
const multipart = (type: string, boundary: string, parts: string[], extra = '') => ({
  header: `Content-Type: multipart/${type}; boundary="${boundary}"${extra}`,
  body: [...parts.map((p) => `--${boundary}\r\n${p}`), `--${boundary}--`].join('\r\n'),
});

/**
 * Build the message. With `inline` images the HTML is multipart/related: it
 * references them as `cid:<id>` (see exportImages). With `opts.text` the
 * message is multipart/alternative: the plain text first, then the HTML
 * (and its images), so clients pick the richest part they can show.
 */
export function buildEml(html: string, opts: EmlOptions = {}, date = new Date(), inline: InlinePart[] = []): string {
  const from = sanitizeHeader(opts.from ?? EML_DEFAULTS.from);
  const to = sanitizeHeader(opts.to ?? EML_DEFAULTS.to);
  const subject = sanitizeHeader(opts.subject ?? EML_DEFAULTS.subject);
  const messageId = `<${date.getTime()}.${Math.random().toString(36).slice(2)}@mahmail>`;
  const headers = [`From: ${encodeAddresses(from, 6)}`, `To: ${encodeAddresses(to, 4)}`, `Subject: ${encodeSubject(subject)}`, `Date: ${date.toUTCString()}`, `Message-ID: ${messageId}`, 'MIME-Version: 1.0'];
  if (opts.draft) headers.push('X-Unsent: 1');

  // The HTML, alone or with its images: [content-type header, body] as one part.
  let htmlPart = textPart(html, 'text/html');
  if (inline.length) {
    const related = multipart('related', newBoundary(date, 'rel'), [
      htmlPart,
      ...inline.map((part) =>
        [
          `Content-Type: ${sanitizeHeader(part.contentType)}${fileParam('name', part.filename)}`,
          'Content-Transfer-Encoding: base64',
          `Content-ID: <${sanitizeHeader(part.cid)}>`,
          `Content-Disposition: inline${fileParam('filename', part.filename)}`,
          '',
          wrap76(part.data),
        ].join('\r\n'),
      ),
    ], '; type="text/html"');
    htmlPart = `${related.header}\r\n\r\n${related.body}`;
  }
  let message = htmlPart;
  if (opts.text && opts.text.trim()) {
    const alt = multipart('alternative', newBoundary(date, 'alt'), [textPart(opts.text, 'text/plain'), htmlPart]);
    message = `${alt.header}\r\n\r\n${alt.body}`;
  }
  return [...headers, message].join('\r\n') + '\r\n';
}

export function downloadEml(eml: string, filename: string) {
  downloadFile(eml, filename, 'message/rfc822');
}
