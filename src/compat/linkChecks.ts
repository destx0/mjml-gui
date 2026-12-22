/**
 * Link and image checks on the source, for the code editors: each problem on
 * its line as you type, with the fix where it's obvious. Told from the text
 * alone; whether an address answers needs the network and isn't checked.
 * Rule ids are the Export checks' ("Rules" turns one off in both).
 *
 * Commented-out code is skipped, Outlook's conditional comments aren't.
 */
import type { Diagnostic } from '../codeEditor/diagnostics';
import { hasTemplate, hostOf, isBadContact, isBadWebAddress, isLocalHost, isRelative, isShortener, plainHref } from './hrefs';

export const LINK_SOURCE = 'Links & images';

const TAG = /<!--(?!\[if|<!|>)[\s\S]*?-->|<(style|script)\b[\s\S]*?<\/\1\s*>|<([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^"'<>])*)>/gi;
const ATTR = /(?:^|\s)([a-z][\w:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/gi;
const LINKS = new Set(['a', 'area', 'btn', 'v:roundrect', 'v:rect']);
const IMAGES: Record<string, string> = { img: 'src', 'v:fill': 'src', 'v:image': 'src', video: 'poster' };

interface Attr {
  value: string | null;
  /** Offsets of the value (of the name when it has none). */
  start: number;
  end: number;
}

function readAttrs(text: string, at: number): Map<string, Attr> {
  const out = new Map<string, Attr>();
  ATTR.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ATTR.exec(text))) {
    const value = m[2] ?? m[3] ?? null;
    const end = at + m.index + m[0].length - (value === null ? 0 : 1);
    const name = m[1].toLowerCase();
    out.has(name) || out.set(name, { value, start: end - (value ?? m[1]).length, end });
  }
  return out;
}

const decode = (v: string) => v.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const https = (value: string) => ({ title: 'Use https://', text: value.replace(/http:/i, 'https:') });

/** What is wrong with a link's address: rule, message, fix. */
function linkProblem(raw: string): { code: string; message: string; fix?: Diagnostic['fix'] } | null {
  const href = decode(raw).trim();
  const plain = plainHref(href);
  if (!href || /^(#|https?:\/\/)$/i.test(plain)) return { code: 'link-empty', message: 'Goes nowhere: no address' };
  if (/^#/.test(href)) return null;
  if (/^javascript:/i.test(plain)) return { code: 'link-script', message: 'Email clients never run javascript: links' };
  if (/^(mailto|tel):/i.test(plain)) return isBadContact(plain) ? { code: 'link-mailto', message: /^tel/i.test(plain) ? 'Not a phone number: starts no call' : 'Not an email address: opens no message' } : null;
  if (isBadWebAddress(plain)) return { code: 'link-syntax', message: 'Broken web address: no browser can open it' };
  if (/^https?:\/\//i.test(plain) && /\s/.test(plain))
    return {
      code: 'link-space',
      message: 'Space in the web address: some clients cut the link there',
      ...(hasTemplate(href) ? null : { fix: { title: 'Write spaces as %20', text: raw.trim().replace(/\s/g, '%20') } }),
    };
  if (isRelative(href, plain))
    return {
      code: 'link-local',
      message: 'Not a full address: links in an email need https://…',
      ...(/^www\./i.test(href) ? { fix: { title: 'Add https://', text: `https://${raw.trim()}` } } : null),
    };
  const host = hostOf(plain);
  if (isLocalHost(host)) return { code: 'link-local', message: 'Local or staging address: recipients can’t reach it' };
  if (isShortener(host)) return { code: 'link-shortener', message: 'Shortened link: spam filters distrust these' };
  if (/^http:/i.test(plain)) return { code: 'link-http', message: 'http:// link: browsers warn, spam filters score it down', fix: https(raw) };
  return null;
}

const HTTP_IMAGE = 'http:// image: some inboxes block it';

/** `isOff`: rules turned off in this project. */
export function linkDiagnostics(src: string, isOff: (rule: string) => boolean = () => false): Diagnostic[] {
  const out: Diagnostic[] = [];
  if (!src) return out;
  const add = (code: string, message: string, start: number, end: number, fix?: Diagnostic['fix']) =>
    isOff(code) || out.push({ severity: 'warning', message, start, end, source: LINK_SOURCE, code, ...(fix ? { fix } : null) });
  TAG.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TAG.exec(src))) {
    const tag = m[2]?.toLowerCase();
    if (!tag) continue;
    const image = IMAGES[tag];
    const isLink = LINKS.has(tag);
    const text = m[3];
    const insecure = /http:/i.test(text);
    if (!image && !isLink && !insecure) continue;
    const at = m.index + 1 + m[2].length;
    const attrs = readAttrs(text, at);
    if (isLink) {
      const href = attrs.get('href');
      const problem = href ? linkProblem(href.value ?? '') : tag === 'btn' ? linkProblem('') : null;
      // An empty value has no text to underline: the tag's name then.
      if (problem) href?.value ? add(problem.code, problem.message, href.start, href.end, problem.fix) : add(problem.code, problem.message, m.index, at);
    }
    for (const name of image ? [image, 'background'] : ['background']) {
      const a = attrs.get(name);
      a?.value && /^\s*http:/i.test(a.value) && add('image-http', HTTP_IMAGE, a.start, a.end, https(a.value));
    }
    const style = insecure ? attrs.get('style') : undefined;
    if (style?.value) {
      const url = /url\(\s*(?:&quot;|["'])?(http:[^"')\s]*)/i.exec(style.value);
      if (url) {
        const start = style.start + url.index + url[0].length - url[1].length;
        add('image-http', HTTP_IMAGE, start, start + url[1].length, https(url[1]));
      }
    }
    if (tag === 'img' && !attrs.has('alt')) {
      const pixel = ['width', 'height'].every((n) => attrs.has(n) && Number(attrs.get(n)!.value) <= 2);
      pixel || add('alt-missing', 'No alt text: say what it shows, or alt="" if it’s decorative', m.index, at, { title: 'Decorative: add alt=""', text: `${src.slice(m.index, at)} alt=""` });
    }
  }
  return out;
}
