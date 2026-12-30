/**
 * How an email watches its reader: pictures nobody sees that report each
 * opening, and links that go through a counter first. Where a link really
 * goes is read from its own address when it is written in there (in a
 * parameter, in base64, in the path); nothing is opened to find out.
 */
import { Tag, tagsOf, textAfter } from './tags';

export interface Pixel {
  tag: Tag;
  url: string;
  host: string;
  /** Who it reports to, when known. */
  vendor?: string;
  /** Why it counts: "1 × 1", "hidden", "a known open tracker". */
  why: string;
  /** What in its address names the reader. */
  names?: string;
}

export interface TrackedLink {
  tag: Tag;
  url: string;
  host: string;
  text: string;
  vendor?: string;
  /** Where it goes in the end; undefined when only the counter knows. */
  to?: string;
  names?: string;
  /** Put there by the reader's own mail security, not by the sender. */
  guard?: boolean;
}

export interface Trackers {
  pixels: Pixel[];
  links: TrackedLink[];
  /** Links to web pages in all. */
  linkCount: number;
  /** `utm_campaign=spring` and the like, with how many links carry it. */
  tags: { name: string; value: string; count: number }[];
  /** Web addresses the email loads by itself, by host. */
  hosts: { host: string; count: number }[];
}

/** Click counters: the host (and path) they are known by. */
const CLICK: [vendor: string, re: RegExp][] = [
  ['Mailchimp', /list-manage\d*\.com\/track\/click|mailchi\.mp\/.*\/click|mandrillapp\.com\/track\/click/i],
  ['Klaviyo', /klclick\d*\.com|trk\.klaviyomail\.com|klaviyo(?:mail)?\.com\/.*click|ctrk\./i],
  ['SendGrid', /\/ls\/click\?upn=|sendgrid\.net\/(?:wf|ls)\/click|\/wf\/click\?upn=/i],
  ['HubSpot', /hubspotlinks\w*\.com|hs-sites\.com\/.*\/e3t\/|\/e3t\/ctc\//i],
  ['Salesforce Marketing Cloud', /exct\.net|exacttarget\.com|sfmc-content\.com|^https?:\/\/click\.[^/]+\/\?qs=|\/\?qs=[0-9a-f]{40,}/i],
  ['Salesforce Pardot', /pardot\.com|\/e\/\d{5,}\/.*\/\w+\/\d+/i],
  ['Marketo', /mktoweb\.com|mkto-[\w-]+\.com|[?&]mkt_tok=.*(?:click|dc)|\/dc\/[\w-]{40,}/i],
  ['Campaign Monitor', /createsend\d*\.com\/t\/|cmail\d+\.com\/t\//i],
  ['Constant Contact', /rs6\.net\/tn\.jsp|constantcontact\.com\/.*click/i],
  ['Brevo', /sendibt\d*\.com|sendibm\d*\.com|sibautomation|\/mk\/cl\/f\//i],
  ['ActiveCampaign', /\/lt\.php\?|activehosted\.com|acemln[a-z]\.com|emlnk\d*\.com/i],
  ['Amazon SES', /awstrack\.me\/L\d+\//i],
  ['Mailgun', /mailgun\.(?:org|net)\/c\/|^https?:\/\/email\.[^/]+\/c\/eJ/i],
  ['Postmark', /pstmrk\.it\//i],
  ['Mailjet', /mjt\.lu\/|\/lnk\/[\w-]{12,}\//i],
  ['SparkPost', /spgo\.io|sparkpostmail\d*\.com\/f\/|\/f\/a\/[\w~-]+~~\//i],
  ['Customer.io', /customeriomail\.com|\/e\/c\/eyJ/i],
  ['Braze', /braze(?:email)?\.com|appboy\.com|^https?:\/\/[^/]+\/uni\/ls\/click/i],
  ['Iterable', /iterable\.com|links\.iterable|\/a\/click\?_t=/i],
  ['Substack', /substack\.com\/(?:redirect|c)\//i],
  ['beehiiv', /beehiiv\.com\/(?:ss\/)?c\/|link\.mail\.beehiiv\.com/i],
  ['MailerLite', /mlsend\d*\.com|mailerlite\.com\/.*click|clicks\.mlsend/i],
  ['Kit (ConvertKit)', /convertkit-mail\d*\.com|ck\.page\/.*click/i],
  ['Oracle Eloqua', /\/e\/er\?|eloqua\.com/i],
  ['Adobe Campaign', /\/r\/\?id=[ht]\w+,/i],
  ['LinkedIn', /linkedin\.com\/comm\//i],
  ['DoubleClick', /doubleclick\.net/i],
];

/** Rewritten by the company of the reader, to check links when they are clicked. */
const GUARD: [vendor: string, re: RegExp][] = [
  ['Microsoft Safe Links', /safelinks\.protection\.outlook\.com/i],
  ['Proofpoint URL Defense', /urldefense(?:\.proofpoint)?\.com|urldefense\.us/i],
  ['Mimecast', /protect[\w-]*\.mimecast\.com|url[\w-]*\.mimecastprotect\.com/i],
  ['Barracuda', /linkprotect\.cudasvc\.com/i],
  ['Cisco', /secure-web\.cisco\.com/i],
  ['Trend Micro', /urlsand\.|trendmicro\.com.*wis\/clicktime/i],
  ['Google', /^https?:\/\/(?:www\.)?google\.[a-z.]+\/url\?/i],
];

/** Open counters by address, whatever their size. */
const OPEN: [vendor: string, re: RegExp][] = [
  ['Mailchimp', /list-manage\d*\.com\/track\/open|mandrillapp\.com\/track\/open/i],
  ['SendGrid', /\/wf\/open\?upn=|\/open\?upn=/i],
  ['HubSpot', /\/e3t\/cto?\/|hubspot\w*\.com\/.*(?:open|__ptq)|track\.hubspot\.com/i],
  ['Klaviyo', /klaviyo(?:mail)?\.com\/.*open|klclick\d*\.com\/.*open|trk\.klaviyomail/i],
  ['Salesforce Marketing Cloud', /exct\.net\/open|\/open\.aspx\?/i],
  ['Litmus', /emltrk\.com/i],
  ['Email on Acid', /eoapxl\.com|eoa\.li/i],
  ['Campaign Monitor', /(?:createsend|cmail)\d*\.com\/t\/.*(?:\/o\.gif|-o-)/i],
  ['Constant Contact', /rs6\.net\/on\.jsp/i],
  ['Brevo', /sendib[tm]\d*\.com\/.*op|\/mk\/op\//i],
  ['ActiveCampaign', /\/lt\.php\?.*l=open|\/p_v\.php/i],
  ['Amazon SES', /awstrack\.me\/I\d+\//i],
  ['Mailgun', /mailgun\.(?:org|net)\/o\/|^https?:\/\/email\.[^/]+\/o\/eJ/i],
  ['Postmark', /pstmrk\.it\/open|pixel\.pstmrk/i],
  ['Mailjet', /mjt\.lu\/oo\/|\/oo\/[\w-]{12,}\//i],
  ['SparkPost', /\/q\/[\w~-]+~~\//i],
  ['Customer.io', /customeriomail\.com\/.*\/o\/|\/e\/o\/eyJ/i],
  ['Marketo', /\/trk\?t=/i],
  ['Substack', /substack\.com\/o\/|eotrx\.substackcdn\.com/i],
  ['beehiiv', /beehiiv\.com\/ss\/o\//i],
  ['Google Analytics', /google-analytics\.com\/(?:collect|__utm|g\/collect|mp)/i],
  ['Meta', /facebook\.com\/tr\b/i],
  ['Yesware', /t\.yesware\.com/i],
  ['Mixmax', /mixmax\.com\/api\/track/i],
  ['Streak', /mailfoogae\.appspot\.com/i],
  ['Superhuman', /r\.superhuman\.com/i],
  ['Movable Ink', /movable-?ink/i],
];

const match = (list: [string, RegExp][], url: string) => list.find(([, re]) => re.test(url))?.[0];
export const isWeb = (url: string) => /^(?:https?:)?\/\//i.test(url);
const full = (url: string) => (url.startsWith('//') ? `https:${url}` : url);
export function hostOf(url: string): string {
  try {
    return new URL(full(url)).hostname.toLowerCase();
  } catch {
    return /^(?:https?:)?\/\/([^/?#]+)/i.exec(url)?.[1].toLowerCase() ?? '';
  }
}

const percent = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
/** base64 (either alphabet) as text, when it is text. */
function fromBase64(s: string): string {
  const clean = s.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  if (clean.length < 12 || /[^A-Za-z0-9+/]/.test(clean)) return '';
  try {
    const bin = atob(clean.slice(0, clean.length - (clean.length % 4 === 1 ? 1 : 0)));
    return /^[\t\n\r\x20-\x7e]*$/.test(bin) ? bin : '';
  } catch {
    return '';
  }
}

const TARGET = /^(?:a|adurl|dest(?:ination)?|desturl|goto|href|l|link|out|p|q|r|redir(?:ect)?(?:_?ur[il])?|target|to|u|uri|url|x-url)$/i;

/** One step nearer to where a wrapped link goes, or undefined. */
function inside(url: string): string | undefined {
  // Proofpoint: v2 `u=https-3A__a.com_b`, v3 `/v3/__https://a.com__;`.
  if (/urldefense/i.test(url)) {
    const v3 = /\/v3\/__(.+?)__;/.exec(url);
    if (v3) return v3[1].replace(/\*(?:\*[A-Za-z0-9_-])?/g, '');
    const v2 = /[?&]u=([^&]+)/.exec(url);
    if (v2) return percent(v2[1].replace(/-/g, '%').replace(/_/g, '/'));
  }
  const cut = url.indexOf('?');
  const query = cut < 0 ? '' : url.slice(cut + 1).replace(/#.*$/, '');
  for (const pair of query.split(/&(?:amp;)?|;/)) {
    const eq = pair.indexOf('=');
    if (eq < 0) continue;
    const [name, raw] = [pair.slice(0, eq), pair.slice(eq + 1)];
    if (!TARGET.test(name)) continue;
    const value = percent(raw.replace(/\+/g, '%20'));
    if (/^https?:\/\//i.test(value)) return value;
    if (/^https?%3a/i.test(value)) return percent(value);
    const text = fromBase64(value);
    if (/^https?:\/\//i.test(text)) return text;
  }
  // In the path: percent-encoded (Amazon SES), as it is (Postmark), or a base64 piece (JSON or the address).
  const path = cut < 0 ? url : url.slice(0, cut);
  const rest = path.replace(/^(?:https?:)?\/\/[^/]+/i, '');
  const encoded = /\/(https?(?::|%3a)(?:%2f|\/){1,2}[^/]*)/i.exec(rest);
  if (encoded) {
    const value = percent(encoded[1]);
    // Written with its own slashes: all of what follows is it.
    return /%2f/i.test(encoded[1]) ? value : percent(rest.slice(rest.indexOf(encoded[1]))).replace(/^(https?:)\/(?!\/)/i, '$1//');
  }
  for (const piece of rest.split(/[/.]/)) {
    const text = fromBase64(piece);
    const found = /https?:\/\/[^\s"'\\]+/i.exec(text.replace(/\\\//g, '/'));
    if (found) return found[0];
  }
  return undefined;
}

/** Where a link goes once every wrapper around it is off; undefined when it says nothing. */
export function destination(url: string): string | undefined {
  let at: string | undefined;
  for (let i = 0; i < 6; i++) {
    const next = inside(at ?? url);
    if (!next || next === at || !hostOf(next).includes('.')) break;
    at = next;
  }
  return at;
}

/** What in an address tells who is reading. */
function namesReader(url: string, readers: string[]): string | undefined {
  const text = percent(percent(url)).toLowerCase();
  for (const r of readers) {
    if (!r) continue;
    if (text.includes(r.toLowerCase())) return 'your address';
  }
  for (const piece of url.split(/[/?&=.]/)) {
    const plain = fromBase64(percent(piece)).toLowerCase();
    if (plain && readers.some((r) => r && plain.includes(r.toLowerCase()))) return 'your address, in base64';
  }
  // A long code of its own: a hash, an ID, a sealed token.
  return url.replace(/^(?:https?:)?\/\/[^/]+/i, '').split(/[/?&=]/).some((p) => p.length >= 16 && /\d/.test(p) && /[a-z]/i.test(p) && /^[\w%.~+-]+$/.test(p) && !/\.(?:png|gif|jpe?g|webp)$/i.test(p)) ? 'a code of its own' : undefined;
}

const px = (v: string | undefined) => (v && /^\s*\d+(?:\.\d+)?(?:px)?\s*$/i.test(v) ? parseFloat(v) : undefined);
const SPACER = /(?:spacer|blank|clear|transparent|pixel_?trans|shim|1x1)[\w-]*\.(?:gif|png)$/i;

export function findTrackers(html: string, readers: string[]): Trackers {
  const images = tagsOf(html, 'img').filter((t) => isWeb(t.attrs.src || ''));
  const uses = new Map<string, number>();
  images.forEach((t) => uses.set(t.attrs.src, (uses.get(t.attrs.src) || 0) + 1));
  const pixels: Pixel[] = [];
  for (const tag of images) {
    const url = tag.attrs.src;
    const style = (tag.attrs.style || '').toLowerCase();
    const css = (p: string) => new RegExp(`(?:^|;)\\s*${p}\\s*:\\s*([^;!]+)`).exec(style)?.[1].trim();
    const w = px(css('width')) ?? px(tag.attrs.width);
    const h = px(css('height')) ?? px(tag.attrs.height);
    const vendor = match(OPEN, url);
    const tiny = w !== undefined && h !== undefined && w <= 2 && h <= 2;
    const hidden = css('display') === 'none' || css('visibility') === 'hidden' || css('opacity') === '0' || (w === 0 && h !== undefined) || (h === 0 && w !== undefined);
    // A spacer picture: the same for everyone, holding a cell open.
    const plain = url.split(/[?#]/)[0];
    const spacer = !vendor && !url.includes('?') && (SPACER.test(plain) || uses.get(url)! > 1);
    if (!vendor && (!(tiny || hidden) || spacer)) continue;
    const size = w !== undefined && h !== undefined ? `${w} × ${h}` : '';
    pixels.push({ tag, url, host: hostOf(url), ...(vendor ? { vendor } : {}), why: tiny ? size : hidden ? 'hidden' : 'a known open tracker', names: namesReader(url, readers) });
  }
  // Pictures in CSS that only a tracker would load (printing, forwarding).
  for (const m of html.matchAll(/url\(\s*["']?(https?:\/\/[^"')\s]+)/gi)) {
    const vendor = match(OPEN, m[1]);
    if (vendor && !pixels.some((p) => p.url === m[1])) pixels.push({ tag: { name: 'style', start: m.index, end: m.index + m[0].length, attrs: {} }, url: m[1], host: hostOf(m[1]), vendor, why: 'in the CSS: reports printing or forwarding', names: namesReader(m[1], readers) });
  }

  const anchors = tagsOf(html, 'a|area').filter((t) => /^(?:https?:)?\/\//i.test(t.attrs.href || ''));
  // One host taking most links, each with a long code and nothing readable: a counter under a name we don't know.
  const perHost = new Map<string, Set<string>>();
  anchors.forEach((t) => {
    const url = t.attrs.href;
    const path = url.replace(/^(?:https?:)?\/\/[^/]+/i, '');
    if (path.split(/[/?&=]/).some((p) => p.length >= 24 && /\d/.test(p) && /^[\w%.~+-]+$/.test(p) && (p.match(/-/g) || []).length < 3)) perHost.set(hostOf(url), (perHost.get(hostOf(url)) ?? new Set()).add(url));
  });
  const links: TrackedLink[] = [];
  const tags = new Map<string, { name: string; value: string; count: number }>();
  for (const tag of anchors) {
    const url = tag.attrs.href;
    const host = hostOf(url);
    const guard = match(GUARD, url);
    const vendor = guard ?? match(CLICK, url);
    const to = destination(url);
    const elsewhere = !!to && hostOf(to) !== host;
    const many = (perHost.get(host)?.size ?? 0) >= 3 && perHost.get(host)!.has(url) && perHost.get(host)!.size >= anchors.length / 3;
    const seen = new URLSearchParams((to ?? url).split('#')[0].split('?')[1] || '');
    seen.forEach((value, name) => {
      if (!/^(?:utm_\w+|mc_[ce]id|_hsenc|_hsmi|mkt_tok|gclid|fbclid|_ke|_kx|trk\w*|vero_\w+|sc_cid|cmpid|cid)$/i.test(name)) return;
      const key = `${name}=${value}`;
      const t = tags.get(key) ?? { name, value, count: 0 };
      t.count++;
      tags.set(key, t);
    });
    if (vendor || elsewhere || many) links.push({ tag, url, host, text: textAfter(html, tag), ...(vendor ? { vendor } : {}), ...(to ? { to } : {}), ...(guard ? { guard: true } : {}), names: namesReader(url, readers) });
  }
  const hosts = new Map<string, number>();
  images.forEach((t) => hosts.set(hostOf(t.attrs.src), (hosts.get(hostOf(t.attrs.src)) || 0) + 1));
  return {
    pixels,
    links,
    linkCount: anchors.length,
    tags: Array.from(tags.values()).sort((a, b) => b.count - a.count),
    hosts: Array.from(hosts, ([host, count]) => ({ host, count })).sort((a, b) => b.count - a.count),
  };
}

export interface Cleaned {
  html: string;
  pixels: number;
  /** Links that go straight to their page now. */
  freed: number;
  /** Links whose counter keeps to itself where they go. */
  kept: number;
}

/** The email without its trackers: pixels out, links straight to where they go. */
export function withoutTrackers(html: string, found: Trackers): Cleaned {
  const edits: { start: number; end: number; text: string }[] = [];
  found.pixels.forEach((p) => edits.push({ start: p.tag.start, end: p.tag.end, text: p.tag.name === 'style' ? html.slice(p.tag.start, p.tag.end).replace(/(?:https?:)?\/\/[^\s"')]+/i, '') : '' }));
  let kept = 0;
  for (const l of found.links) {
    if (!l.to) {
      kept++;
      continue;
    }
    const tag = html.slice(l.tag.start, l.tag.end).replace(/(\shref\s*=\s*)(?:"[^"]*"|'[^']*'|[^\s>]+)/i, (_, a: string) => `${a}"${l.to!.replace(/&/g, '&amp;').replace(/"/g, '%22')}"`);
    edits.push({ start: l.tag.start, end: l.tag.end, text: tag });
  }
  let out = '';
  let from = 0;
  edits.sort((a, b) => a.start - b.start).forEach((e) => {
    if (e.start < from) return;
    out += html.slice(from, e.start) + e.text;
    from = e.end;
  });
  out += html.slice(from);
  // Gmail's copy of a picture, with the sender's own address after the #.
  out = out.replace(/https:\/\/[\w-]+\.googleusercontent\.com\/[^"'\s>)]*?#(https?:\/\/[^"'\s>)]+)/gi, '$1');
  return { html: out, pixels: found.pixels.length, freed: found.links.length - kept, kept };
}
