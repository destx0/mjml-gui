import { downloadFile } from './exportFiles';
import type { InlinePart } from './exportImages';

/**
 * Minimal RFC 5322 / MIME builder for downloading the compiled email as
 * a `.eml` file (opens in Outlook, Thunderbird, Apple Mail, …).
 *
 * Body is base64 (`Content-Transfer-Encoding: base64`, 76-char lines per
 * RFC 2045) so long MJML-HTML lines and non-ASCII content survive.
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
  /**
   * Mark as unsent (`X-Unsent: 1`): Outlook opens the file as a new message
   * to edit and send instead of a received one. From/To are left out unless
   * given, so Outlook uses the signed-in account.
   */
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

/** RFC 2047-encode subjects containing non-ASCII characters. */
export function encodeSubject(subject: string): string {
  if (/^[\x20-\x7e]*$/.test(subject)) return subject;
  return `=?UTF-8?B?${utf8ToBase64(subject)}?=`;
}

const wrap76 = (b64: string) => b64.replace(/.{1,76}/g, '$&\r\n').replace(/\r\n$/, '');

/**
 * Build the message. With `inline` images it's multipart/related: the HTML
 * part references them as `cid:<id>` (see exportImages).
 */
export function buildEml(html: string, opts: EmlOptions = {}, date = new Date(), inline: InlinePart[] = []): string {
  const from = sanitizeHeader(opts.from ?? (opts.draft ? '' : EML_DEFAULTS.from));
  const to = sanitizeHeader(opts.to ?? (opts.draft ? '' : EML_DEFAULTS.to));
  const subject = sanitizeHeader(opts.subject ?? EML_DEFAULTS.subject);
  const messageId = `<${date.getTime()}.${Math.random().toString(36).slice(2)}@mahmail>`;
  const body = wrap76(utf8ToBase64(html));
  const headers = [
    ...(from ? [`From: ${from}`] : []),
    ...(to ? [`To: ${to}`] : []),
    `Subject: ${encodeSubject(subject)}`,
    ...(opts.draft ? ['X-Unsent: 1'] : []),
    `Date: ${date.toUTCString()}`,
    `Message-ID: ${messageId}`,
    'MIME-Version: 1.0',
  ];

  if (!inline.length) {
    return [...headers, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', body].join('\r\n') + '\r\n';
  }
  const boundary = `----=_mahmail_${date.getTime().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  const parts = [
    [`--${boundary}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', body].join('\r\n'),
    ...inline.map((part) =>
      [
        `--${boundary}`,
        `Content-Type: ${sanitizeHeader(part.contentType)}; name="${sanitizeHeader(part.filename).replace(/"/g, '')}"`,
        'Content-Transfer-Encoding: base64',
        `Content-ID: <${sanitizeHeader(part.cid)}>`,
        `Content-Disposition: inline; filename="${sanitizeHeader(part.filename).replace(/"/g, '')}"`,
        '',
        wrap76(part.data),
      ].join('\r\n'),
    ),
  ];
  return [...headers, `Content-Type: multipart/related; boundary="${boundary}"; type="text/html"`, '', ...parts, `--${boundary}--`].join('\r\n') + '\r\n';
}

export function downloadEml(eml: string, filename: string) {
  downloadFile(eml, filename, 'message/rfc822');
}
