/**
 * Text pasted into a text block (from Word, Google Docs, a web page or
 * plain text) comes in clean: only bold, italic, links and line breaks
 * survive (no fonts, colors, classes or Docs wrappers), and the typography
 * is fixed by detergent: curly quotes and apostrophes, en dashes in ranges,
 * an ellipsis for "...", broken entities repaired, invisible characters out.
 * Template code is masked first, so it pastes exactly as typed.
 *
 * Loaded on demand (richText.ts, Studio's tools): detergent is big.
 */
import { det } from 'detergent';
import { isPasteableLink } from './core/safeUrl';
import { templateRanges } from './outputMode';
import { pref } from './settings/preferences';

const BREAK_TWICE = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'UL', 'OL', 'TABLE']);
const BREAK_ONCE = new Set(['DIV', 'LI', 'TR', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER']);
/** Block edges while walking (collapsed at the end); `<br>` is always a break. */
const BLOCK = '\u0001';
const PARA = '\u0002';
const LINE = '\u0003';
/** Between the cells of a table's row. */
const CELL = '\u0004';
const SKIP = new Set(['STYLE', 'SCRIPT', 'HEAD', 'TITLE', 'META', 'LINK', 'XML', 'TEMPLATE', 'NOSCRIPT']);

const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (s: string) => escapeText(s).replace(/"/g, '&quot;');

const isBold = (el: HTMLElement) => {
  const w = el.style?.fontWeight || '';
  if (/^(normal|lighter|[1-5]00)$/.test(w)) return false;
  return el.tagName === 'B' || el.tagName === 'STRONG' || w === 'bold' || w === 'bolder' || /^[6-9]00$/.test(w);
};
const isItalic = (el: HTMLElement) => el.tagName === 'I' || el.tagName === 'EM' || el.style?.fontStyle === 'italic';

/**
 * Pasted HTML reduced to text, `<b>`, `<i>`, `<a href>` and line breaks
 * (as `\n`). Bold and italic come from tags or inline styles (Docs writes
 * `font-weight:700` spans and a `font-weight:normal` `<b>` around everything).
 */
export function simplifyPastedHtml(html: string): string {
  if (typeof DOMParser === 'undefined') return escapeText(html.replace(/<\/t[dh]>/gi, ' ').replace(/<[^>]*>/g, ''));
  // Rows or cells without their table: a browser drops the tags, and with them where one ends.
  const loose = /<t[rdh]\b/i.test(html) && !/<table\b/i.test(html);
  const doc = new DOMParser().parseFromString(loose ? (/<tr\b/i.test(html) ? `<table>${html}</table>` : `<table><tr>${html}</tr></table>`) : html, 'text/html');
  const out = (node: Node, bold: boolean, italic: boolean): string => {
    if (node.nodeType === 3) {
      const text = escapeText((node.nodeValue || '').replace(/[\r\n\t ]+/g, ' '));
      if (!text) return '';
      return `${bold ? '<b>' : ''}${italic ? '<i>' : ''}${text}${italic ? '</i>' : ''}${bold ? '</b>' : ''}`;
    }
    if (node.nodeType !== 1) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();
    if (SKIP.has(tag) || tag.includes(':')) return '';
    if (tag === 'BR') return LINE;
    const b = el.style?.fontWeight ? isBold(el) : bold || isBold(el);
    const i = italic || isItalic(el);
    let inner = Array.from(el.childNodes)
      .map((c) => out(c, b, i))
      .join('');
    if (tag === 'LI') inner = `• ${inner.trim()}`;
    if (tag === 'A') {
      const href = el.getAttribute('href') || '';
      // eslint-disable-next-line no-control-regex -- browsers skip them in an address
      if (isPasteableLink(href)) inner = `<a href="${escapeAttr(href.trim().replace(/[\u0000-\u001f]/g, ''))}">${inner}</a>`;
    }
    /* eslint-disable no-control-regex -- the block-edge markers above */
    // A row is one line, its cells apart: paragraphs in a cell (Word has one in each) break only between them.
    if (tag === 'TD' || tag === 'TH') return `${inner.replace(/^[\s\u0001\u0002]+|[\s\u0001\u0002]+$/g, '')}${CELL}`;
    if (tag === 'TR') inner = inner.replace(/^[\s\u0004]+|[\s\u0004]+$/g, '');
    /* eslint-enable no-control-regex */
    if (BREAK_TWICE.has(tag)) return `${PARA}${inner.trim()}${PARA}`;
    if (BREAK_ONCE.has(tag)) return `${BLOCK}${inner.trim()}${BLOCK}`;
    return inner;
  };
  /* eslint-disable no-control-regex -- the block-edge markers above */
  return (
    out(doc.body || doc.documentElement, false, false)
      .replace(/<\/b><b>/g, '')
      .replace(/<\/i><i>/g, '')
      // Block edges in a row are one break: a blank line if a paragraph is among them.
      .replace(/^[\s\u0001\u0002]+|[\s\u0001\u0002]+$/g, '')
      .replace(/\s*[\u0001\u0002][\s\u0001\u0002]*/g, (m) => (m.includes(PARA) ? '\n\n' : '\n'))
      .replace(/\s*\u0003\s*/g, '\n')
      .replace(/\s*\u0004[\s\u0004]*/g, ' ')
  );
  /* eslint-enable no-control-regex */
}

/** Plain text as the same shape: escaped, line breaks as `\n`. */
const fromText = (text: string) =>
  escapeText(text.replace(/\r\n?/g, '\n'))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** Template code out of detergent's way: `XMAHTPL0X` stand-ins, put back after. */
function mask(src: string): { masked: string; restore: (s: string) => string } {
  const kept: string[] = [];
  let masked = '';
  let at = 0;
  for (const [a, b] of templateRanges(src)) {
    masked += src.slice(at, a) + `XMAHTPL${kept.push(src.slice(a, b)) - 1}X`;
    at = b;
  }
  masked += src.slice(at);
  // Escaped brackets too: detergent decodes them and then strips the "tag".
  masked = masked.replace(/&lt;|&gt;/g, (m) => `XMAHTPL${kept.push(m) - 1}X`);
  return { masked, restore: (s) => s.replace(/XMAHTPL(\d+)X/g, (m, i: string) => kept[Number(i)] ?? m) };
}

/**
 * The HTML to insert for a paste. `html` wins when the clipboard has it
 * (formatting kept), otherwise `text`.
 */
export function cleanPaste(input: { html?: string; text?: string }): string {
  const plain = pref('pasteStyle') === 'plain' && !!input.text;
  const shaped = !plain && input.html && /<[a-z!]/i.test(input.html) ? simplifyPastedHtml(input.html) : fromText(input.text || '');
  if (!shaped) return '';
  const { masked, restore } = mask(shaped);
  let res = masked;
  try {
    res = det(masked, {
      stripHtml: true,
      stripHtmlButIgnoreTags: ['b', 'i', 'a', 'br'],
      stripHtmlAddNewLine: [],
      replaceLineBreaks: true,
      removeLineBreaks: false,
      useXHTML: false,
      removeWidows: false,
      addMissingSpaces: false,
      convertEntities: true,
      dontEncodeNonLatin: true,
      convertApostrophes: true,
      convertDashes: true,
      convertDotsToEllipsis: true,
      fixBrokenEntities: true,
      eol: 'lf',
    }).res;
  } catch {
    res = masked.replace(/\n/g, '<br>');
  }
  return restore(res).replace(/\n/g, '');
}

/** detergent's switches a caller may set (Minify's Fix characters settings). */
export interface DetergentOverrides {
  convertDashes?: boolean;
  convertApostrophes?: boolean;
  convertDotsToEllipsis?: boolean;
  removeWidows?: boolean;
  fixBrokenEntities?: boolean;
  addMissingSpaces?: boolean;
  removeLineBreaks?: boolean;
  replaceLineBreaks?: boolean;
  useXHTML?: boolean;
  convertEntities?: boolean;
  dontEncodeNonLatin?: boolean;
}

/**
 * One run of an email's text (what sits between two tags) with detergent's
 * typography: curly quotes and apostrophes, en dashes in ranges, "..." as an
 * ellipsis, broken entities repaired, invisible characters out, special
 * characters as email-friendly entities. Template code is masked; the
 * run's leading and trailing whitespace is kept (it separates inline tags).
 */
/**
 * Characters or patterns detergent may rewrite on plain text runs (quotes,
 * dashes, ellipses, entities, parentheses like (c)/(tm), angle brackets,
 * multiple spaces, control or non-ASCII chars). Pure ASCII runs without any
 * of these pass through untouched, avoiding thousands of `det()` calls on
 * large 10k-line templates.
 */
const NEEDS_DETERGENT_RE = /[^\x20-\x7E]|['"`&;<>\\()-]|\.\.| {2}/;

export function detergeText(text: string, overrides: DetergentOverrides = {}): string {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!;
  if (!m[2]) return text;
  if (
    !overrides.removeWidows &&
    !overrides.addMissingSpaces &&
    !NEEDS_DETERGENT_RE.test(m[2])
  ) {
    return text;
  }
  // Entities already written stay as written: &nbsp; spacer cells and
  // &zwnj; / &#847; preheader padding are deliberate, not junk to strip.
  const ents: string[] = [];
  const core = m[2].replace(/\u00A0/g, '&nbsp;').replace(/&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);/gi, (e) => `XMAHENT${ents.push(e) - 1}X`);
  const { masked, restore } = mask(core);
  try {
    const res = det(masked, {
      stripHtml: false,
      replaceLineBreaks: false,
      removeLineBreaks: false,
      useXHTML: false,
      removeWidows: false,
      addMissingSpaces: false,
      convertEntities: true,
      dontEncodeNonLatin: false,
      convertApostrophes: true,
      convertDashes: true,
      convertDotsToEllipsis: true,
      fixBrokenEntities: true,
      eol: 'lf',
      ...overrides,
    }).res;
    return m[1] + restore(res).replace(/XMAHENT(\d+)X/g, (x, i: string) => ents[Number(i)] ?? x) + m[3];
  } catch {
    return text;
  }
}
