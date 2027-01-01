/**
 * Studio's tools, run in this order on an uploaded email:
 *
 *   Fix Outlook tags → Fix extra > → Fix Velocity → Fix links → Fix characters → No lone last word
 *   → Inline CSS → Remove unused CSS → Compress class names → Remove section markers → Minify
 *
 * The first four repair what is broken: Outlook comments another program split
 * (outlookComments.ts), a second > after a tag (htmlChecks.ts), Velocity mistakes with one clear fix
 * (velocityFixes.ts), and spaces and the like in addresses (linkFixes.ts).
 *
 * Fix characters repairs broken and not-email-friendly entities (the code
 * view's entity checks) and writes every non-ASCII character as a numeric
 * entity, so a wrong or missing charset can't garble quotes, dashes or emoji.
 *
 * Inline CSS reuses the .mah compiler's inliner (css-select over the parsed
 * tree): `<style>` rules that can be inlined move into `style=""`; media
 * queries, `:hover` and other selectors that can't stay in `<style>`.
 * Compress class names is classNames.ts. The others are production.ts's passes, so the page and the editor's
 * export clean up the same way. Template code is only ever
 * rewritten by Fix Velocity.
 *
 * Runs in tools.worker.ts. What the page needs to list the tools and show
 * their results is in toolsInfo.ts, without the libraries this brings in.
 */
import { MahElement, MahNode, getAttr } from '../mah/ast';
import { inlineCss, parseCss, printCss } from '../mah/css';
import { printMah } from '../mah/format';
import { parseMah } from '../mah/parse';
import { VELOCITY_SYNTAX_RE } from '../templating/velocity';
import { templateRanges } from '../outputMode';
import { headingWidows, minifyHtml, removeEmptyConditionals, removeUnusedCss } from '../production';
import { fixEntities } from '../codeEditor/entities';
import { dropIgnoreComments } from '../codeEditor/ignore';
import { dropMarkers } from '../codeEditor/markers';
import { repairStrayBrackets } from '../codeEditor/htmlChecks';
import { repairLinks } from '../codeEditor/linkFixes';
import { repairOutlookComments } from '../codeEditor/outlookComments';
import { applyVelocityFixes, velocityFixes } from '../codeEditor/velocityFixes';
import { DetergentOverrides, detergeText } from '../pasteClean';
import { compressClassNames } from './classNames';
import { CharOptions, DEFAULT_CHARS, ToolId, ToolProgress, ToolRun, ToolState, ToolStep, bytesOf } from './toolsInfo';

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

/** Run the tools that are on, in order, reporting each step before it runs. */
export function runTools(
  html: string,
  state: ToolState,
  chars: CharOptions = DEFAULT_CHARS,
  onProgress?: (p: ToolProgress) => void,
): ToolRun {
  const active: [ToolId, (s: string) => string][] = [
    ['mso', (s: string) => repairOutlookComments(s).text],
    ['brackets', (s: string) => repairStrayBrackets(s).text],
    ['velocity', (s: string) => applyVelocityFixes(s, velocityFixes(s))],
    ['links', (s: string) => repairLinks(s).text],
    ['chars', (s: string) => fixCharacters(s, chars)],
    ['widows', headingWidows],
    ['inline', inlineStyles],
    ['unused', (s: string) => removeUnusedCss(s).html],
    ['names', compressClassNames],
    ['markers', dropMarkers],
    ['minify', (s: string) => minifyHtml(removeEmptyConditionals(s))],
  ].filter(([id]) => state[id as ToolId]) as [ToolId, (s: string) => string][];

  // Always: out with the notes to the editor.
  let out = dropIgnoreComments(html);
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
