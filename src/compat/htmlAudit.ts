/**
 * Deliverability audit of the compiled HTML (what inboxes actually get),
 * next to the MJML source diagnostics:
 *
 * - message size vs Gmail's 102 KB clipping (warn above 85 KB, error above
 *   100 KB);
 * - `<style>` size vs Gmail's 16 KB limit (Gmail drops a larger block);
 * - SVG data URIs and `cid:` images with no project file;
 * - colored tables / cells without `bgcolor` (Outlook desktop may drop the
 *   CSS background);
 * - percent widths in VML shapes (Word sizes them unreliably).
 *
 * Markup Outlook never sees (`<!--[if !mso]><!-->…<!--<![endif]-->`) is
 * skipped for the Outlook checks.
 */
export type AuditLevel = 'error' | 'warn' | 'info';

export interface AuditIssue {
  id: 'size' | 'style-size' | 'svg' | 'cid' | 'bgcolor' | 'vml-percent';
  level: AuditLevel;
  text: string;
  detail?: string;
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
  return issues;
}

/** Size summary for display: `42.3 KB of 102 KB · <style> 6.1 KB of 16 KB`. */
export function sizeSummary(html: string, rendered?: { name: string; html: string }[]): { bytes: number; styleBytes: number; text: string } {
  const biggest = largestVariant(html, rendered);
  const css = styleBytes(biggest.html);
  return { bytes: biggest.bytes, styleBytes: css, text: `${kb(biggest.bytes)} of 102 KB · <style> ${kb(css)} of 16 KB` };
}
