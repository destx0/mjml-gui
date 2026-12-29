/**
 * The email as it leaves the editor (download, copy, .vm, .eml, test sends):
 *
 *   headings: no lone last word (string-remove-widows)
 *   → unused CSS and class / id names removed (email-comb)
 *   → redundant tables and repeated styles removed (optimizeHtml.ts; off at first)
 *   → empty Outlook conditionals removed (regex-empty-conditional-comments)
 *   → minified (html-crush), unless the output mode is "readable"
 *
 * plus the plain-text part sent next to the HTML (string-strip-html).
 *
 * Template code passes through unchanged: template code is never
 * rewritten, and line breaks stay when the email has directives (`##` comments
 * run to the end of the line, `#else` needs a break before the next word).
 * The compiler's own output stays indented: the code view and preview show it.
 *
 * Its libraries are big, so the app loads this module when an email goes out:
 * `loadProduction()` in outputMode.ts. Import it directly only from a module
 * that is itself loaded on demand (Studio's tools worker, tests).
 */
import { comb } from 'email-comb';
import { crush } from 'html-crush';
import { removeWidows } from 'string-remove-widows';
import { emptyCondCommentRegex } from 'regex-empty-conditional-comments';
import { stripHtml } from 'string-strip-html';
import { OutputMode, hasTemplateLines, outputMode, templateRanges } from './outputMode';
import { isMarker } from './codeEditor/markers';
import { optimizeHtml } from './optimizeHtml';
import { appPreferences } from './settings/preferences';
import { VELOCITY_SYNTAX_RE } from './templating/velocity';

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
  // Section markers stay too: Studio has a tool of its own for them.
  const notes: string[] = [];
  const masked2 = masked.replace(/<!--(?!\[if|<!|>)[\s\S]*?-->/g, (c) => (VELOCITY_SYNTAX_RE.test(c) || isMarker(c) ? `${KEEP_NOTE}${notes.push(c) - 1}X` : c));

  // And the rest of the template code: `$a > 1` in a tag would lose a space.
  const code = maskCode(masked2);
  let res;
  try {
    res = comb(code.masked, {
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
  const whole = code.restore(res.result);
  if (whole === null) return none;
  const restored = whole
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

/** Where html-crush may start a new line by itself: only in the head, where a line break never shows. */
const HEAD_BREAKS = ['<html', '</html', '<head', '</head', '<meta', '<link', '<script', '</script', '<!DOCTYPE', '<style', '</style', '<title', '<body', '@media', '</body'];

/**
 * Lines no longer than `limit`, broken only where the break doesn't show: at
 * a space in the text, between a tag's attributes, after a `;` in a `style`
 * and after a CSS rule. A line break between two elements is a space to a
 * browser: it pushes columns that sit side by side as inline blocks (fluid
 * rows) onto two lines, and widens menus.
 */
export function wrapLines(html: string, limit: number): string {
  if (!limit || !html.split('\n').some((l) => l.length > limit)) return html;
  const code = templateRanges(html);
  let next = 0;
  let out = '';
  let from = 0;
  let lineStart = 0;
  /** The last place to break: `at` ends the line, `skip` characters (a space) go. */
  let spot: { at: number; skip: number } | null = null;
  let place: 'text' | 'tag' | 'css' | 'pre' | 'note' = 'text';
  let tag = '';
  let quote = '';
  let inStyle = false;
  let brackets = 0;
  const cut = () => {
    if (!spot) return;
    out += `${html.slice(from, spot.at)}\n`;
    from = lineStart = spot.at + spot.skip;
    spot = null;
  };
  for (let i = 0; i < html.length; i++) {
    while (next < code.length && code[next][1] <= i) next++;
    if (next < code.length && i >= code[next][0]) {
      i = code[next][1] - 1;
      continue;
    }
    const c = html[i];
    if (i - lineStart >= limit) cut();
    if (c === '\n') {
      lineStart = i + 1;
      spot = null;
      continue;
    }
    if (place === 'tag') {
      if (quote) {
        if (c === quote) quote = '';
        else if (inStyle && c === '(') brackets++;
        else if (inStyle && c === ')') brackets--;
        else if (inStyle && c === ';' && brackets <= 0 && !/&#?\w+$/.test(html.slice(Math.max(0, i - 10), i))) spot = { at: i + 1, skip: 0 };
      } else if (c === '"' || c === "'") {
        quote = c;
        brackets = 0;
        inStyle = /\sstyle\s*=\s*$/i.test(html.slice(Math.max(0, i - 12), i));
      } else if (c === ' ') spot = { at: i, skip: 1 };
      else if (c === '>') place = tag === 'style' ? 'css' : tag === 'pre' || tag === 'textarea' ? 'pre' : 'text';
    } else if (c === '<') {
      if (place === 'css' && !/^<\/style/i.test(html.slice(i, i + 7))) continue;
      if (place === 'pre' && !/^<\/(pre|textarea)/i.test(html.slice(i, i + 10))) continue;
      if (html.startsWith('<!--', i) && !/^<!--(\[if|<!)/i.test(html.slice(i, i + 8))) place = 'note';
      else if (/^<!--\[if|^<!--<!\[endif|^<!\[endif/i.test(html.slice(i, i + 12))) {
        // An Outlook conditional: its brackets stay whole, what's between them is markup.
        const end = html.indexOf('>', i);
        i = end < 0 ? html.length : html.startsWith('<!-->', end + 1) ? end + 5 : end;
        place = 'text';
      } else {
        place = 'tag';
        tag = (/^<([a-z][\w:-]*)/i.exec(html.slice(i, i + 24))?.[1] || '').toLowerCase();
      }
    } else if (place === 'note') {
      if (c === '>' && html.startsWith('--', i - 2)) place = 'text';
    } else if (place === 'css') {
      if (c === '}') spot = { at: i + 1, skip: 0 };
    } else if (place === 'text' && c === ' ') spot = { at: i, skip: 1 };
  }
  if (html.length - lineStart > limit) cut();
  return out + html.slice(from);
}

const KEEP_CODE = 'XMAHCODE';
const KEEP_SPACE = 'XMAHSPACEX';
/** Tags a space beside never shows: what they hold starts on its own line or in its own cell. */
const BLOCK_TAG = /^<\/?(?:html|head|body|title|meta|link|style|table|tbody|thead|tfoot|tr|td|th|div|p|h[1-6]|ul|ol|li|center|hr|br|[vow]:\w+)\b/i;

/**
 * The template code out of html-crush's and email-comb's way, as one word
 * each: they would take the indentation out of a condition over several
 * lines, and one of two spaces out of a text in quotes. `keepSpaces`:
 * Velocity drops the line break after a
 * directive, so where text goes on below one, the indentation there may be
 * the only space between two words: one space of it is kept.
 */
function maskCode(html: string, keepSpaces = false): { masked: string; restore: (out: string) => string | null } {
  const kept: string[] = [];
  const ranges = templateRanges(html);
  /** Is the text next to `ranges[i]` (over other code and spaces) a block's tag? */
  const blockBefore = (i: number): boolean => {
    for (; i >= 0; i--) {
      const text = html.slice(i ? ranges[i - 1][1] : 0, ranges[i][0]).trimEnd();
      if (text) return text.endsWith('>') && BLOCK_TAG.test(text.slice(text.lastIndexOf('<')));
    }
    return true;
  };
  const blockAfter = (i: number): boolean => {
    for (; i < ranges.length; i++) {
      const text = html.slice(ranges[i][1], ranges[i + 1]?.[0]).trimStart();
      if (text) return BLOCK_TAG.test(text);
    }
    return true;
  };
  let masked = '';
  let at = 0;
  ranges.forEach(([start, end], i) => {
    // A line's end that belongs to the code stays outside.
    const code = html.slice(start, end).trimEnd();
    masked += html.slice(at, start) + `${KEEP_CODE}${kept.push(code) - 1}X`;
    at = start + code.length;
    const gap = keepSpaces && code[0] === '#' ? /^[ \t]*\r?\n[ \t]+/.exec(html.slice(at)) : null;
    if (gap && !blockBefore(i) && !blockAfter(i)) {
      masked += gap[0].replace(/[ \t]+$/, '') + KEEP_SPACE;
      at += gap[0].length;
    }
  });
  masked += html.slice(at);
  return {
    masked,
    restore: (out) => {
      let back = 0;
      const text = out.replace(new RegExp(`${KEEP_CODE}(\\d+)X`, 'g'), (_m, i: string) => (back++, kept[Number(i)]));
      return back === kept.length ? text.replaceAll(KEEP_SPACE, ' ') : null;
    },
  };
}

/**
 * Indentation and line breaks out; lines stay under the length set in
 * Settings (500 characters; SMTP allows 998) without adding a space anywhere
 * it would show (`wrapLines`). With Velocity directives or comments, line
 * breaks stay, and template code is left as written. Comments stay (Outlook conditionals are comments).
 */
export function minifyHtml(html: string): string {
  if (!html) return html;
  const { exportLineBreaks, exportLineLimit } = appPreferences.get();
  const oneLine = exportLineBreaks && !hasTemplateLines(html);
  try {
    const { masked, restore } = maskCode(html, true);
    const crushed = crush(masked, {
      removeIndentations: true,
      removeLineBreaks: oneLine,
      removeHTMLComments: false,
      removeCSSComments: true,
      lineLengthLimit: 0,
      breakToTheLeftOf: HEAD_BREAKS,
    }).result;
    // `#333!important`: Word's own CSS reader may take it all for the colour.
    const out = restore(crushed.replace(/\sstyle=(?:"[^"]*"|'[^']*')/gi, (m) => m.replace(/(\S)!important/gi, '$1 !important')));
    // Some of it didn't come back: the email stays as it was.
    if (out === null) return html;
    return oneLine ? wrapLines(out, exportLineLimit) : out;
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
  const key = [mode, p.exportHeadingWidows, p.exportUnusedCss, p.exportOptimize, p.exportEmptyMso, p.exportLineBreaks, p.exportLineLimit, html].join('\u0000');
  const hit = cache.get(key);
  if (hit !== undefined) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  let out = p.exportHeadingWidows ? headingWidows(html) : html;
  if (p.exportUnusedCss) out = removeUnusedCss(out).html;
  if (p.exportOptimize) out = optimizeHtml(out);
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
