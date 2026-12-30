/** A received email as something to start from: its trackers out, its pictures as files with plain names. */
import type { EmlPart } from '../emlParse';
import type { Report } from './analyze';
import { withoutTrackers } from './trackers';

export interface Clone {
  /** `spring-sale`: the subject, as a file name. */
  stem: string;
  html: string;
  images: File[];
  pixels: number;
  freed: number;
  kept: number;
}

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/pjpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/bmp': 'bmp' };

const plain = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');

const decoded = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

const fileOf = (p: EmlPart, name: string) => new File([Uint8Array.from(atob(p.data), (c) => c.charCodeAt(0))], name, { type: p.contentType });

export function cloneOf(report: Report): Clone {
  const { mail, trackers, file } = report;
  const cleaned = withoutTrackers(mail.html, trackers);
  const images: File[] = [];
  const names = new Map<string, string>();
  const taken = new Set<string>();
  const html = cleaned.html.replace(/\bcid:([^"'\s)>]+)/gi, (whole, ref: string) => {
    const id = decoded(ref).toLowerCase();
    const got = names.get(id);
    if (got) return `cid:${got}`;
    const part = mail.inline.find((p) => p.cid?.toLowerCase() === id);
    const ext = part && (EXT[part.contentType.toLowerCase()] ?? (/\.([a-z0-9]{2,4})$/i.exec(part.filename || '')?.[1] || '').toLowerCase());
    if (!part || !ext) return whole;
    const base = plain((part.filename || id.replace(/@.*$/, '')).replace(/\.[a-z0-9]{2,4}$/i, '')) || 'image';
    let name = base;
    for (let i = 2; taken.has(name); i++) name = `${base}-${i}`;
    taken.add(name);
    names.set(id, name);
    images.push(fileOf(part, `${name}.${ext}`));
    return `cid:${name}`;
  });
  return {
    stem: plain(mail.subject) || plain(file.replace(/\.[^.]+$/, '')) || 'email',
    // The file is written as UTF-8, whatever the email was.
    html: html.replace(/(<meta\b[^>]*\bcharset\s*=\s*["']?)[\w-]+/gi, '$1utf-8'),
    images,
    pixels: cleaned.pixels,
    freed: cleaned.freed,
    kept: cleaned.kept,
  };
}

/** How wide the email is drawn (its first table or box of an email's width), for `<body width>`. */
export function widthOf(html: string): number | null {
  for (const m of html.replace(/<style[\s\S]*?<\/style>/gi, '').matchAll(/<(?:table|td|div)\b[^>]*?(?:\swidth\s*=\s*["']?(\d{3})(?:px)?["'\s>]|[;"'\s](?:max-)?width\s*:\s*(\d{3})px)/gi)) {
    const n = Number(m[1] || m[2]);
    if (n >= 480 && n <= 900) return n;
  }
  return null;
}

/** The same email as `.mah`: HTML is `.mah` already, but the width of it is the body's to say. */
export function mahOf(html: string): string {
  const width = widthOf(html);
  const body = html
    .replace(/^(?:\s|<!--(?!\[)[\s\S]*?-->|<\?xml[^>]*\?>)*(?:<!doctype[^>]*>)?\s*/i, '')
    // Word's own file lists and data, no use to anyone.
    .replace(/<link\b[^>]*\brel\s*=\s*["']?(?:File-List|Edit-Time-Data|themeData|colorSchemeMapping)\b[^>]*>\s*/gi, '');
  if (!width || width === 600) return body;
  return body.replace(/<body\b(?![^>]*\swidth\s*=)/i, `<body width="${width}"`);
}

/** What was left out, in words: "1 tracking pixel removed, 12 links freed". */
export function cloneNote(c: Clone): string {
  const n = (count: number, one: string, many: string) => (count === 1 ? one : many.replace('#', String(count)));
  return [
    c.pixels && n(c.pixels, 'one tracking pixel removed', '# tracking pixels removed'),
    c.freed && n(c.freed, 'one link goes straight to its page', '# links go straight to their pages'),
    c.kept && n(c.kept, 'one link still goes through its counter', '# links still go through their counter'),
  ]
    .filter(Boolean)
    .join(', ');
}
