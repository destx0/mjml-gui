/**
 * The email as the page shows it: nothing of it reaches out. A policy at the
 * very top blocks every web address (pictures only once asked for, and never
 * a tracking pixel), there are no scripts, and links go nowhere. Pixels and
 * counted links carry `data-mah-t`, so the report can point at them.
 */
import { escapeAttr, tagsOf } from './tags';
import type { Trackers } from './trackers';

const DOCTYPE = /^(?:\s|<!--[\s\S]*?-->|<\?xml[^>]*\?>)*<!doctype[^>]*>/i;

/** Where a pixel is: the eye it hides. */
const EYE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><rect width="20" height="20" rx="4" fill="#c0392b"/><path d="M3.5 10S6 6 10 6s6.500 4 6.500 4-2.500 4-6.500 4-6.500-4-6.500-4z" fill="none" stroke="#fff" stroke-width="1.500"/><circle cx="10" cy="10" r="2" fill="#fff"/></svg>')}`;

const CSS = `
[data-mah-t^="l"]{outline:1px dashed #c47f17!important;outline-offset:1px!important}
img[data-mah-t^="p"]{all:initial!important;display:inline-block!important;width:20px!important;height:20px!important;cursor:help!important}
[data-mah-on]{outline:3px solid #2f6fed!important;outline-offset:2px!important}
a{cursor:default!important}`;

export interface MarkedOptions {
  /** Load pictures from the web. */
  images: boolean;
  /** Show the pixels and the counted links. */
  marks: boolean;
}

export function markedHtml(html: string, found: Trackers, { images, marks }: MarkedOptions): string {
  const edits: { start: number; end: number; text: string }[] = [];
  found.pixels.forEach((p, i) => {
    const text = p.tag.name === 'img' ? (marks ? `<img data-mah-t="p${i}" src="${EYE}" alt="Tracking pixel" title="${escapeAttr(`Tracking pixel: ${p.vendor || p.host}`)}">` : '') : html.slice(p.tag.start, p.tag.end).replace(/(?:https?:)?\/\/[^\s"')]+/gi, '');
    edits.push({ start: p.tag.start, end: p.tag.end, text });
  });
  if (marks)
    found.links.forEach((l, i) => {
      const tag = html.slice(l.tag.start, l.tag.end);
      edits.push({ start: l.tag.start, end: l.tag.end, text: tag.replace(/^<\w+/, (m) => `${m} data-mah-t="l${i}" title="${escapeAttr(l.to ? `Counted, then ${l.to}` : `Counted by ${l.vendor || l.host}`)}"`) });
    });
  // The page may not move on by itself, nor reach out through a <link>.
  tagsOf(html, 'meta|link|base').forEach((t) => {
    if (t.name === 'meta' ? /refresh|content-security/i.test(t.attrs['http-equiv'] || '') : t.name === 'base' || !/stylesheet/i.test(t.attrs.rel || '')) edits.push({ start: t.start, end: t.end, text: '' });
  });
  let out = html;
  edits.sort((a, b) => b.start - a.start).forEach((e) => (out = out.slice(0, e.start) + e.text + out.slice(e.end)));
  const policy = `default-src 'none'; img-src data: blob:${images ? ' https: http:' : ''}; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'`;
  // First of all, before anything the email could start with.
  const top = DOCTYPE.exec(out)?.[0] ?? '';
  return `${top}<meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="referrer" content="no-referrer"><style>${marks ? CSS : 'a{cursor:default!important}'}</style>${out.slice(top.length)}`;
}
