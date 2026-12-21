/**
 * Quality checks of the compiled email (what inboxes get): accessibility,
 * links and deliverability. Everything runs offline on the HTML.
 *
 * Accessibility: text contrast (WCAG AA), heading order, file names as alt
 * text, vague link text, small text, small buttons, a missing title, the
 * preview text's length.
 * Links: malformed `mailto:` / `tel:`, local or staging hosts, relative
 * links, URL shorteners, link text naming another domain, `#anchor` links
 * with no target, `target="_blank"` without `rel`.
 * Deliverability: mostly images, nested Outlook background images.
 *
 * Each issue has a `rule` id: a project can turn rules off (see lintConfig.ts).
 */
import { MahElement, MahNode, getAttr, isElement } from '../mah/ast';
import { contrastRatio, toHex } from '../mah/color';
import { parseDecls } from '../mah/css';
import { parseMah } from '../mah/parse';

export type QualityLevel = 'warn' | 'info';

export interface QualityIssue {
  rule: string;
  level: QualityLevel;
  text: string;
  detail?: string;
}

/** Every built-in rule, for the rules list (id → what it checks). */
export const QUALITY_RULES: Record<string, { label: string; group: 'Accessibility' | 'Links' | 'Deliverability' }> = {
  contrast: { label: 'Text contrast below WCAG AA', group: 'Accessibility' },
  headings: { label: 'Heading order (skipped levels, several h1)', group: 'Accessibility' },
  'alt-filename': { label: 'File name used as alt text', group: 'Accessibility' },
  'vague-link': { label: 'Vague link text (“click here”)', group: 'Accessibility' },
  'small-text': { label: 'Text smaller than 14px', group: 'Accessibility' },
  'touch-target': { label: 'Buttons shorter than 44px', group: 'Accessibility' },
  title: { label: 'No title', group: 'Accessibility' },
  'preheader-length': { label: 'Preview text over 150 characters', group: 'Accessibility' },
  'link-mailto': { label: 'Malformed mailto: or tel: links', group: 'Links' },
  'link-local': { label: 'Local, staging or relative links', group: 'Links' },
  'link-shortener': { label: 'URL shorteners', group: 'Links' },
  'link-mismatch': { label: 'Link text names another domain', group: 'Links' },
  'link-anchor': { label: 'Anchor links with no target', group: 'Links' },
  'link-noopener': { label: 'New-tab links without rel="noopener"', group: 'Links' },
  'image-ratio': { label: 'Mostly images, little text', group: 'Deliverability' },
  'nested-vml': { label: 'Background images inside background images (Outlook)', group: 'Deliverability' },
};

/** Template code (Velocity, Marketo, merge tags) in a value. */
const TEMPLATE_CODE = /\$!?\{[^}]*\}|\$!?[a-z_][\w-]*(?:\.[a-z_][\w-]*(?:\([^)]*\))?)*|\{\{[\s\S]*?\}\}|%%[^%]*%%|\*\|[^|]*\|\*/gi;
const hasTemplate = (v: string) => /\$!?\{|\$!?[a-z_]|\{\{|%%|\*\|/i.test(v);

const ENTITY: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", zwnj: '', '#847': '', shy: '' };
const decode = (s: string) =>
  s.replace(/&(#?[a-z0-9]+);/gi, (m, e: string) => {
    if (ENTITY[e.toLowerCase()] !== undefined) return ENTITY[e.toLowerCase()];
    if (/^#x[0-9a-f]+$/i.test(e)) return String.fromCodePoint(parseInt(e.slice(2), 16));
    if (/^#\d+$/.test(e)) return String.fromCodePoint(Number(e.slice(1)));
    return m;
  });

const VAGUE = new Set(['click here', 'here', 'click', 'read more', 'more', 'learn more', 'link', 'this link', 'go', 'click this', 'find out more', 'more info', 'details']);
const SHORTENERS = /^(bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|buff\.ly|rebrand\.ly|cutt\.ly|shorturl\.at|tiny\.cc|rb\.gy|t\.ly|bl\.ink|s\.id)$/i;
const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)$|\.(local|test|internal|localhost|lan)$/i;
const STAGING_HOST = /^(staging|stage|stg|dev|test|uat|qa|preview|sandbox)[.-]|[.-](staging|stage|dev|uat|qa)\./i;

interface Ctx {
  color?: string;
  bg?: string;
  /** Under a background image: the colour behind the text isn't known. */
  image: boolean;
  size?: number;
  bold: boolean;
  hidden: boolean;
}

const textOf = (nodes: MahNode[]): string =>
  nodes.map((n) => (n.type === 'text' ? n.value : isElement(n) ? textOf(n.children) : '')).join('');

const visible = (s: string) => decode(s.replace(TEMPLATE_CODE, 'x')).replace(/(?:[\s\u00a0\u200b-\u200d]|\u034f)+/g, ' ').trim();

const hostOf = (href: string): string | undefined => /^[a-z][a-z0-9+.-]*:\/\/([^/?#:]+)/i.exec(href)?.[1]?.toLowerCase();

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export interface QualityOptions {
  /** Only these rules (default: all). */
  rules?: string[];
}

export function qualityIssues(html: string, _opts: QualityOptions = {}): QualityIssue[] {
  const issues: QualityIssue[] = [];
  if (!html) return issues;
  const { doc } = parseMah(html);
  const all: MahElement[] = [];
  const collect = (list: MahNode[]): void => list.forEach((n) => isElement(n) && (all.push(n), collect(n.children)));
  collect(doc.children);
  const body = all.find((n) => n.name === 'body');
  const ids = new Set(all.flatMap((n) => [getAttr(n, 'id'), n.name === 'a' ? getAttr(n, 'name') : undefined]).filter((v): v is string => !!v));

  /* ---------------- text: contrast, size, words ---------------- */
  const lowContrast = new Map<string, string>();
  const small = new Map<string, string>();
  let words = 0;
  const headings: number[] = [];
  const walk = (list: MahNode[], ctx: Ctx) => {
    for (const n of list) {
      if (n.type === 'text') {
        if (ctx.hidden) continue;
        const t = visible(n.value);
        if (!t) continue;
        words += t.split(/\s+/).filter((w) => /\w/.test(w)).length;
        const color = ctx.color ?? '#000000';
        const bg = ctx.bg ?? '#ffffff';
        const large = (ctx.size ?? 16) >= 24 || ((ctx.size ?? 16) >= 18.66 && ctx.bold);
        const ratio = ctx.image ? undefined : contrastRatio(color, bg);
        if (ratio !== undefined && ratio < (large ? 3 : 4.5)) {
          const key = `${toHex(color)} on ${toHex(bg)} (${ratio.toFixed(1)}:1)`;
          lowContrast.has(key) || lowContrast.set(key, t.slice(0, 40));
        }
        if (ctx.size !== undefined && ctx.size > 2 && ctx.size < 14) {
          const key = `${ctx.size}px`;
          small.has(key) || small.set(key, t.slice(0, 40));
        }
        continue;
      }
      if (!isElement(n)) continue;
      if (['head', 'style', 'title', 'script'].includes(n.name)) continue;
      const decls = parseDecls(getAttr(n, 'style') || '');
      const val = (p: string) => {
        for (let k = decls.length - 1; k >= 0; k--) if (decls[k].prop === p) return decls[k].value.trim();
        return undefined;
      };
      const next: Ctx = { ...ctx };
      const display = val('display');
      if (display === 'none' || val('mso-hide') === 'all' || val('max-height') === '0' || val('opacity') === '0') next.hidden = true;
      const color = val('color');
      if (color && !hasTemplate(color)) next.color = color;
      else if (color) next.color = undefined;
      const bgAttr = getAttr(n, 'bgcolor');
      const background = val('background-color') ?? val('background');
      if (background && /url\(/i.test(background)) next.image = true;
      if (val('background-image') && /url\(/i.test(val('background-image')!)) next.image = true;
      const plain = background && !/url\(/i.test(background) ? background.split(/\s+/).find((w) => toHex(w)) : undefined;
      if (plain || bgAttr) {
        next.bg = plain || bgAttr || next.bg;
        next.image = /url\(/i.test(background || '') || !!getAttr(n, 'background');
      } else if (getAttr(n, 'background')) next.image = true;
      const size = /^(\d+(?:\.\d+)?)px$/.exec(val('font-size') || '')?.[1];
      if (size) next.size = Number(size);
      const weight = val('font-weight');
      if (weight) next.bold = /bold|[6-9]00/.test(weight);
      if (/^h[1-6]$/.test(n.name)) {
        next.bold = next.bold || !weight;
        if (!next.hidden) headings.push(Number(n.name[1]));
      }
      if (n.name === 'strong' || n.name === 'b' || n.name === 'th') next.bold = true;
      if (n.name === 'img') continue;
      walk(n.children, next);
    }
  };
  if (body) {
    const bd = parseDecls(getAttr(body, 'style') || '');
    const bg = bd.reverse().find((d) => d.prop === 'background-color')?.value;
    walk(body.children, { bg, image: false, bold: false, hidden: false });
  }
  if (lowContrast.size) {
    const list = Array.from(lowContrast);
    issues.push({
      rule: 'contrast',
      level: 'warn',
      text: `${plural(list.length, 'colour pair')} below WCAG AA contrast`,
      detail: `Body text needs 4.5:1, large text 3:1, or readers with low vision (and anyone in sunlight) can't read it.\n${list
        .slice(0, 5)
        .map(([k, t]) => `${k}: “${t}”`)
        .join('\n')}`,
    });
  }
  if (small.size) {
    const list = Array.from(small);
    issues.push({
      rule: 'small-text',
      level: 'info',
      text: `Text at ${list.map(([k]) => k).join(', ')}`,
      detail: `Text under 14px is hard to read on phones, and iOS may enlarge it itself and break the layout.\n${list
        .slice(0, 4)
        .map(([k, t]) => `${k}: “${t}”`)
        .join('\n')}`,
    });
  }

  /* ---------------- headings ---------------- */
  const h1s = headings.filter((h) => h === 1).length;
  const skips: string[] = [];
  headings.forEach((h, i) => {
    const prev = i ? headings[i - 1] : undefined;
    if (prev !== undefined && h > prev + 1) skips.push(`h${prev} → h${h}`);
  });
  if (h1s > 1 || skips.length) {
    issues.push({
      rule: 'headings',
      level: 'info',
      text: h1s > 1 ? `${h1s} h1 headings` : `Heading level skipped (${skips[0]})`,
      detail: `Screen readers list an email's headings to navigate it: one h1, then h2, h3… without gaps.${skips.length ? `\n${skips.slice(0, 4).join(', ')}` : ''}`,
    });
  }

  /* ---------------- images ---------------- */
  const imgs = all.filter((n) => n.name === 'img' && !(Number(getAttr(n, 'width')) <= 2 && Number(getAttr(n, 'height')) <= 2));
  const fileAlts = imgs
    .map((n) => getAttr(n, 'alt') || '')
    .filter((alt) => /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(alt.trim()) || /^(img|image|dsc|pxl|photo|screenshot|untitled)[-_ ]?\d+/i.test(alt.trim()));
  fileAlts.length &&
    issues.push({
      rule: 'alt-filename',
      level: 'warn',
      text: `${plural(fileAlts.length, 'image')} with a file name as alt text`,
      detail: `Screen readers read it out, and inboxes that block images show it. Describe the image instead.\n${fileAlts.slice(0, 4).join(', ')}`,
    });
  if (imgs.length && words / imgs.length < 20) {
    issues.push({
      rule: 'image-ratio',
      level: words < 50 ? 'warn' : 'info',
      text: `Mostly images: ${plural(imgs.length, 'image')}, ${plural(words, 'word')}`,
      detail: 'Spam filters score image-heavy emails down, and inboxes that block images show next to nothing. Aim for at least 60% text.',
    });
  }

  /* ---------------- buttons ---------------- */
  const shortButtons = all.filter((n) => n.name === 'table' && /\bmah-btn\b/.test(getAttr(n, 'class') || '')).filter((t) => {
    let link: MahElement | undefined;
    const find = (list: MahNode[]): void => list.forEach((c) => isElement(c) && (c.name === 'a' && !link ? (link = c) : find(c.children)));
    find(t.children);
    if (!link) return false;
    const decls = parseDecls(getAttr(link, 'style') || '');
    const v = (p: string) => decls.filter((d) => d.prop === p).pop()?.value;
    const px = (s?: string) => (s && /^\d+(\.\d+)?(px)?$/.test(s.trim()) ? parseFloat(s) : undefined);
    const pad = (v('padding') || '').split(/\s+/);
    const top = px(v('padding-top')) ?? px(pad[0]) ?? 0;
    const bottom = px(v('padding-bottom')) ?? px(pad[2] ?? pad[0]) ?? 0;
    const fs = px(v('font-size')) ?? 16;
    const lhRaw = v('line-height');
    const lh = px(lhRaw?.endsWith('px') ? lhRaw : undefined) ?? (lhRaw && /^\d+(\.\d+)?$/.test(lhRaw) ? Number(lhRaw) * fs : fs * 1.2);
    return top + bottom + lh < 44;
  });
  shortButtons.length &&
    issues.push({
      rule: 'touch-target',
      level: 'info',
      text: `${plural(shortButtons.length, 'button')} shorter than 44px`,
      detail: 'Fingers need about 44px to hit a button reliably. Add top and bottom padding.',
    });

  /* ---------------- title, preview text ---------------- */
  const title = all.find((n) => n.name === 'title');
  if (!title || !visible(textOf(title.children))) {
    issues.push({ rule: 'title', level: 'info', text: 'No title', detail: 'Screen readers announce the title, and “View in browser” pages show it. Set it (or the preview text) in Design with nothing selected.' });
  }
  const pre = body?.children.find((c): c is MahElement => isElement(c) && c.name === 'div' && getAttr(c, 'aria-hidden') === 'true' && /display:none/.test(getAttr(c, 'style') || ''));
  if (pre) {
    const raw = textOf(pre.children).split('&#847;')[0];
    const len = decode(raw).trim().length;
    len > 150 &&
      issues.push({
        rule: 'preheader-length',
        level: 'info',
        text: `Preview text is ${len} characters`,
        detail: 'Inboxes show about 40–140 characters after the subject; the rest is cut. Put what matters first.',
      });
  }

  /* ---------------- links ---------------- */
  const links = all.filter((n) => (n.name === 'a' || n.name === 'area') && getAttr(n, 'href') !== undefined);
  const bad = { mailto: [] as string[], local: [] as string[], short: [] as string[], mismatch: [] as string[], anchor: [] as string[], noopener: 0, vague: [] as string[] };
  for (const a of links) {
    const href = decode(getAttr(a, 'href') || '').trim();
    const plain = href.replace(TEMPLATE_CODE, 'x');
    const text = visible(textOf(a.children));
    if (/^mailto:/i.test(plain)) {
      const addr = plain.slice(7).split('?')[0];
      if (!addr || /\s/.test(addr) || !addr.split(',').every((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(decodeURIComponent(x.trim())) || x.trim() === 'x')) bad.mailto.push(href);
    } else if (/^tel:/i.test(plain)) {
      const num = plain.slice(4);
      if (num !== 'x' && (/[a-wyz]/i.test(num) || (num.match(/\d/g) || []).length < 3)) bad.mailto.push(href);
    } else if (/^#/.test(href)) {
      const id = href.slice(1);
      if (id && !ids.has(id)) bad.anchor.push(href);
    } else if (!/^[a-z][a-z0-9+.-]*:/i.test(plain) && plain && plain !== 'x' && !hasTemplate(href.split(/[/?#]/)[0] || '')) {
      bad.local.push(href);
    } else {
      const host = hostOf(plain);
      if (host && !host.includes('x') && (LOCAL_HOST.test(host) || STAGING_HOST.test(host))) bad.local.push(href);
      else if (host && LOCAL_HOST.test(host)) bad.local.push(href);
      if (host && SHORTENERS.test(host)) bad.short.push(href);
      const shown = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:[/?#]\S*)?$/i.exec(text)?.[1]?.toLowerCase();
      if (shown && host && !hasTemplate(href) && shown.replace(/^www\./, '') !== host.replace(/^www\./, '') && !host.endsWith(`.${shown.replace(/^www\./, '')}`)) {
        bad.mismatch.push(`${text} → ${host}`);
      }
    }
    if (getAttr(a, 'target') === '_blank' && !/noopener|noreferrer/i.test(getAttr(a, 'rel') || '')) bad.noopener++;
    const hasImage = a.children.some((c) => isElement(c) && (c.name === 'img' || c.children.some((d) => isElement(d) && d.name === 'img')));
    if (!hasImage && VAGUE.has(text.toLowerCase().replace(/[.!…→>»]+$/, '').trim())) bad.vague.push(text);
  }
  bad.vague.length &&
    issues.push({
      rule: 'vague-link',
      level: 'info',
      text: `${plural(bad.vague.length, 'link')} with vague text`,
      detail: `Screen-reader users jump from link to link: “${Array.from(new Set(bad.vague)).slice(0, 3).join('”, “')}” says nothing about where it goes. Name the destination.`,
    });
  bad.mailto.length &&
    issues.push({ rule: 'link-mailto', level: 'warn', text: `${plural(bad.mailto.length, 'malformed mailto: or tel: link')}`, detail: `These don't open a new message or a call.\n${bad.mailto.slice(0, 3).join('\n')}` });
  bad.local.length &&
    issues.push({
      rule: 'link-local',
      level: 'warn',
      text: `${plural(bad.local.length, 'local, staging or relative link')}`,
      detail: `Recipients can't reach these: links in an email need a full public address (https://…).\n${bad.local.slice(0, 3).join('\n')}`,
    });
  bad.short.length &&
    issues.push({ rule: 'link-shortener', level: 'warn', text: `${plural(bad.short.length, 'shortened link')}`, detail: `Spam filters distrust URL shorteners (spammers hide behind them). Link to the page itself.\n${bad.short.slice(0, 3).join('\n')}` });
  bad.mismatch.length &&
    issues.push({
      rule: 'link-mismatch',
      level: 'warn',
      text: `${plural(bad.mismatch.length, 'link')} showing another domain`,
      detail: `Link text that names one site and goes to another looks like phishing to filters and readers.\n${bad.mismatch.slice(0, 3).join('\n')}`,
    });
  bad.anchor.length &&
    issues.push({ rule: 'link-anchor', level: 'warn', text: `${plural(bad.anchor.length, 'anchor link')} with no target`, detail: `No element has this id.\n${bad.anchor.slice(0, 4).join(', ')}` });
  bad.noopener &&
    issues.push({ rule: 'link-noopener', level: 'info', text: `${plural(bad.noopener, 'new-tab link')} without rel="noopener"`, detail: 'Webmail opens these in a tab that could reach back to the inbox page. Add rel="noopener".' });

  /* ---------------- Outlook ---------------- */
  let depth = 0;
  let nested = 0;
  html.replace(/<v:rect\b|<\/v:rect>/gi, (m) => {
    if (m.startsWith('</')) depth = Math.max(0, depth - 1);
    else if (++depth > 1) nested++;
    return m;
  });
  nested &&
    issues.push({
      rule: 'nested-vml',
      level: 'warn',
      text: `${plural(nested, 'background image')} inside another`,
      detail: 'Classic Outlook draws background images with VML, and VML shapes inside VML shapes come out broken. Keep one background image per stack.',
    });

  return issues;
}
