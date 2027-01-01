/**
 * Find the email-client features a .mah (or HTML) source uses, with their
 * positions: CSS in `<style>` and `style=""` (properties, values, units,
 * functions, at-rules, media features, selectors), HTML elements and
 * attributes, image formats, and the few layout-tag attributes the compiler
 * can't make work everywhere (border-radius, web fonts).
 *
 * Skipped: Outlook-only `<!--[if mso]>` blocks (Outlook-only by design),
 * comments, and the CSS the editor generates itself (responsive overrides,
 * text styles), which is built with the right fallbacks.
 *
 * Velocity is read around, not as CSS: `${x}` is part of a value, `#if(…)` /
 * `#end` only separate declarations and rules.
 *
 * Pattern matching, not a full parser: a hit means "this feature is used
 * here".
 */
import { CompatFeature, compatData, featureBySlug } from './data';

export interface CompatHit {
  slug: string;
  /** Offsets into the analyzed source. */
  start: number;
  end: number;
  /** What was found, e.g. `gap: 12px` or `<video>`. */
  evidence: string;
  /** Found on a layout tag's attribute (`<box>`, `<btn>`…: the compiler may already handle part of it). */
  onAttr?: boolean;
  /** In a project stylesheet, and only the look differs there (or an inlined base rule stands behind it). */
  soft?: boolean;
}

export interface AnalyzeOptions {
  /** Web font families the app embeds (their use is the @font-face feature). */
  webFonts?: string[];
  /**
   * The source is .mah: the compiler turns its layout tags into tables,
   * inlines local stylesheets and reads `<body>` settings, so those aren't
   * features the inbox ever sees.
   */
  mah?: boolean;
  /**
   * The source is a project stylesheet (`.css`) the .mah compiler
   * inlines: selectors it resolves itself aren't features the inbox sees.
   */
  stylesheet?: boolean;
}

/** .mah tags the compiler replaces (tables, divs), and `<body>` / `<html>` settings. */
const MAH_LOWERED = new Set(['box', 'row', 'col', 'btn', 'include', 'content', 'body', 'html', 'main', 'header', 'footer', 'article', 'aside', 'nav', 'figure', 'figcaption', 'hgroup', 'address']);
const BACKGROUNDS = new Set(['css-background-image', 'css-background-size', 'css-background-position', 'css-background-repeat', 'css-background-origin']);
/** Inline styles the compiler draws for classic Outlook too (VML): it says so itself where it can't (`mah/btn-square`). */
/** Custom properties and project files that are imported: the compiler writes both out. */
const WRITTEN_OUT = new Set(['css-variables', 'css-at-import']);
const COMPILED: Record<string, Set<string>> = { btn: new Set(['css-border-radius', ...WRITTEN_OUT]), box: new Set([...BACKGROUNDS, ...WRITTEN_OUT]), col: new Set([...BACKGROUNDS, ...WRITTEN_OUT]) };
/** `https://…`, `//…`: a stylesheet the inbox would fetch (the compiler keeps it). */
const REMOTE_URL = /^\s*(?:[a-z][a-z0-9+.-]*:)?\/\//i;

/** Markers of the CSS the editor generates (dark mode). */
const GENERATED_STYLE = /mahmail:presets|mahmail:dark/;

const TAG_MAP: Record<string, string | null> = {
  ul: 'html-lists',
  ol: 'html-lists',
  dl: 'html-lists',
  h1: 'html-h1-h6',
  h2: 'html-h1-h6',
  h3: 'html-h1-h6',
  h4: 'html-h1-h6',
  h5: 'html-h1-h6',
  h6: 'html-h1-h6',
  map: 'html-image-maps',
  area: 'html-image-maps',
  svg: 'html-svg',
};
const SEMANTIC = ['article', 'aside', 'details', 'figcaption', 'figure', 'footer', 'header', 'main', 'mark', 'nav', 'section', 'summary', 'time'];
/** Children of <svg> etc. aren't features of their own. */
const SVG_CHILD = /^(path|rect|circle|ellipse|line|polyline|polygon|g|defs|use|symbol|text|tspan|lineargradient|radialgradient|stop|clippath|mask|pattern|filter|fe\w+|title|desc|source|track|param|li|dt|dd|tbody|thead|tfoot|tr|td|th|col|colgroup|caption|option|optgroup)$/;

const ATTR_MAP: Record<string, string> = {
  align: 'html-align',
  valign: 'html-valign',
  background: 'html-background',
  cellpadding: 'html-cellpadding',
  cellspacing: 'html-cellspacing',
  dir: 'html-dir',
  lang: 'html-lang',
  hidden: 'html-hidden',
  required: 'html-required',
  role: 'html-role',
  target: 'html-target',
  loading: 'html-loading-attribute',
  srcset: 'html-srcset',
  sizes: 'html-srcset',
  popover: 'html-popover',
  inert: 'css-inert-attribute',
  command: 'html-command-attribute',
  commandfor: 'html-command-attribute',
  usemap: 'html-image-maps',
  'aria-describedby': 'html-aria-describedby',
  'aria-hidden': 'html-aria-hidden',
  'aria-label': 'html-aria-label',
  'aria-labelledby': 'html-aria-labelledby',
  'aria-live': 'html-aria-live',
};
const UNIT_MAP: Record<string, string> = {
  px: 'css-unit-px',
  em: 'css-unit-em',
  rem: 'css-unit-rem',
  '%': 'css-unit-percent',
  pt: 'css-unit-pt',
  vh: 'css-unit-vh',
  vw: 'css-unit-vw',
  vmin: 'css-unit-vmin',
  vmax: 'css-unit-vmax',
  ch: 'css-unit-ch',
  ex: 'css-unit-ex',
  cm: 'css-unit-cm',
  mm: 'css-unit-mm',
  in: 'css-unit-in',
  pc: 'css-unit-pc',
};
const FUNC_MAP: Record<string, string> = {
  calc: 'css-unit-calc',
  rgb: 'css-rgb',
  rgba: 'css-rgba',
  clamp: 'css-function-clamp',
  min: 'css-function-min',
  max: 'css-function-max',
  'light-dark': 'css-function-light-dark',
  'linear-gradient': 'css-linear-gradient',
  'radial-gradient': 'css-radial-gradient',
  'conic-gradient': 'css-conic-gradient',
  lch: 'css-modern-color',
  oklch: 'css-modern-color',
  lab: 'css-modern-color',
  oklab: 'css-modern-color',
  var: 'css-variables',
};
const IMG_EXT: Record<string, string> = {
  png: 'image-png',
  jpg: 'image-jpg',
  jpeg: 'image-jpg',
  gif: 'image-gif',
  webp: 'image-webp',
  avif: 'image-avif',
  svg: 'image-svg',
  bmp: 'image-bmp',
  tif: 'image-tiff',
  tiff: 'image-tiff',
  ico: 'image-ico',
  heic: 'image-heif',
  heif: 'image-heif',
  apng: 'image-apng',
  mp4: 'image-mp4',
};
const MEDIA_FEATURES: Record<string, string> = {
  'prefers-color-scheme': 'css-at-media-prefers-color-scheme',
  'prefers-reduced-motion': 'css-at-media-prefers-reduced-motion',
  orientation: 'css-at-media-orientation',
  hover: 'css-at-media-hover',
  'any-hover': 'css-at-media-hover',
  '-webkit-device-pixel-ratio': 'css-at-media-device-pixel-ratio',
  '-webkit-min-device-pixel-ratio': 'css-at-media-device-pixel-ratio',
};
const PREFIX_MAP: [string, string | null][] = [
  ['margin-inline-start', 'css-margin-inline-start-end'],
  ['margin-inline-end', 'css-margin-inline-start-end'],
  ['margin-block-start', 'css-margin-block-start-end'],
  ['margin-block-end', 'css-margin-block-start-end'],
  ['margin-inline', 'css-margin-inline-block'],
  ['margin-block', 'css-margin-inline-block'],
  ['padding-inline-start', 'css-padding-inline-start-end'],
  ['padding-inline-end', 'css-padding-inline-start-end'],
  ['padding-block-start', 'css-padding-block-start-end'],
  ['padding-block-end', 'css-padding-block-start-end'],
  ['padding-inline', 'css-padding-inline-block'],
  ['padding-block', 'css-padding-inline-block'],
  ['border-inline', 'css-border-inline-block'],
  ['border-block', 'css-border-inline-block'],
  ['border-top-left-radius', 'css-border-radius'],
  ['border-top-right-radius', 'css-border-radius'],
  ['border-bottom-left-radius', 'css-border-radius'],
  ['border-bottom-right-radius', 'css-border-radius'],
  ['border-start', 'css-border-radius-logical'],
  ['border-end', 'css-border-radius-logical'],
  ['border-image', 'css-border-image'],
  ['border-', 'css-border'],
  ['margin-', 'css-margin'],
  ['padding-', 'css-padding'],
  ['grid-template', 'css-grid-template'],
  ['scroll-snap', 'css-scroll-snap'],
  ['animation', 'css-animation'],
  ['transition', 'css-transition'],
  ['column-', 'css-column-layout-properties'],
  ['list-style', 'css-list-style'],
  ['text-decoration', 'css-text-decoration'],
  ['font-', null],
];
const DISPLAY_MAP: Record<string, string> = {
  flex: 'css-display-flex',
  'inline-flex': 'css-display-flex',
  grid: 'css-display-grid',
  'inline-grid': 'css-display-grid',
  none: 'css-display-none',
};

/* ------------------------------------------------------------------------ */
/* Name index: CSS property / tag / at-rule → feature slug                   */
/* ------------------------------------------------------------------------ */

let index: Map<string, string> | null = null;
let indexFor: CompatFeature[] | null = null;

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** CSS property, tag, attribute and at-rule names → feature slug. */
export function nameIndex(): Map<string, string> {
  const features = compatData()?.features || [];
  if (index && indexFor === features) return index;
  const idx = new Map<string, string>();
  const set = (k: string, v: string) => !idx.has(k) && idx.set(k, v);
  features.forEach((f) => {
    const t = norm(f.title);
    set(t, f.slug);
    set(f.slug, f.slug);
    const base = t.replace(/ (property|shorthand|element|attribute|unit|image format|css property)$/, '');
    set(base, f.slug);
    const tag = /^<(\w+)>( element)?$/.exec(t);
    tag && set(tag[1], f.slug);
    base.split(/,\s*|\s*&\s*/).forEach((part) => /^[a-z@:\-()]+$/.test(part) && set(part, f.slug));
  });
  const extra: Record<string, string> = {
    'flex-direction': 'css-flex-direction',
    'flex-wrap': 'css-flex-wrap',
    'column-gap': 'css-gap',
    'row-gap': 'css-gap',
    'grid-gap': 'css-gap',
    left: 'css-left-right-top-bottom',
    right: 'css-left-right-top-bottom',
    top: 'css-left-right-top-bottom',
    bottom: 'css-left-right-top-bottom',
    'column-count': 'css-column-count',
    columns: 'css-column-layout-properties',
    svg: 'html-svg',
    img: 'html-img',
  };
  Object.keys(extra).forEach((k) => idx.set(k, extra[k]));
  ['width', 'height', 'max-width', 'max-height', 'min-width', 'min-height'].forEach((p) => idx.set(p, `css-${p}`));
  SEMANTIC.forEach((tagName) => set(tagName, 'html-semantics'));
  index = idx;
  indexFor = features;
  return idx;
}

/** Feature for a loose name: a slug, `gap`, `<video>`, `@media`, `:hover`, `display:flex`. */
export function resolveName(name: string): string | undefined {
  const n = norm(name);
  if (featureBySlug(n)) return n;
  const idx = nameIndex();
  for (const key of [n, n.replace(/^<|>$/g, ''), n.replace(/;$/, ''), n.replace(/\s*:\s*/, ':')]) {
    const hit = idx.get(key);
    if (hit) return hit;
  }
  for (const pre of ['css-', 'html-', 'image-', 'css-at-', 'css-pseudo-class-', 'css-pseudo-element-', 'css-unit-']) {
    const cand = pre + n.replace(/^[<@:]+|>$/g, '').replace(/ /g, '-');
    if (featureBySlug(cand)) return cand;
  }
  const display = /^display\s*:\s*([\w-]+)$/.exec(n);
  if (display) return DISPLAY_MAP[display[1]] || 'css-display';
  return undefined;
}

/* ------------------------------------------------------------------------ */
/* Scanner                                                                   */
/* ------------------------------------------------------------------------ */

const blank = (s: string) => s.replace(/[^\n]/g, ' ');

/** Same length, comments and Outlook-only blocks blanked (offsets stay valid). */
function maskSource(src: string) {
  return src.replace(/<!--[\s\S]*?(?:-->|$)/g, blank);
}

class Collector {
  hits: CompatHit[] = [];
  /** Hits found now are `soft`. */
  soft = false;
  /** Features not worth a hit in the declarations read now. */
  skip?: Set<string>;
  add(slug: string | null | undefined, start: number, end: number, evidence: string, onAttr = false) {
    if (!slug || !featureBySlug(slug)) return;
    const hit: CompatHit = { slug, start, end, evidence: evidence.trim().slice(0, 80) };
    if (onAttr) hit.onAttr = true;
    if (this.soft) hit.soft = true;
    this.hits.push(hit);
  }
  /** In source order, the same feature at the same place once. */
  inOrder() {
    const sorted = this.hits.sort((a, b) => a.start - b.start || a.end - b.end);
    return sorted.filter((h, i) => {
      for (let k = i - 1; k >= 0 && sorted[k].start === h.start && sorted[k].end === h.end; k--) if (sorted[k].slug === h.slug) return false;
      return true;
    });
  }
}

/** Velocity directives, same length: `;` (they separate declarations and rules), then blanks. */
function maskDirectives(text: string) {
  if (!text.includes('#')) return text;
  const re = /#(?:\{(?:else|end|stop|break)\}|(?:else|end|stop|break)\b|\{?(?:if|elseif|foreach|set|parse|include|macro|define)\}?\s*\()/g;
  let out = '';
  let from = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    let end = re.lastIndex;
    if (m[0].endsWith('(')) {
      let quote = '';
      for (let depth = 1; end < text.length && depth; end++) {
        const c = text[end];
        if (quote) c === quote && (quote = '');
        else if (c === '"' || c === "'") quote = c;
        else if (c === '(') depth++;
        else if (c === ')') depth--;
      }
    }
    out += `${text.slice(from, m.index)};${blank(text.slice(m.index + 1, end))}`;
    from = re.lastIndex = end;
  }
  return out + text.slice(from);
}

interface CssVisitor {
  /** A declaration's offsets, and the selectors / at-rules it is in (outermost first). */
  decl?: (from: number, to: number, inside: string[]) => void;
  selector?: (from: number, to: number, inside: string[]) => void;
}

/**
 * Every declaration and selector of `css`, nested and still being
 * typed (an unclosed block) too. `;` in quotes and parentheses, and the
 * braces of `${x}` / `#{$x}`, are part of the value.
 */
function walkCss(css: string, visit: CssVisitor, inBlock = false) {
  const stack: string[] = inBlock ? [''] : [];
  let from = 0;
  let paren = 0;
  let quote = '';
  const decl = (to: number) => {
    stack.length && to > from && visit.decl?.(from, to, stack);
    from = to + 1;
    paren = 0;
  };
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote || c === '\n') quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(') paren++;
    else if (c === ')') paren = Math.max(0, paren - 1);
    else if (c === '{' && /(?:[$#]|\$!)$/.test(css.slice(Math.max(0, i - 2), i))) {
      const end = css.indexOf('}', i);
      if (end < 0) break;
      i = end;
    } else if (c === '{') {
      visit.selector?.(from, i, stack);
      stack.push(css.slice(from, i).trim());
      from = i + 1;
      paren = 0;
    } else if (c === '}') {
      decl(i);
      stack.pop();
    } else if (c === ';' && !paren) decl(i);
  }
  decl(css.length);
}

/**
 * What each declaration uses, by its text (offsets into it). Emails repeat the
 * same few hundred, and an edit changes one: the rest needn't be read again.
 */
const declarations = new Map<string, CompatHit[]>();
let declarationsFor: Map<string, string> | null = null;

/** One declaration (`color: red`), `at` = offset of `text` in the source. */
function scanDeclaration(text: string, at: number, out: Collector, idx: Map<string, string>) {
  if (declarationsFor !== idx || declarations.size > 5000) {
    declarations.clear();
    declarationsFor = idx;
  }
  let found = declarations.get(text);
  if (!found) {
    const own = new Collector();
    readDeclaration(text, 0, own, idx);
    declarations.set(text, (found = own.hits));
  }
  for (const h of found) if (!out.skip?.has(h.slug)) out.hits.push({ slug: h.slug, start: h.start + at, end: h.end + at, evidence: h.evidence, ...(out.soft ? { soft: true } : null) });
}

function readDeclaration(text: string, at: number, out: Collector, idx: Map<string, string>) {
  const m = /(-{0,2}[a-zA-Z][\w-]*)\s*:\s*([\s\S]*)/.exec(text);
  if (!m || text.slice(0, m.index).trim()) return;
  const prop = m[1].toLowerCase();
  const rawVal = m[2].replace(/\s+$/, '');
  const val = rawVal.toLowerCase();
  const propStart = at + m.index;
  const propEnd = propStart + m[1].length;
  const valStart = at + m.index + m[0].length - m[2].length;
  const valEnd = valStart + rawVal.length;
  const ev = `${m[1]}: ${rawVal}`;
  if (prop.startsWith('--')) {
    out.add('css-variables', propStart, propEnd, ev);
    return;
  }
  if (/!important/.test(val)) {
    const i = val.indexOf('!important');
    out.add('css-important', valStart + i, valStart + i + 10, '!important');
  }
  const bare = prop.replace(/^-(webkit|moz|ms|o)-/, '');
  if (bare === 'display') {
    const first = val.trim().split(/\s+/)[0];
    out.add(DISPLAY_MAP[first] || 'css-display', propStart, valEnd, ev);
  } else if (bare === 'flex-direction') {
    /column/.test(val) && out.add('css-flex-direction', propStart, valEnd, ev);
  } else if (bare === 'flex-wrap') {
    /wrap/.test(val) && out.add('css-flex-wrap', propStart, valEnd, ev);
  } else if (idx.get(bare)?.startsWith('css-')) {
    out.add(idx.get(bare), propStart, propEnd, ev);
  } else {
    const pre = PREFIX_MAP.find(([p]) => bare.startsWith(p));
    pre?.[1] && out.add(pre[1], propStart, propEnd, ev);
  }
  if (/background/.test(bare) && /url\(/.test(val)) {
    const i = val.indexOf('url(');
    out.add('css-background-image', valStart + i, valEnd, ev);
    const ext = /\.(\w{2,4})(?:[?#'")\s]|$)/.exec(val.slice(i));
    ext && IMG_EXT[ext[1]] && out.add(IMG_EXT[ext[1]], valStart + i, valEnd, ev);
  }
  let fm: RegExpExecArray | null;
  const fre = /([a-z-]+)\(/g;
  while ((fm = fre.exec(val))) FUNC_MAP[fm[1]] && out.add(FUNC_MAP[fm[1]], valStart + fm.index, valStart + fm.index + fm[1].length, ev);
  const ure = /(^|[^\w#.-])(-?\d*\.?\d+)(px|r?em|%|pt|vh|vw|vmin|vmax|ch|ex|cm|mm|in|pc)(?![\w-])/g;
  let um: RegExpExecArray | null;
  while ((um = ure.exec(val))) {
    const s = valStart + um.index + um[1].length;
    out.add(UNIT_MAP[um[3]], s, s + um[2].length + um[3].length, ev);
  }
  for (const [kw, slug] of [
    ['fit-content', 'css-intrinsic-size'],
    ['min-content', 'css-intrinsic-size'],
    ['max-content', 'css-intrinsic-size'],
    ['system-ui', 'css-sytem-ui'],
    ['ui-sans-serif', 'css-sytem-ui'],
    ['ui-serif', 'css-sytem-ui'],
    ['ui-monospace', 'css-sytem-ui'],
  ]) {
    const i = val.indexOf(kw);
    i >= 0 && out.add(slug, valStart + i, valStart + i + kw.length, ev);
  }
  const init = /\binitial\b/.exec(val);
  init && out.add('css-unit-initial', valStart + init.index, valStart + init.index + 7, ev);
}

/** A `style` attribute's declarations, `at` = offset of `text` in the source. */
function scanStyleAttr(text: string, at: number, out: Collector, idx: Map<string, string>) {
  const css = maskDirectives(text);
  walkCss(css, { decl: (from, to) => scanDeclaration(css.slice(from, to), at + from, out, idx) }, true);
}

/** Same length, comments and Velocity directives out of the way. */
const maskCss = (raw: string) => maskDirectives(raw.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, blank));

/** State or the client decides these: the compiler can't inline them (css.ts there). */
const KEPT_PSEUDO = /^(hover|focus|active|visited|link|focus-within|focus-visible|target|checked|any-link)$/;
/** In a project stylesheet the layout holds without these; only the look differs. */
const LOOK_ONLY = /^-?(?:webkit-)?(?:border-(?:\w+-)*radius|height)$/;
const isMedia = (prelude: string) => /^@media\b/i.test(prelude);

/** A stylesheet (`<style>`, or a project file: `linked`), `at` = offset of `css` in the source. */
function scanStylesheet(raw: string, at: number, out: Collector, idx: Map<string, string>, linked = false) {
  const css = maskCss(raw);
  let m: RegExpExecArray | null;
  const atRe = /@([\w-]+)/g;
  while ((m = atRe.exec(css))) if (!out.skip?.has(`css-at-${m[1].toLowerCase()}`)) out.add(`css-at-${m[1].toLowerCase()}`, at + m.index, at + m.index + m[0].length, m[0]);
  const mediaRe = /@media[^{]*/g;
  while ((m = mediaRe.exec(css))) {
    const q = m[0];
    Object.keys(MEDIA_FEATURES).forEach((feat) => {
      const fm = new RegExp(`\\(\\s*((?:min-|max-)?${feat.replace(/[-]/g, '\\-')})\\b`).exec(q);
      if (fm) {
        const s = at + m!.index + fm.index + fm[0].indexOf(fm[1]);
        out.add(MEDIA_FEATURES[feat], s, s + fm[1].length, q.trim());
      }
    });
  }
  // Selectors that aren't an at-rule or keyframe step.
  const selector = (from: number, to: number, inside: string[]) => {
    const sel = css.slice(from, to);
    const t = sel.trim();
    if (!t || t.startsWith('@') || /^(from|to|\d+%)(\s*,\s*(from|to|\d+%))*$/.test(t)) return;
    const base = at + from;
    // The compiler resolves a project stylesheet's selectors, except in @media.
    const resolved = linked && !inside.some(isMedia);
    let pm: RegExpExecArray | null;
    const pre = /(::?)([\w-]+)/g;
    while ((pm = pre.exec(sel))) {
      const name = pm[2].toLowerCase();
      const element = pm[1] === '::' || ['before', 'after', 'first-letter', 'first-line'].includes(name);
      if (resolved && !element && !KEPT_PSEUDO.test(name)) continue;
      out.add(`${element ? 'css-pseudo-element-' : 'css-pseudo-class-'}${name}`, base + pm.index, base + pm.index + pm[0].length, t);
    }
    if (resolved) return;
    const ops: [RegExp, string][] = [
      [/\[/, 'css-selector-attribute'],
      [/\S\s*(>)\s*\S/, 'css-selector-child'],
      [/\S\s*(\+)\s*\S/, 'css-selector-adjacent-sibling'],
      [/\S\s*(~)\s*\S/, 'css-selector-general-sibling'],
      [/\*/, 'css-selector-universal'],
      [/#[\w-]/, 'css-selector-id'],
    ];
    ops.forEach(([re, slug]) => {
      const om = re.exec(sel);
      if (!om) return;
      const i = om.index + (om[1] ? om[0].indexOf(om[1]) : 0);
      out.add(slug, base + i, base + i + 1, t);
    });
  };
  const decl = (from: number, to: number, inside: string[]) => {
    const text = css.slice(from, to);
    // In @media the inlined desktop rule stands behind it.
    out.soft = linked && (inside.some(isMedia) || LOOK_ONLY.test(text.split(':')[0].trim().toLowerCase()));
    scanDeclaration(text, at + from, out, idx);
    out.soft = false;
  };
  walkCss(css, { selector, decl });
}

/**
 * The editor's generated block: its own rules are skipped (every generated
 * declaration ends in `!important`), but declarations typed into it by hand
 * are checked like any other CSS.
 */
function scanHandWritten(raw: string, at: number, out: Collector, idx: Map<string, string>) {
  const css = maskCss(raw);
  walkCss(css, {
    decl: (from, to) => {
      const text = css.slice(from, to);
      if (text.trim() && !/!important\s*$/i.test(text)) scanDeclaration(text, at + from, out, idx);
    },
  });
}

const attrRe = /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;

interface Attr {
  name: string;
  value: string;
  /** Offset of the name / value in the source. */
  at: number;
  valueAt: number;
}

function attrsOf(text: string, at: number): Attr[] {
  const out: Attr[] = [];
  let m: RegExpExecArray | null;
  attrRe.lastIndex = 0;
  while ((m = attrRe.exec(text))) {
    const value = m[2] ?? m[3] ?? m[4] ?? '';
    const valueOffset = m[2] !== undefined || m[3] !== undefined ? m[0].length - value.length - 1 : m[0].length - value.length;
    out.push({ name: m[1].toLowerCase(), value, at: at + m.index, valueAt: at + m.index + valueOffset });
  }
  return out;
}

function imageFormats(value: string, valueAt: number, out: Collector, ev: string) {
  if (/^data:image/i.test(value)) {
    out.add('image-base64', valueAt, valueAt + Math.min(value.length, 20), ev);
    const fmt = /^data:image\/(\w+)/i.exec(value);
    fmt && out.add(IMG_EXT[fmt[1].toLowerCase()], valueAt, valueAt + fmt[0].length, ev);
    return;
  }
  let pos = 0;
  value.split(',').forEach((part) => {
    const url = part.trim().split(/\s+/)[0] || '';
    const ext = /\.(\w{2,4})(?:[?#]|$)/.exec(url);
    if (ext && IMG_EXT[ext[1].toLowerCase()]) {
      const s = valueAt + pos + part.indexOf(url);
      out.add(IMG_EXT[ext[1].toLowerCase()], s, s + url.length, ev);
    }
    pos += part.length + 1;
  });
}

/** Layout-tag attributes the compiler turns into CSS without an Outlook fallback. */
function scanLayoutAttrs(tag: string, attrs: Attr[], out: Collector, opts: AnalyzeOptions) {
  attrs.forEach((a) => {
    const end = a.valueAt + a.value.length;
    const ev = `${a.name}="${a.value}"`;
    if (/^border(-\w+)*-radius$/.test(a.name) && a.value && !/^0(px|%)?(\s+0(px|%)?)*$/.test(a.value.trim())) out.add('css-border-radius', a.at, end, ev, true);
    else if (a.name === 'font-family' && opts.webFonts?.length) {
      const first = a.value.split(',')[0].trim().replace(/^['"]|['"]$/g, '').toLowerCase();
      if (opts.webFonts.some((f) => f.toLowerCase() === first)) out.add('css-at-font-face', a.valueAt, end, `${first} (web font)`, true);
    } else if (['src', 'background-url', 'background', 'icon-unwrapped-url', 'icon-wrapped-url'].includes(a.name) && a.value) imageFormats(a.value, a.valueAt, out, ev);
    else if (a.name === 'href' && /^#./.test(a.value)) out.add('html-anchor-links', a.valueAt, end, ev, true);
  });
  void tag;
}

function scanHtmlTag(tag: string, nameAt: number, attrs: Attr[], out: Collector, idx: Map<string, string>) {
  const ev = `<${tag}>`;
  const nameEnd = nameAt + tag.length;
  if (tag in TAG_MAP) out.add(TAG_MAP[tag], nameAt, nameEnd, ev);
  else if (!SVG_CHILD.test(tag)) {
    const slug = idx.get(tag);
    slug?.startsWith('html-') && out.add(slug, nameAt, nameEnd, ev);
  }
  const attr = (n: string) => attrs.find((a) => a.name === n);
  if (tag === 'input') out.add(`html-input-${(attr('type')?.value || 'text').toLowerCase()}`, nameAt, nameEnd, `<input type="${attr('type')?.value || 'text'}">`);
  if (tag === 'button') out.add(`html-button-${(attr('type')?.value || 'submit').toLowerCase()}`, nameAt, nameEnd, `<button type="${attr('type')?.value || 'submit'}">`);
  if (tag === 'meta' && /^(color-scheme|supported-color-schemes)$/i.test(attr('name')?.value || '')) out.add('html-meta-color-scheme', nameAt, nameEnd, ev);
  attrs.forEach((a) => {
    const end = a.valueAt + a.value.length;
    const aev = `${a.name}="${a.value.slice(0, 30)}" on <${tag}>`;
    if (ATTR_MAP[a.name]) out.add(ATTR_MAP[a.name], a.at, a.at + a.name.length, aev);
    else if ((a.name === 'width' || a.name === 'height') && !/^(svg|rect|circle|path|video)$/.test(tag)) out.add(`html-${a.name}`, a.at, a.at + a.name.length, aev);
    if (['src', 'background', 'srcset'].includes(a.name) && !/^(video|audio|source|track|iframe|script)$/.test(tag)) imageFormats(a.value, a.valueAt, out, aev);
    if ((tag === 'a' || tag === 'area') && a.name === 'href') {
      if (/^#./.test(a.value.trim())) out.add('html-anchor-links', a.valueAt, end, aev);
    }
  });
}

/** Features used in a .mah / HTML source or a stylesheet, in source order. */
export function analyzeSource(src: string, opts: AnalyzeOptions = {}): CompatHit[] {
  const out = new Collector();
  if (!compatData() || !src) return out.hits;
  const idx = nameIndex();
  if (opts.stylesheet) {
    out.skip = WRITTEN_OUT;
    scanStylesheet(src, 0, out, idx, true);
    return out.inOrder();
  }
  const text = maskSource(src);
  const tagRe = /<([a-zA-Z][\w:-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(text))) {
    // A .mah component use (`<IconCard>`) is checked like `<include>`: it becomes the component's own tags.
    const tag = opts.mah && /^[A-Z](?=[A-Za-z0-9]*[a-z])[A-Za-z0-9]*$/.test(m[1]) ? 'include' : m[1].toLowerCase();
    const nameAt = m.index + 1;
    const attrsText = m[2] || '';
    const attrs = attrsOf(attrsText, m.index + 1 + m[1].length);
    // Stylesheets: <style> … close tag.
    if (tag === 'style') {
      const close = text.indexOf(`</${m[1]}`, tagRe.lastIndex);
      const end = close < 0 ? text.length : close;
      const css = src.slice(tagRe.lastIndex, end);
      if (!GENERATED_STYLE.test(css)) {
        scanHtmlTag(tag, nameAt, attrs, out, idx);
        out.skip = opts.mah ? WRITTEN_OUT : undefined;
        scanStylesheet(css, tagRe.lastIndex, out, idx);
        out.skip = undefined;
      } else {
        scanHandWritten(css, tagRe.lastIndex, out, idx);
      }
      tagRe.lastIndex = end;
      continue;
    }
    if (opts.mah && tag === 'link' && !REMOTE_URL.test(attrs.find((a) => a.name === 'href')?.value || '')) continue;
    if (opts.mah && MAH_LOWERED.has(tag)) scanLayoutAttrs(tag, attrs, out, opts);
    else scanHtmlTag(tag, nameAt, attrs, out, idx);
    // Inline styles anywhere.
    out.skip = opts.mah ? (COMPILED[tag] ?? WRITTEN_OUT) : undefined;
    attrs.forEach((a) => a.name === 'style' && a.value && scanStyleAttr(a.value, a.valueAt, out, idx));
    out.skip = undefined;
  }
  return out.inOrder();
}
