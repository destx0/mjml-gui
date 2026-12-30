/**
 * Quality checks of the compiled email (what inboxes get): accessibility,
 * links and deliverability. Everything runs offline on the HTML.
 *
 * Accessibility: text contrast (WCAG AA), heading order, file names as alt
 * text, vague link text, small text, small buttons, a missing title, the
 * preview text's length, the language, layout tables read out as data, links
 * with nothing in them to read.
 * Links: malformed `mailto:` / `tel:`, local or staging hosts, relative
 * links, URL shorteners, link text naming another domain, `#anchor` links
 * with no target, `target="_blank"` without `rel`.
 * Deliverability: mostly images, nested Outlook background images.
 *
 * Each issue has a `rule` id: a project can turn rules off (see lintConfig.ts).
 */
import { TEMPLATE_CODE, hasTemplate, hostOf, isBadContact, isBadWebAddress, isLocalHost, isRelative, isShortener, plainHref } from './hrefs';
import { MahDocument, MahElement, MahNode, getAttr, isElement } from '../mah/ast';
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
  lang: { label: 'No language, or only on <html>', group: 'Accessibility' },
  dir: { label: 'No text direction (dir)', group: 'Accessibility' },
  'layout-role': { label: 'Layout tables without role="presentation"', group: 'Accessibility' },
  'empty-link': { label: 'Links with nothing in them', group: 'Accessibility' },
  'image-link': { label: 'Linked images that say nothing', group: 'Accessibility' },
  'preheader-length': { label: 'Preview text over 150 characters', group: 'Accessibility' },
  'link-syntax': { label: 'Broken web addresses', group: 'Links' },
  'link-mailto': { label: 'Malformed mailto: or tel: links', group: 'Links' },
  'link-local': { label: 'Local, staging or relative links', group: 'Links' },
  'link-shortener': { label: 'URL shorteners', group: 'Links' },
  'link-mismatch': { label: 'Link text names another domain', group: 'Links' },
  'link-anchor': { label: 'Anchor links with no target', group: 'Links' },
  'link-noopener': { label: 'New-tab links without rel="noopener"', group: 'Links' },
  'image-http': { label: 'Plain http:// images', group: 'Deliverability' },
  'image-ratio': { label: 'Mostly images, little text', group: 'Deliverability' },
  'nested-vml': { label: 'Background images inside background images (Outlook)', group: 'Deliverability' },
};

const ENTITY: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", zwnj: '', '#847': '', shy: '' };
const decode = (s: string) =>
  s.replace(/&(#?[a-z0-9]+);/gi, (m, e: string) => {
    if (ENTITY[e.toLowerCase()] !== undefined) return ENTITY[e.toLowerCase()];
    if (/^#x[0-9a-f]+$/i.test(e)) return String.fromCodePoint(parseInt(e.slice(2), 16));
    if (/^#\d+$/.test(e)) return String.fromCodePoint(Number(e.slice(1)));
    return m;
  });

const VAGUE = new Set(['click here', 'here', 'click', 'read more', 'more', 'learn more', 'link', 'this link', 'go', 'click this', 'find out more', 'more info', 'details']);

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

/** Velocity that may bring something to read (`#parse(…)`, a macro), or Outlook's own markup. */
const holdsCode = (nodes: MahNode[]): boolean =>
  nodes.some((n) => (n.type === 'directive' ? !/^#(?:#|\*|\{?(?:if|else|elseif|end|set|foreach)\b)/.test(n.value.trim()) : n.type === 'comment' ? /^<!--\[if/i.test(n.value) : isElement(n) && holdsCode(n.children)));

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** One place with a problem: what's wrong there, in a line. */
export interface QualitySpot {
  rule: string;
  level: QualityLevel;
  text: string;
  /** The element it's about, and those around it (outermost first). */
  path: MahElement[];
}

export interface QualityOptions {
  /** Called for every single place (the issues group them). */
  onSpot?: (spot: QualitySpot) => void;
  /** The parsed document, when the caller has it (its styles inline). */
  doc?: MahDocument;
}

/** A colour that can't be told (from data, a gradient): nothing is compared with it. */
const UNKNOWN = '$';

export function qualityIssues(html: string, opts: QualityOptions = {}): QualityIssue[] {
  const issues: QualityIssue[] = [];
  if (!html) return issues;
  const doc = opts.doc ?? parseMah(html).doc;
  const parents = new Map<MahElement, MahElement>();
  const climb = (list: MahNode[], parent?: MahElement): void => list.forEach((n) => isElement(n) && (parent && parents.set(n, parent), climb(n.children, n)));
  opts.onSpot && climb(doc.children);
  const spot = (rule: string, level: QualityLevel, text: string, node: MahElement | undefined) => {
    if (!opts.onSpot || !node) return;
    const path: MahElement[] = [];
    for (let n: MahElement | undefined = node; n; n = parents.get(n)) path.unshift(n);
    opts.onSpot({ rule, level, text, path });
  };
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
  const headingEls: MahElement[] = [];
  const walk = (list: MahNode[], ctx: Ctx, holder?: MahElement) => {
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
          spot('contrast', 'warn', `Contrast ${ratio.toFixed(1)}:1, needs ${large ? 3 : 4.5}:1 (${toHex(color)} on ${toHex(bg)})`, holder);
          const key = `${toHex(color)} on ${toHex(bg)} (${ratio.toFixed(1)}:1)`;
          lowContrast.has(key) || lowContrast.set(key, t.slice(0, 40));
        }
        if (ctx.size !== undefined && ctx.size > 2 && ctx.size < 14) {
          spot('small-text', 'info', `${ctx.size}px text is hard to read on phones`, holder);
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
      if (color && !/^(inherit|unset|currentcolor)$/i.test(color)) next.color = hasTemplate(color) ? UNKNOWN : color;
      const bgAttr = getAttr(n, 'bgcolor');
      const background = val('background-color') ?? val('background');
      if (background && /url\(/i.test(background)) next.image = true;
      if (val('background-image') && /url\(/i.test(val('background-image')!)) next.image = true;
      const plain = background && !/url\(/i.test(background) ? background.split(/\s+/).find((w) => toHex(w)) : undefined;
      if (plain || bgAttr) {
        next.bg = plain || bgAttr || next.bg;
        next.image = /url\(/i.test(background || '') || !!getAttr(n, 'background');
      } else if (getAttr(n, 'background')) next.image = true;
      else if (background && !/^(transparent|none|inherit|initial|unset|0)\b/i.test(background)) next.image = true;
      if (n.name === 'td' && ctx.image && (getAttr(n, 'background') || /url\(/i.test(`${background || ''}${val('background-image') || ''}`)))
        spot('nested-vml', 'warn', 'Background image inside another: Outlook breaks it', n);
      const size = /^(\d+(?:\.\d+)?)px$/.exec(val('font-size') || '')?.[1];
      if (size) next.size = Number(size);
      // Grows to the email's phone text size there (`phone-text`).
      if (/\bmah-pt\d*\b/.test(getAttr(n, 'class') || '')) next.size = Math.max(next.size ?? 16, 16);
      const weight = val('font-weight');
      if (weight) next.bold = /bold|[6-9]00/.test(weight);
      if (/^h[1-6]$/.test(n.name)) {
        next.bold = next.bold || !weight;
        if (!next.hidden) headings.push(Number(n.name[1])), headingEls.push(n);
      }
      if (n.name === 'strong' || n.name === 'b' || n.name === 'th') next.bold = true;
      if (n.name === 'img') continue;
      walk(n.children, next, n);
    }
  };
  if (body) {
    const bd = parseDecls(getAttr(body, 'style') || '');
    const bg = bd.reverse().find((d) => d.prop === 'background-color')?.value;
    walk(body.children, { bg, image: false, bold: false, hidden: false }, body);
  } else if (opts.doc) walk(doc.children, { image: false, bold: false, hidden: false });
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
    if (prev !== undefined && h > prev + 1) {
      skips.push(`h${prev} → h${h}`);
      spot('headings', 'info', `Skips a heading level (h${prev} → h${h})`, headingEls[i]);
    }
    if (h === 1 && headings.indexOf(1) !== i) spot('headings', 'info', 'Another h1: screen readers expect one', headingEls[i]);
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
  const isFileAlt = (alt: string) => /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(alt.trim()) || /^(img|image|dsc|pxl|photo|screenshot|untitled)[-_ ]?\d+/i.test(alt.trim());
  const fileAlts = imgs.map((n) => getAttr(n, 'alt') || '').filter(isFileAlt);
  imgs.forEach((n) => isFileAlt(getAttr(n, 'alt') || '') && spot('alt-filename', 'warn', 'Alt text is a file name: say what the image shows', n));
  fileAlts.length &&
    issues.push({
      rule: 'alt-filename',
      level: 'warn',
      text: `${plural(fileAlts.length, 'image')} with a file name as alt text`,
      detail: `Screen readers read it out, and inboxes that block images show it. Describe the image instead.\n${fileAlts.slice(0, 4).join(', ')}`,
    });
  const httpImages = Array.from(new Set(all.filter((n) => n.name === 'img').map((n) => (getAttr(n, 'src') || '').trim()).filter((src) => /^http:/i.test(src))));
  httpImages.length &&
    issues.push({
      rule: 'image-http',
      level: 'warn',
      text: `${plural(httpImages.length, 'http:// image')}`,
      detail: `Some inboxes block images that aren't on https:// or warn about them.\n${httpImages.slice(0, 3).join('\n')}`,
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
  // Ours are tables; in hand-written HTML, a padded link shown as a block.
  const isHandButton = (n: MahElement) => {
    if (!opts.doc || n.name !== 'a') return false;
    const d = parseDecls(getAttr(n, 'style') || '');
    return d.some((x) => x.prop === 'display' && /block/.test(x.value)) && d.some((x) => /^padding(-top|-bottom)?$/.test(x.prop) && /[1-9]/.test(x.value));
  };
  const shortButtons = all.filter((n) => (n.name === 'table' && /\bmah-btn\b/.test(getAttr(n, 'class') || '')) || isHandButton(n)).filter((t) => {
    let link: MahElement | undefined = t.name === 'a' ? t : undefined;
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
    const tall = Math.round(top + bottom + lh);
    tall < 44 && spot('touch-target', 'info', `${tall}px tall: fingers need about 44px`, link);
    return tall < 44;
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

  /* ---------------- language, direction ---------------- */
  const page = all.find((n) => n.name === 'html') ?? body;
  if (page) {
    // Webmail shows the email inside its own page: what <html> and <body> say is lost there.
    const inside = (name: string) => all.some((n) => n !== body && n.name !== 'html' && !!getAttr(n, name));
    const lang = all.some((n) => (n.name === 'html' || n === body) && !!getAttr(n, 'lang'));
    if (!inside('lang')) {
      const text = lang ? 'Language only on <html> or <body>, which webmail drops' : 'No language: screen readers guess how to pronounce it';
      spot('lang', lang ? 'info' : 'warn', `${text}. Put lang="en" on the element inside <body>${lang ? ' too' : ' and on <html>'}`, page);
      issues.push({ rule: 'lang', level: lang ? 'info' : 'warn', text: lang ? 'Language only on <html> or <body>' : 'No language', detail: 'Screen readers pick their voice by it. Webmail drops <html> and <body>, so put lang="en" on the element inside <body> too.' });
    }
    if (!inside('dir')) {
      spot('dir', 'info', 'No direction inside <body>: put dir="ltr" (Arabic, Hebrew: "rtl") on the element inside it, or a right-to-left inbox turns the email round', page);
      issues.push({ rule: 'dir', level: 'info', text: 'No text direction', detail: 'An inbox in Arabic or Hebrew shows an email without dir="ltr" right to left. Put it on the element inside <body>.' });
    }
  }

  /* ---------------- layout tables ---------------- */
  const isData = (t: MahElement) => {
    const has = (list: MahNode[]): boolean => list.some((c) => isElement(c) && (c.name === 'th' || c.name === 'caption' || (c.name !== 'table' && has(c.children))));
    return !!getAttr(t, 'summary') || has(t.children);
  };
  const unsaid = all.filter((n) => n.name === 'table' && !getAttr(n, 'role') && !isData(n));
  if (unsaid.length) {
    const text = `${plural(unsaid.length, 'layout table')} without role="presentation"`;
    spot('layout-role', 'warn', `${text}${unsaid.length > 1 ? ', this one first' : ''}: screen readers announce rows and columns`, unsaid[0]);
    issues.push({ rule: 'layout-role', level: 'warn', text, detail: 'Screen readers read each one out as data (“table, 3 rows, 2 columns”). role="presentation" makes them read only what is in it. A table of real data needs <th> headings instead.' });
  }

  /* ---------------- links ---------------- */
  const links = all.filter((n) => (n.name === 'a' || n.name === 'area') && getAttr(n, 'href') !== undefined);
  const bad = { syntax: [] as string[], mailto: [] as string[], local: [] as string[], short: [] as string[], mismatch: [] as string[], anchor: [] as string[], noopener: 0, vague: [] as string[], empty: 0, image: 0 };
  for (const a of links) {
    const href = decode(getAttr(a, 'href') || '').trim();
    const plain = plainHref(href);
    const text = visible(textOf(a.children));
    if (/^(mailto|tel):/i.test(plain)) {
      isBadContact(plain) && bad.mailto.push(href);
    } else if (/^#/.test(href)) {
      const id = href.slice(1);
      if (id && !ids.has(id)) bad.anchor.push(href), spot('link-anchor', 'warn', `Nothing here has the id “${id}”`, a);
    } else if (isBadWebAddress(plain)) {
      bad.syntax.push(href);
    } else if (isRelative(href, plain)) {
      bad.local.push(href);
    } else {
      const host = hostOf(plain);
      isLocalHost(host) && bad.local.push(href);
      isShortener(host) && bad.short.push(href);
      const shown = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:[/?#]\S*)?$/i.exec(text)?.[1]?.toLowerCase();
      if (shown && host && !hasTemplate(href) && shown.replace(/^www\./, '') !== host.replace(/^www\./, '') && !host.endsWith(`.${shown.replace(/^www\./, '')}`)) {
        bad.mismatch.push(`${text} → ${host}`);
        spot('link-mismatch', 'warn', `Shows ${shown} but goes to ${host}: looks like phishing`, a);
      }
    }
    if (getAttr(a, 'target') === '_blank' && !/noopener|noreferrer/i.test(getAttr(a, 'rel') || '')) bad.noopener++;
    const said = text || getAttr(a, 'aria-label') || getAttr(a, 'title') || getAttr(a, 'aria-labelledby') || (a.name === 'area' && getAttr(a, 'alt'));
    if (!said && getAttr(a, 'aria-hidden') !== 'true' && !holdsCode(a.children)) {
      const pictures: MahElement[] = [];
      const look = (list: MahNode[]): void => list.forEach((c) => isElement(c) && (c.name === 'img' ? pictures.push(c) : look(c.children)));
      look(a.children);
      if (!pictures.length) bad.empty++, spot('empty-link', 'warn', 'A link with nothing in it: nobody can see it, and screen readers read out its address', a);
      // One with no alt at all is said on the image itself.
      else if (pictures.every((p) => getAttr(p, 'alt') !== undefined && !getAttr(p, 'alt')!.trim())) bad.image++, spot('image-link', 'warn', 'This image is a link, but its alt text is empty: say where it goes', a);
    }
    const hasImage = a.children.some((c) => isElement(c) && (c.name === 'img' || c.children.some((d) => isElement(d) && d.name === 'img')));
    if (!hasImage && VAGUE.has(text.toLowerCase().replace(/[.!…→>»]+$/, '').trim())) bad.vague.push(text), spot('vague-link', 'info', `“${text}” doesn’t say where it goes`, a);
  }
  bad.vague.length &&
    issues.push({
      rule: 'vague-link',
      level: 'info',
      text: `${plural(bad.vague.length, 'link')} with vague text`,
      detail: `Screen-reader users jump from link to link: “${Array.from(new Set(bad.vague)).slice(0, 3).join('”, “')}” says nothing about where it goes. Name the destination.`,
    });
  bad.empty &&
    issues.push({ rule: 'empty-link', level: 'warn', text: `${plural(bad.empty, 'link')} with nothing in ${bad.empty === 1 ? 'it' : 'them'}`, detail: 'Nobody can see them, but the Tab key stops there and screen readers read out the address. Remove them, or give them text.' });
  bad.image &&
    issues.push({ rule: 'image-link', level: 'warn', text: `${plural(bad.image, 'linked image')} with empty alt text`, detail: 'alt="" says “decoration”, but it is a link: screen readers read out its address. Say where it goes.' });
  bad.syntax.length &&
    issues.push({ rule: 'link-syntax', level: 'warn', text: `${plural(bad.syntax.length, 'broken web address', 'broken web addresses')}`, detail: `No browser can open these.\n${bad.syntax.slice(0, 3).join('\n')}` });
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
