/**
 * The HTML tools page's three tools, run in this order on an uploaded email:
 *
 *   Inline CSS → Remove unused CSS → Minify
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
import { minifyHtml, removeEmptyConditionals, removeUnusedCss } from '../production';

export type ToolId = 'inline' | 'unused' | 'minify';

export interface ToolInfo {
  id: ToolId;
  label: string;
  title: string;
}

export const TOOLS: readonly ToolInfo[] = [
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

export const DEFAULT_TOOLS: ToolState = { inline: false, unused: true, minify: true };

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
  step('inline', inlineStyles);
  step('unused', (s) => removeUnusedCss(s).html);
  step('minify', (s) => minifyHtml(removeEmptyConditionals(s)));
  return { html: out, bytes: bytesOf(out), steps };
}

/** "−4.1 KB", "+6.8 KB", "0 KB". */
export function deltaText(step: ToolStep): string {
  const d = step.after - step.before;
  const kb = Math.abs(d) / 1000;
  const n = kb >= 10 ? kb.toFixed(0) : kb.toFixed(1);
  return d === 0 ? '0 KB' : `${d < 0 ? '−' : '+'}${n} KB`;
}

/** The email's subject for a send: its `<title>`, else the file name. */
export function titleOf(html: string, fallback: string): string {
  const m = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html);
  const t = (m?.[1] || '').replace(/\s+/g, ' ').trim();
  return t || fallback.replace(/\.(html?|vm)$/i, '');
}
