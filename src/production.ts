/**
 * The email as it leaves the editor (download, copy, .vm, .eml, test sends):
 *
 *   headings: no lone last word (string-remove-widows)
 *   → unused CSS and class / id names removed (email-comb)
 *   → empty Outlook conditionals removed (regex-empty-conditional-comments)
 *   → minified (html-crush), unless the output mode is "readable"
 *
 * plus the plain-text part sent next to the HTML (string-strip-html).
 *
 * Velocity and Marketo code passes through unchanged: template code is never
 * rewritten, and line breaks stay when the email has directives (`##` comments
 * run to the end of the line, `#else` needs a break before the next word).
 * The compiler's own output stays indented: the code view and preview show it.
 */
import { comb } from 'email-comb';
import { crush } from 'html-crush';
import { removeWidows } from 'string-remove-widows';
import { emptyCondCommentRegex } from 'regex-empty-conditional-comments';
import { stripHtml } from 'string-strip-html';
import { VELOCITY_SYNTAX_RE, lexVelocity } from './templating/velocity';
import { appPreferences } from './settings/preferences';

export type OutputMode = 'minified' | 'readable';

const MODE_KEY = 'mahmail.outputMode';

export function outputMode(): OutputMode {
  try {
    return globalThis.localStorage?.getItem(MODE_KEY) === 'readable' ? 'readable' : 'minified';
  } catch {
    return 'minified';
  }
}

export function setOutputMode(mode: OutputMode) {
  try {
    globalThis.localStorage?.setItem(MODE_KEY, mode);
  } catch {
    // in memory only: the next export uses the default
  }
}

/** Template code (Velocity directives, comments, references; Marketo tokens) as `[start, end]`. */
export function templateRanges(src: string): [number, number][] {
  if (!VELOCITY_SYNTAX_RE.test(src)) return [];
  return lexVelocity(src)
    .filter((t) => t.kind !== 'text')
    .map((t) => [t.start, t.end] as [number, number]);
}

/** Directives or comments: code whose meaning depends on line breaks. */
export function hasTemplateLines(src: string): boolean {
  if (!VELOCITY_SYNTAX_RE.test(src)) return false;
  return lexVelocity(src).some((t) => t.kind === 'directive' || t.kind === 'comment' || t.kind === 'literal');
}

/* ---------- headings: no lone last word ---------- */

/**
 * `&nbsp;` between the last two words of each heading (4+ words), so a
 * heading never ends on a word alone. Template code is skipped.
 */
export function headingWidows(html: string): string {
  return html.replace(/(<(h[1-6])\b[^>]*>)([\s\S]*?)(<\/\2\s*>)/gi, (whole, open: string, _tag: string, inner: string, close: string) => {
    if (!/\S\s+\S/.test(inner)) return whole;
    try {
      const res = removeWidows(inner, { ignore: 'all', convertEntities: true, tagRanges: templateRanges(inner) });
      return open + res.res + close;
    } catch {
      return whole;
    }
  });
}

/* ---------- unused CSS ---------- */

/**
 * Inbox hooks: selectors for markup the client adds (Outlook.com, Gmail,
 * Apple Mail, Yahoo), never in the email itself.
 */
export const CSS_WHITELIST = ['#outlook', '#outlook*', '.ExternalClass*', '#MessageViewBody*', '#body*', '.body', '.gmail*', '.yshortcuts*', '.ii*', '.a3s*', '.mso*'];

const ATTR_RE = /(\s)(class|id)(\s*=\s*)("([^"]*)"|'([^']*)')/gi;
const KEEP_ATTR = 'data-mah-keep';
/** Stand-in for a comment with template code, while email-comb runs. */
const KEEP_NOTE = 'XMAHNOTE';

export interface CombResult {
  html: string;
  /** Selectors removed from `<style>`. */
  removedCss: string[];
  /** Class and id names removed from the markup. */
  removedNames: string[];
}

/**
 * Remove CSS rules no element uses, and class / id names no rule uses.
 * Class or id attributes holding template code are left alone, and the
 * names written in them count as used. So do ids that `href="#…"` links
 * jump to. A `<style>` with template code skips the pass.
 */
export function removeUnusedCss(html: string): CombResult {
  const none: CombResult = { html, removedCss: [], removedNames: [] };
  if (!html || !/<style\b/i.test(html)) return none;
  const styles = html.match(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi) || [];
  if (styles.some((s) => VELOCITY_SYNTAX_RE.test(s.replace(/^<style\b[^>]*>/i, '')))) return none;

  const whitelist = new Set(CSS_WHITELIST);
  const kept: string[] = [];
  const masked = html.replace(ATTR_RE, (whole, space: string, name: string, _eq: string, _q: string, dq?: string, sq?: string) => {
    const value = dq ?? sq ?? '';
    if (!VELOCITY_SYNTAX_RE.test(value)) return whole;
    let plain = value;
    templateRanges(value)
      .reverse()
      .forEach(([a, b]) => (plain = plain.slice(0, a) + ' ' + plain.slice(b)));
    plain
      .split(/\s+/)
      .filter((w) => /^[A-Za-z_-][\w-]*$/.test(w))
      .forEach((w) => whitelist.add(`${name.toLowerCase() === 'id' ? '#' : '.'}${w}`));
    return `${space}${KEEP_ATTR}="${kept.push(whole.slice(space.length)) - 1}"`;
  });
  html.replace(/\bhref\s*=\s*["']#([A-Za-z_][\w-]*)["']/gi, (m, id: string) => (whitelist.add(`#${id}`), m));
  // HTML comments go, except those holding template code: Velocity runs
  // what's inside `<!-- #set(…) -->`, so taking one out changes the email.
  const notes: string[] = [];
  const masked2 = masked.replace(/<!--(?!\[if|<!|>)[\s\S]*?-->/g, (c) => (VELOCITY_SYNTAX_RE.test(c) ? `${KEEP_NOTE}${notes.push(c) - 1}X` : c));

  let res;
  try {
    res = comb(masked2, {
      whitelist: Array.from(whitelist),
      backend: [
        { heads: '${', tails: '}' },
        { heads: '$!{', tails: '}' },
        { heads: '{{', tails: '}}' },
      ],
      removeHTMLComments: true,
      removeCSSComments: true,
    });
  } catch {
    return none;
  }
  const restored = res.result
    .replace(new RegExp(`${KEEP_ATTR}="(\\d+)"`, 'g'), (_m, i: string) => kept[Number(i)])
    .replace(new RegExp(`${KEEP_NOTE}(\\d+)X`, 'g'), (_m, i: string) => notes[Number(i)]);
  // Something went missing (a masked attribute the pass dropped): ship the input instead.
  if (kept.length && (restored.match(new RegExp(KEEP_ATTR, 'g')) || []).length) return none;
  // A comment that didn't come back whole: leave the email as it was.
  if (notes.length && notes.some((n) => !restored.includes(n))) return none;
  return { html: restored, removedCss: res.deletedFromHead, removedNames: res.deletedFromBody };
}

/* ---------- minify ---------- */

/** Outlook conditionals with nothing inside (`<!--[if mso]><![endif]-->`). */
export const removeEmptyConditionals = (html: string) => html.replace(emptyCondCommentRegex(), '');

/**
 * Indentation and line breaks out; lines stay under the length set in
 * Settings (500 characters; SMTP allows 998). With Velocity directives or comments, line breaks stay.
 * Comments stay (Outlook conditionals are comments).
 */
export function minifyHtml(html: string): string {
  if (!html) return html;
  const { exportLineBreaks, exportLineLimit } = appPreferences.get();
  try {
    return crush(html, {
      removeIndentations: true,
      removeLineBreaks: exportLineBreaks && !hasTemplateLines(html),
      removeHTMLComments: false,
      removeCSSComments: true,
      lineLengthLimit: exportLineLimit,
    }).result;
  } catch {
    return html;
  }
}

/* ---------- the pipeline ---------- */

export interface ProductionOptions {
  /** Default: the stored output mode. */
  mode?: OutputMode;
}

/** Recent results: the Delivery panel and export checks re-run on the same HTML (~0.1–0.2 s each). */
const cache = new Map<string, string>();
const CACHE_MAX = 12;

/** The email as it's sent and exported. */
export function productionHtml(html: string, opts: ProductionOptions = {}): string {
  if (typeof html !== 'string' || !html.trim()) return html;
  const mode = opts.mode ?? outputMode();
  const p = appPreferences.get();
  const key = [mode, p.exportHeadingWidows, p.exportUnusedCss, p.exportEmptyMso, p.exportLineBreaks, p.exportLineLimit, html].join('\u0000');
  const hit = cache.get(key);
  if (hit !== undefined) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  let out = p.exportHeadingWidows ? headingWidows(html) : html;
  if (p.exportUnusedCss) out = removeUnusedCss(out).html;
  if (p.exportEmptyMso) out = removeEmptyConditionals(out);
  if (mode === 'minified') out = minifyHtml(out);
  cache.set(key, out);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
  return out;
}

/* ---------- plain text ---------- */

const BLOCK = new Set(['P', 'DIV', 'LI', 'TR', 'TABLE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'BLOCKQUOTE', 'HR', 'CENTER', 'SECTION', 'BR']);
const DROP = new Set(['HEAD', 'STYLE', 'SCRIPT', 'TITLE', 'NOSCRIPT', 'TEMPLATE', 'XML']);

const isHidden = (style: string | null) => !!style && /(?:^|;)\s*(?:display\s*:\s*none|mso-hide\s*:\s*all)/i.test(style);

/**
 * The plain-text part (`text/plain`) of an HTML email: what text-only
 * clients, watches and spam filters read. Hidden text (the preheader,
 * mobile-only copies) and Outlook-only markup are left out; links keep
 * their address in brackets after the text.
 */
export function plainText(html: string): string {
  if (!html || typeof DOMParser === 'undefined') return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const walk = (parent: Node) => {
    for (const node of Array.from(parent.childNodes)) {
      if (node.nodeType === 8) {
        parent.removeChild(node);
        continue;
      }
      if (node.nodeType !== 1) continue;
      const elem = node as Element;
      const name = elem.tagName.toUpperCase();
      if (DROP.has(name) || name.includes(':') || isHidden(elem.getAttribute('style'))) {
        parent.removeChild(elem);
        continue;
      }
      walk(elem);
      if (name === 'LI') elem.insertBefore(doc.createTextNode('• '), elem.firstChild);
      if (BLOCK.has(name)) parent.insertBefore(doc.createTextNode('\n'), elem.nextSibling);
    }
  };
  walk(doc.documentElement);
  const text = stripHtml(doc.body ? doc.body.innerHTML : '', {
    stripTogetherWithTheirContents: ['style', 'script', 'title', 'noscript', 'template', 'xml'],
    dumpLinkHrefsNearby: { enabled: true, putOnNewLine: false, wrapHeads: '(', wrapTails: ')' },
  }).result;
  return (
    text
      // Zero-width fillers and soft hyphens; non-breaking spaces as spaces.
      .replace(/[\u034f\u200b-\u200d\u2060\ufeff\u00ad]/g, '')
      .replace(/\u00a0/g, ' ')
      // "https://x.com (https://x.com)" → once.
      .replace(/(\S+) \(\1\)/g, '$1')
      .split('\n')
      .map((l) => l.replace(/[ \t]+/g, ' ').trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}
