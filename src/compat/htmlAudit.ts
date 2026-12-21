/**
 * Deliverability audit of the compiled HTML (what inboxes actually get),
 * next to the .mah source diagnostics:
 *
 * - message size vs Gmail's 102 KB clipping (warn above 85 KB, error above
 *   100 KB);
 * - `<style>` size vs Gmail's 16 KB limit (Gmail drops a larger block);
 * - SVG data URIs and `cid:` images with no project file;
 * - colored tables / cells without `bgcolor` (Outlook desktop may drop the
 *   CSS background);
 * - percent widths in VML shapes (Word sizes them unreliably);
 * - links: `javascript:`, empty or `#` targets, plain `http://`, and raw
 *   spaces in web addresses (template code in the href is ignored);
 * - broken entities (`&nbsp` without `;`) and ones some inboxes don't know.
 *
 * Markup Outlook never sees (`<!--[if !mso]><!-->…<!--<![endif]-->`) is
 * skipped for the Outlook checks.
 */
import { entityDiagnostics } from '../codeEditor/entities';

export type AuditLevel = 'error' | 'warn' | 'info';

export interface AuditIssue {
  id: 'size' | 'style-size' | 'svg' | 'cid' | 'bgcolor' | 'vml-percent' | 'link' | 'entities';
  level: AuditLevel;
  text: string;
  detail?: string;
  /** Lint rule id (link problems: `link-http`, `link-empty`…). */
  rule?: string;
}

export const GMAIL_CLIP_BYTES = 102 * 1024;
export const SIZE_WARN_BYTES = 85 * 1024;
export const SIZE_ERROR_BYTES = 100 * 1024;
export const GMAIL_STYLE_BYTES = 16 * 1024;
export const STYLE_WARN_BYTES = 12 * 1024;

const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

/** UTF-8 byte length (what the 102 KB limit counts). */
export function byteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length;
  return unescape(encodeURIComponent(text)).length;
}

/** Bytes of every `<style>` block's CSS. */
export function styleBytes(html: string): number {
  let total = 0;
  html.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (m, css) => ((total += byteLength(css)), m));
  return total;
}

/** The HTML Outlook desktop renders: `<!--[if !mso]>` blocks removed. */
export const outlookView = (html: string) => html.replace(/<!--\[if !mso\]><!-->[\s\S]*?<!--<!\[endif\]-->/gi, '');

const PLAIN_COLOR = /^(#[0-9a-f]{3,8}|[a-z]+)$/i;

/** `<table>` / `<td>` tags with a plain CSS background color and no `bgcolor`. */
export function missingBgcolor(html: string): string[] {
  const out: string[] = [];
  outlookView(html).replace(/<(table|td)\b[^>]*>/gi, (tag) => {
    if (/\sbgcolor=/i.test(tag)) return tag;
    const style = /\sstyle="([^"]*)"/i.exec(tag)?.[1] || '';
    const color = /(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/i.exec(style)?.[1]?.trim();
    if (color && PLAIN_COLOR.test(color) && !/^(transparent|none|inherit|initial)$/i.test(color)) out.push(tag);
    return tag;
  });
  return out;
}

/** VML shapes sized in percent. */
export const vmlPercentShapes = (html: string) => (html.match(/<v:(?:roundrect|rect|oval)\b[^>]*style="[^"]*\bwidth:\s*[\d.]+%[^>]*>/gi) || []);

export interface LinkProblem {
  kind: 'script' | 'empty' | 'http' | 'space';
  href: string;
}

const decodeAttr = (v: string) => v.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
/** Template code (Velocity, Handlebars, Marketo, ESP merge tags) an href may hold. */
const TEMPLATE_CODE = /\$!?\{[^}]*\}|\$!?[a-z_][\w-]*(?:\.[a-z_][\w-]*(?:\([^)]*\))?)*|\{\{[\s\S]*?\}\}|%%[^%]*%%|\*\|[^|]*\|\*/gi;

/** Problems with the links in the HTML (`<a href>` and VML button hrefs). */
export function linkProblems(html: string): LinkProblem[] {
  const out: LinkProblem[] = [];
  const seen = new Set<string>();
  html.replace(/<(?:a|v:roundrect|v:rect)\b[^>]*?\shref=(?:"([^"]*)"|'([^']*)')/gi, (m, dq, sq) => {
    const href = decodeAttr(dq ?? sq ?? '');
    const plain = href.replace(TEMPLATE_CODE, 'x').trim();
    let kind: LinkProblem['kind'] | undefined;
    if (/^javascript:/i.test(plain)) kind = 'script';
    else if (!href.trim() || plain === '#') kind = 'empty';
    else if (/^http:\/\//i.test(plain)) kind = 'http';
    else if (/^https?:\/\//i.test(plain) && /\s/.test(plain)) kind = 'space';
    if (kind && !seen.has(kind + href)) {
      seen.add(kind + href);
      out.push({ kind, href });
    }
    return m;
  });
  return out;
}

const LINK_TEXT: Record<LinkProblem['kind'], { level: AuditLevel; one: string; many: string; detail: string }> = {
  script: { level: 'error', one: 'javascript: link', many: 'javascript: links', detail: 'Email clients never run scripts; these links do nothing or get the message flagged.' },
  empty: { level: 'warn', one: 'link with no target', many: 'links with no target', detail: 'An empty or “#” href goes nowhere (Outlook opens a blank page).' },
  http: { level: 'warn', one: 'http:// link', many: 'http:// links', detail: 'Plain http links show browser warnings and are scored down by spam filters. Use https://.' },
  space: { level: 'warn', one: 'web address with a space', many: 'web addresses with spaces', detail: 'Some clients cut the link at the space. Encode it as %20.' },
};

export interface AuditOptions {
  /** `cid:` references with no project image (see `resolveCidRefs`). */
  unresolvedCids?: string[];
  /**
   * The email as recipients get it (template code rendered per scenario):
   * sizes are checked on the largest. Default: `html` itself.
   */
  rendered?: { name: string; html: string }[];
}

/** The largest rendered variant (or the HTML itself). */
export function largestVariant(html: string, rendered?: { name: string; html: string }[]): { name: string; html: string; bytes: number } {
  const list = rendered?.length ? rendered : [{ name: '', html }];
  return list.map((v) => ({ ...v, bytes: byteLength(v.html) })).reduce((a, b) => (b.bytes > a.bytes ? b : a));
}

export function auditCompiledHtml(html: string, opts: AuditOptions = {}): AuditIssue[] {
  const issues: AuditIssue[] = [];
  if (!html) return issues;
  const biggest = largestVariant(html, opts.rendered);
  const size = biggest.bytes;
  if (size > SIZE_WARN_BYTES)
    issues.push({
      id: 'size',
      level: size > SIZE_ERROR_BYTES ? 'error' : 'warn',
      text: `Email is ${kb(size)}${biggest.name ? ` (${biggest.name})` : ''}`,
      detail: `Gmail clips messages over 102 KB (“[Message clipped]”), hiding the rest and the open-tracking pixel. Your ESP may add more.${biggest.name ? '\nMeasured as the largest sample-data scenario receives it.' : ''}`,
    });
  const css = styleBytes(biggest.html);
  if (css > STYLE_WARN_BYTES)
    issues.push({
      id: 'style-size',
      level: css > GMAIL_STYLE_BYTES ? 'error' : 'warn',
      text: `<style> is ${kb(css)}`,
      detail: 'Gmail drops <style> blocks over 16 KB: every media query and web font in them is lost. Embedded web fonts are the usual cause.',
    });
  const svg = (html.match(/data:image\/svg\+xml/gi) || []).length;
  svg &&
    issues.push({
      id: 'svg',
      level: 'warn',
      text: `${svg} SVG data image${svg === 1 ? '' : 's'}`,
      detail: 'Gmail and Outlook desktop don’t show SVG images. Use PNG or JPG files (cid:name).',
    });
  const cids = opts.unresolvedCids || [];
  cids.length &&
    issues.push({
      id: 'cid',
      level: 'warn',
      text: `${cids.length} cid: image${cids.length === 1 ? '' : 's'} with no file`,
      detail: cids.map((c) => `cid:${c}`).join(', '),
    });
  const noBg = missingBgcolor(html);
  noBg.length &&
    issues.push({
      id: 'bgcolor',
      level: 'warn',
      text: `${noBg.length} colored table${noBg.length === 1 ? '' : 's'} without bgcolor`,
      detail: `Outlook desktop can drop CSS backgrounds; a bgcolor attribute keeps the fill.\n${noBg.slice(0, 3).join('\n').slice(0, 300)}`,
    });
  const vml = vmlPercentShapes(html);
  vml.length &&
    issues.push({
      id: 'vml-percent',
      level: 'error',
      text: `${vml.length} Outlook shape${vml.length === 1 ? '' : 's'} sized in %`,
      detail: 'Word’s VML doesn’t size shapes by percent reliably. Give the button a px width.',
    });
  const entities = entityDiagnostics(html);
  entities.length &&
    issues.push({
      id: 'entities',
      level: 'warn',
      text: `${entities.length} broken or unsupported HTML entit${entities.length === 1 ? 'y' : 'ies'}`,
      detail: `Some inboxes show these as typed. The code view offers a fix for each.\n${Array.from(new Set(entities.map((d) => html.slice(d.start, d.end)))).slice(0, 6).join('  ')}`,
    });
  const links = linkProblems(html);
  for (const kind of ['script', 'empty', 'http', 'space'] as const) {
    const hrefs = links.filter((l) => l.kind === kind).map((l) => l.href);
    if (!hrefs.length) continue;
    const t = LINK_TEXT[kind];
    issues.push({
      id: 'link',
      rule: `link-${kind}`,
      level: t.level,
      text: `${hrefs.length} ${hrefs.length === 1 ? t.one : t.many}`,
      detail: `${t.detail}\n${hrefs.slice(0, 3).map((h) => h || '(empty)').join('\n').slice(0, 300)}`,
    });
  }
  return issues;
}

/** Size summary for display: `42.3 KB of 102 KB · <style> 6.1 KB of 16 KB`. */
export function sizeSummary(html: string, rendered?: { name: string; html: string }[]): { bytes: number; styleBytes: number; text: string } {
  const biggest = largestVariant(html, rendered);
  const css = styleBytes(biggest.html);
  return { bytes: biggest.bytes, styleBytes: css, text: `${kb(biggest.bytes)} of 102 KB · <style> ${kb(css)} of 16 KB` };
}
