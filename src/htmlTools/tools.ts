/**
 * The HTML tools page's tools, run in this order on an uploaded email:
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
import { detergeText } from '../pasteClean';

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

/** Non-ASCII characters as numeric entities (no-break space as &nbsp;); control characters dropped. */
export function encodeCharacters(html: string): string {
  const keep: [number, number][] = [...templateRanges(html)];
  html.replace(KEEP_RE, (m: string, at: number) => (keep.push([at, at + m.length]), m));
  keep.sort((a, b) => a[0] - b[0]);
  const fix = (text: string) =>
    text.replace(CONTROL_RE, '').replace(NON_ASCII_RE, (c) => (c === '\u00A0' ? '&nbsp;' : c === '\uFEFF' ? '' : `&#x${c.codePointAt(0)!.toString(16).toUpperCase()};`));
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

/** detergent on every text run (not on tags, CSS, scripts or comments). */
export function detergeHtml(html: string): string {
  // Template code first, so a `>` inside `#if($a > 1)` can't split a tag.
  const kept: string[] = [];
  let masked = '';
  let at = 0;
  for (const [a, b] of templateRanges(html)) {
    masked += html.slice(at, a) + `XMAHGLB${kept.push(html.slice(a, b)) - 1}X`;
    at = b;
  }
  masked += html.slice(at);
  const out = masked.replace(TOKEN_RE, (tok) => (tok[0] === '<' || !/\S/.test(tok) ? tok : detergeText(tok)));
  return out.replace(/XMAHGLB(\d+)X/g, (m, i: string) => kept[Number(i)] ?? m);
}

/** Entities repaired, typography fixed (detergent), then anything left made charset-proof. */
export const fixCharacters = (html: string) => encodeCharacters(detergeHtml(fixEntities(html)));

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
}

export interface ToolRun {
  html: string;
  bytes: number;
  steps: ToolStep[];
}

/** Run the tools that are on, in order. */
export function runTools(html: string, state: ToolState): ToolRun {
  let out = html;
  const steps: ToolStep[] = [];
  const step = (id: ToolId, fn: (s: string) => string) => {
    if (!state[id]) return;
    const before = bytesOf(out);
    try {
      out = fn(out);
    } catch {
      // a tool that fails leaves the email as it was
    }
    steps.push({ id, before, after: bytesOf(out) });
  };
  step('chars', fixCharacters);
  step('widows', headingWidows);
  step('inline', inlineStyles);
  step('unused', (s) => removeUnusedCss(s).html);
  step('minify', (s) => minifyHtml(removeEmptyConditionals(s)));
  return { html: out, bytes: bytesOf(out), steps };
}

/** "−4.1 KB", "+6.8 KB", "+24 B", "0 B". */
export function deltaText(step: ToolStep): string {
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
