/**
 * The Email checker's tools, run in this order on an uploaded email:
 *
 *   Fix characters → No lone last word → Inline CSS → Remove unused CSS → Minify
 *
 * Fix characters repairs broken and not-email-friendly entities (the code
 * view's entity checks) and writes every non-ASCII character as a numeric
 * entity, so a wrong or missing charset can't garble quotes, dashes or emoji.
 *
 * Inline CSS reuses the .mah compiler's inliner (css-select over the parsed
 * tree): `<style>` rules that can be inlined move into `style=""`; media
 * queries, `:hover` and other selectors that can't stay in `<style>`.
 * The other two are production.ts's passes, so the page and the editor's
 * export clean up the same way. Velocity and Marketo code is never rewritten.
 */
import { MahElement, MahNode, getAttr } from '../mah/ast';
import { inlineCss, parseCss, printCss } from '../mah/css';
import { printMah } from '../mah/format';
import { parseMah } from '../mah/parse';
import { VELOCITY_SYNTAX_RE } from '../templating/velocity';
import { headingWidows, minifyHtml, removeEmptyConditionals, removeUnusedCss, templateRanges } from '../production';
import { fixEntities } from '../codeEditor/entities';
import { DetergentOverrides, detergeText } from '../pasteClean';

export type ToolId = 'chars' | 'widows' | 'inline' | 'unused' | 'minify';

export interface ToolInfo {
  id: ToolId;
  label: string;
  title: string;
}

export const TOOLS: readonly ToolInfo[] = [
  {
    id: 'chars',
    label: 'Fix characters',
    title: 'Repair broken entities (&nbsp without “;”, &Nbsp), swap entities some inboxes don’t know for numeric ones, write quotes, dashes, accents and emoji as &#x…; so no charset can garble them, and drop invisible control characters. Velocity, <style> and <script> are left as written.',
  },
  {
    id: 'widows',
    label: 'No lone last word',
    title: 'Join the last two words of each heading with &nbsp; so a heading never ends with one word alone on its last line.',
  },
  {
    id: 'inline',
    label: 'Inline CSS',
    title: 'Copy <style> rules into each element’s style="" (for clients that drop <style>). Media queries and :hover stay in <style>.',
  },
  {
    id: 'unused',
    label: 'Remove unused CSS',
    title: 'Remove CSS rules no element uses, and class / id names no rule uses. Velocity in class="" is kept as written.',
  },
  {
    id: 'minify',
    label: 'Minify',
    title: 'Remove indentation and line breaks (kept around Velocity directives). Gmail clips emails over 102 KB.',
  },
];

export type ToolState = Record<ToolId, boolean>;

/**
 * Fix characters' settings (detergent's options, as Minify shows them). The
 * defaults are what Fix characters has always done.
 */
export interface CharOptions {
  dashes: boolean;
  apostrophes: boolean;
  ellipsis: boolean;
  widows: boolean;
  fixEntities: boolean;
  missingSpaces: boolean;
  removeLineBreaks: boolean;
  replaceLineBreaks: boolean;
  xhtml: boolean;
  encode: boolean;
  exceptNonLatin: boolean;
}
export type CharOptionId = keyof CharOptions;

export const DEFAULT_CHARS: CharOptions = {
  dashes: true,
  apostrophes: true,
  ellipsis: true,
  widows: false,
  fixEntities: true,
  missingSpaces: false,
  removeLineBreaks: false,
  replaceLineBreaks: false,
  xhtml: false,
  encode: true,
  exceptNonLatin: false,
};

export interface CharOptionInfo {
  id: CharOptionId;
  label: string;
  title: string;
  /** Shown under this one, and only does something while it's on. */
  under?: CharOptionId;
  /** Does nothing while this one is on. */
  overridden?: CharOptionId;
}

/** In groups, in the order shown. */
export const CHAR_GROUPS: readonly { label: string; items: readonly CharOptionInfo[] }[] = [
  {
    label: 'Typography',
    items: [
      { id: 'dashes', label: 'Dashes', title: 'Hyphens between numbers become en dashes (1–5), spaced hyphens become em dashes ( — ).' },
      { id: 'apostrophes', label: 'Apostrophes', title: 'Straight quotes and apostrophes become curly ones: “quoted”, it’s.' },
      { id: 'ellipsis', label: 'Ellipsis', title: 'Three dots become one ellipsis character (…).' },
      { id: 'widows', label: 'Widow words', title: 'Join the last two words of every paragraph with &nbsp; (No lone last word does it for headings only).' },
    ],
  },
  {
    label: 'Against errors',
    items: [
      { id: 'fixEntities', label: 'Fix broken entities', title: 'Repair entities missing their “;” or written in the wrong case (&nbsp, &Nbsp) and swap ones some inboxes don’t know for numeric ones.' },
      { id: 'missingSpaces', label: 'Add missing spaces', title: 'Add the space missing after a full stop or comma between words (“end.Next” → “end. Next”).' },
    ],
  },
  {
    label: 'Line breaks',
    items: [
      { id: 'removeLineBreaks', label: 'Remove them', title: 'Line breaks inside text become spaces. Breaks between tags are Minify’s to remove.' },
      { id: 'replaceLineBreaks', label: 'Replace with <br>', title: 'Line breaks inside text become <br> tags, so the text breaks where the source does.', overridden: 'removeLineBreaks' },
      { id: 'xhtml', label: 'Use XHTML', title: 'Write those as <br/> instead of <br>.', under: 'replaceLineBreaks' },
    ],
  },
  {
    label: 'Encoding',
    items: [
      { id: 'encode', label: 'Encode special characters', title: 'Write quotes, dashes, accents and emoji as entities (&#x2019;) so no charset can garble them. Invisible control characters are dropped either way.' },
      { id: 'exceptNonLatin', label: 'Except non-Latin', title: 'Leave Cyrillic, Greek, Arabic, Chinese and other non-Latin letters as they are (only Latin accents, punctuation and symbols are encoded).', under: 'encode' },
    ],
  },
];

/** Whether an option does anything with the others as they are. */
export const charOptionLive = (info: CharOptionInfo, o: CharOptions) => (!info.under || o[info.under]) && (!info.overridden || !o[info.overridden]);

/**
 * On unless they cost more than they give, matching the editor's export
 * (production.ts): characters fixed, no lone heading word, unused CSS out,
 * minified. Inline CSS stays off: .mah output is inlined already, and
 * inlining again adds ~20% for clients that read <style> anyway.
 */
export const DEFAULT_TOOLS: ToolState = { chars: true, widows: true, inline: false, unused: true, minify: true };

const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
export const bytesOf = (s: string) => (encoder ? encoder.encode(s).length : s.length);

/**
 * `<style>` rules inlined into the elements they match. A `<style>` with a
 * `media` attribute, or with template code, is left alone.
 */
export function inlineStyles(html: string): string {
  if (!html || !/<style\b/i.test(html)) return html;
  let parsed;
  try {
    parsed = parseMah(html);
  } catch {
    return html;
  }
  const doc = parsed.doc;
  const styles: MahElement[] = [];
  const walk = (nodes: MahNode[]) =>
    nodes.forEach((n) => {
      if (n.type !== 'element') return;
      if (n.name.toLowerCase() === 'style') styles.push(n);
      else walk(n.children);
    });
  walk(doc.children);
  const usable = styles.filter((s) => !getAttr(s, 'media') && !VELOCITY_SYNTAX_RE.test(cssOf(s)));
  if (!usable.length) return html;
  const items = parseCss(usable.map(cssOf).join('\n'));
  const kept = inlineCss(doc.children, items);
  const rest = printCss(kept).trim();
  // What's left goes back in the first <style>; the others go.
  usable.forEach((s, i) => {
    if (i === 0 && rest) s.children = [{ type: 'text', value: `\n${rest}\n` }];
    else s.children = [];
  });
  const drop = new Set(usable.filter((s) => !s.children.length));
  const prune = (nodes: MahNode[]): MahNode[] =>
    nodes.filter((n) => !(n.type === 'element' && drop.has(n))).map((n) => (n.type === 'element' ? ((n.children = prune(n.children)), n) : n));
  doc.children = prune(doc.children);
  return printMah(doc, { lineWidth: 120 });
}

/** Where characters are left alone: template code, CSS, scripts and plain comments. */
const KEEP_RE = /<style\b[^>]*>[\s\S]*?<\/style\s*>|<script\b[^>]*>[\s\S]*?<\/script\s*>|<!--(?!\[if)[\s\S]*?-->/gi;
/* eslint-disable no-control-regex -- control characters are what these find */
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const NON_ASCII_RE = /[^\u0000-\u007F]/gu;
/* eslint-enable no-control-regex */

/** Letters of a script other than Latin (Cyrillic, Greek, Han…): left alone by "Except non-Latin". */
const NON_LATIN_RE = new RegExp('[^\\p{Script=Latin}\\p{Script=Common}\\p{Script=Inherited}]', 'u');

/**
 * Non-ASCII characters as numeric entities (no-break space as &nbsp;);
 * control characters dropped. `encode: false` only drops the control
 * characters; `exceptNonLatin` leaves letters of non-Latin scripts as written.
 */
export function encodeCharacters(html: string, opts: { encode?: boolean; exceptNonLatin?: boolean } = {}): string {
  const encode = opts.encode !== false;
  const keepLetter = (c: string) => !!opts.exceptNonLatin && NON_LATIN_RE.test(c);
  const keep: [number, number][] = [...templateRanges(html)];
  html.replace(KEEP_RE, (m: string, at: number) => (keep.push([at, at + m.length]), m));
  keep.sort((a, b) => a[0] - b[0]);
  const fix = (text: string) =>
    text
      .replace(CONTROL_RE, '')
      .replace(NON_ASCII_RE, (c) =>
        c === '\uFEFF' ? '' : !encode || keepLetter(c) ? c : c === '\u00A0' ? '&nbsp;' : `&#x${c.codePointAt(0)!.toString(16).toUpperCase()};`,
      );
  let out = '';
  let at = 0;
  for (const [start, end] of keep) {
    if (end <= at) continue;
    if (start > at) out += fix(html.slice(at, start));
    out += html.slice(Math.max(start, at), end);
    at = end;
  }
  return out + fix(html.slice(at));
}

/** Tags, and the blocks whose text is not email copy, as one token each; text runs between. */
const TOKEN_RE = /<style\b[^>]*>[\s\S]*?<\/style\s*>|<script\b[^>]*>[\s\S]*?<\/script\s*>|<!--[\s\S]*?-->|<[^>]*>|[^<]+/gi;

/** The settings as detergent's own options. */
const detergentOptions = (o: CharOptions): DetergentOverrides => ({
  convertDashes: o.dashes,
  convertApostrophes: o.apostrophes,
  convertDotsToEllipsis: o.ellipsis,
  removeWidows: o.widows,
  fixBrokenEntities: o.fixEntities,
  addMissingSpaces: o.missingSpaces,
  removeLineBreaks: o.removeLineBreaks,
  replaceLineBreaks: o.replaceLineBreaks && !o.removeLineBreaks,
  useXHTML: o.xhtml,
  convertEntities: o.encode,
  dontEncodeNonLatin: o.exceptNonLatin,
});

/** detergent on every text run (not on tags, CSS, scripts or comments). */
export function detergeHtml(html: string, o: CharOptions = DEFAULT_CHARS): string {
  const det = detergentOptions(o);
  // Template code first, so a `>` inside `#if($a > 1)` can't split a tag.
  const kept: string[] = [];
  let masked = '';
  let at = 0;
  for (const [a, b] of templateRanges(html)) {
    masked += html.slice(at, a) + `XMAHGLB${kept.push(html.slice(a, b)) - 1}X`;
    at = b;
  }
  masked += html.slice(at);
  // Text with template code in it keeps its line breaks: `##` comments end
  // at the line's end and `#else` needs a break before the next word.
  const safe: DetergentOverrides = { ...det, removeLineBreaks: false, replaceLineBreaks: false };
  // Line by line too, so the indentation of template lines stays.
  const byLine = (tok: string) =>
    tok
      .split(/(\r?\n[ \t]*)/)
      .map((part, i) => (i % 2 || !/\S/.test(part) ? part : detergeText(part, safe)))
      .join('');
  const out = masked.replace(TOKEN_RE, (tok) => (tok[0] === '<' || !/\S/.test(tok) ? tok : /XMAHGLB\d+X/.test(tok) ? byLine(tok) : detergeText(tok, det)));
  return out.replace(/XMAHGLB(\d+)X/g, (m, i: string) => kept[Number(i)] ?? m);
}

/** Entities repaired, typography fixed (detergent), then anything left made charset-proof. */
export const fixCharacters = (html: string, o: CharOptions = DEFAULT_CHARS) =>
  encodeCharacters(detergeHtml(o.fixEntities ? fixEntities(html) : html, o), { encode: o.encode, exceptNonLatin: o.exceptNonLatin });

const cssOf = (style: MahElement) =>
  style.children
    .filter((c) => c.type === 'text')
    .map((c) => (c as { value: string }).value)
    .join('');

export interface ToolStep {
  id: ToolId;
  /** Bytes before and after this tool. */
  before: number;
  after: number;
  /** The email after this tool (the one before is the previous step's, or the input). */
  html: string;
}

export interface ToolRun {
  html: string;
  bytes: number;
  steps: ToolStep[];
}

export interface ToolProgress {
  id: ToolId;
  index: number;
  total: number;
}

/** Run the tools that are on, in order, reporting each step before it runs. */
export function runTools(
  html: string,
  state: ToolState,
  chars: CharOptions = DEFAULT_CHARS,
  onProgress?: (p: ToolProgress) => void,
): ToolRun {
  const active: [ToolId, (s: string) => string][] = [
    ['chars', (s: string) => fixCharacters(s, chars)],
    ['widows', headingWidows],
    ['inline', inlineStyles],
    ['unused', (s: string) => removeUnusedCss(s).html],
    ['minify', (s: string) => minifyHtml(removeEmptyConditionals(s))],
  ].filter(([id]) => state[id as ToolId]) as [ToolId, (s: string) => string][];

  let out = html;
  const steps: ToolStep[] = [];
  active.forEach(([id, fn], index) => {
    onProgress?.({ id, index, total: active.length });
    const before = bytesOf(out);
    try {
      out = fn(out);
    } catch {
      // a tool that fails leaves the email as it was
    }
    steps.push({ id, before, after: bytesOf(out), html: out });
  });
  return { html: out, bytes: bytesOf(out), steps };
}

/** "−4.1 KB", "+6.8 KB", "+24 B", "0 B". */
export function deltaText(step: Pick<ToolStep, 'before' | 'after'> & Partial<ToolStep>): string {
  const d = step.after - step.before;
  if (d === 0) return '0 B';
  const sign = d < 0 ? '−' : '+';
  const abs = Math.abs(d);
  if (abs < 1000) return `${sign}${abs} B`;
  const kb = abs / 1000;
  return `${sign}${kb >= 10 ? kb.toFixed(0) : kb.toFixed(1)} KB`;
}

/** The email's subject for a send: its `<title>`, else the file name. */
export function titleOf(html: string, fallback: string): string {
  const m = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html);
  const t = (m?.[1] || '').replace(/\s+/g, ' ').trim();
  return t || fallback.replace(/\.(html?|vm)$/i, '');
}
