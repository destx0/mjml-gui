/**
 * Live diagnostics for the code view: compiler errors placed on their line,
 * and an offset-preserving CSS "shadow" of `<style>` blocks + inline
 * `style=""` for Monaco's CSS linter.
 *
 * Everything here is pure (no Monaco): offsets in, offsets out.
 */

/** `info`: worth knowing, not a fault (small text, a short button). */
export type DiagSeverity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  severity: DiagSeverity;
  message: string;
  /** Offsets into the source. */
  start: number;
  end: number;
  source: string;
  /** Rule id (`mah/unknown-tag`), for ignore comments. */
  code?: string;
  /** Where its tag starts: the compiler reports the same problem there. */
  tagStart?: number;
  /** Quick fix: replace start…end with `text`. */
  fix?: { title: string; text: string; also?: { start: number; end: number; text: string }[] };
}

/** A compiler error or warning, by line. */
export interface ValidationError {
  line?: number;
  message?: string;
  tagName?: string;
  formattedMessage?: string;
  /** A warning never blocks Apply. */
  level?: 'error' | 'warning' | 'info';
  /** Exact offsets (default: the whole line). */
  start?: number;
  end?: number;
  /** Rule id (`mah/unknown-tag`). */
  code?: string;
  /** Checker name shown with the problem (default `.mah`). */
  source?: string;
}

/** Template code (Velocity, `{{…}}`) — values holding it are never validated. */
export const hasTemplateCode = (s: string) => /\$!?\{|\$!?[a-zA-Z_]|\{\{|#\{?(?:if|elseif|else|end|foreach|set)\b/.test(s);

const lineStarts = (src: string) => {
  const starts = [0];
  for (let i = 0; i < src.length; i++) if (src.charCodeAt(i) === 10) starts.push(i + 1);
  return starts;
};

/** Place compiler errors on their line (the line's text, without indentation). */
export function mapErrors(src: string, errors: ValidationError[]): Diagnostic[] {
  const starts = lineStarts(src);
  const out: Diagnostic[] = [];
  const seen = new Set<string>();
  (errors || []).forEach((e) => {
    const message = String(e?.message ?? e?.formattedMessage ?? e ?? '').trim();
    if (!message) return;
    const line = typeof e?.line === 'number' ? e.line : 0;
    const from = starts[Math.max(0, line - 1)] ?? 0;
    const lineEnd = src.indexOf('\n', from);
    const to = lineEnd < 0 ? src.length : lineEnd;
    const lead = /^\s*/.exec(src.slice(from, to))![0].length;
    const range = e?.start !== undefined && e.end !== undefined ? { start: e.start, end: e.end } : { start: from + lead, end: Math.max(to, from + lead + 1) };
    const key = `${range.start}:${message}`;
    if (seen.has(key)) return;
    seen.add(key);
    const severity: DiagSeverity = e?.level === 'warning' || e?.level === 'info' ? e.level : 'error';
    out.push({ severity, message, start: range.start, end: range.end, source: e?.source || '.mah', ...(e?.code ? { code: e.code } : {}) });
  });
  return out;
}

/** Same-length stand-in for template code inside CSS (`${x}` → `xxxx`). */
const blankTemplates = (css: string) =>
  css.replace(/\$!?\{[^}\n]*\}|\$!?[a-zA-Z_][\w.]*|\{\{[^}\n]*\}\}/g, (m) => 'x'.repeat(m.length));

/**
 * A CSS document the same length (and line layout) as `src`: `<style>`
 * content verbatim, each inline `style="…"` as `x{…}`, everything else
 * blanked to spaces. Monaco CSS markers on it map 1:1 onto the source.
 */
export function cssShadow(src: string): string {
  const out = src.replace(/[^\n]/g, ' ').split('');
  const copy = (from: number, to: number) => {
    const text = blankTemplates(src.slice(from, to));
    for (let i = 0; i < text.length; i++) out[from + i] = text[i];
  };
  const styleRanges: [number, number][] = [];
  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi;
  let st: RegExpExecArray | null;
  while ((st = styleRe.exec(src))) {
    const from = st.index + st[0].indexOf('>') + 1;
    const to = from + st[1].length;
    copy(from, to);
    styleRanges.push([from, to]);
  }
  const re = /(\sstyle)(\s*=\s*)(["'])([\s\S]*?)\3/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const at = m.index;
    if (styleRanges.some(([a, b]) => at >= a && at < b)) continue;
    const before = src.lastIndexOf('<!--', at);
    if (before >= 0 && src.indexOf('-->', before) > at) continue; // inside a comment
    const eq = at + m[1].length;
    const quote = eq + m[2].length;
    const body = quote + 1;
    const close = body + m[4].length;
    if (!m[4].trim()) continue;
    out[eq] = 'x';
    out[quote] = '{';
    copy(body, close);
    out[close] = '}';
  }
  return out.join('');
}

/** CSS linter messages that are noise in email CSS. */
export function keepCssMessage(message: string): boolean {
  // Outlook (`mso-*`) and other vendor properties are expected in email.
  if (/Unknown property:?\s*'?(-?mso-|-ms-|-webkit-|-moz-)/i.test(message)) return false;
  if (/Unknown vendor specific property/i.test(message)) return false;
  return true;
}

/** Group by line for the inline lens: worst severity first, then source order. */
export function summarizeLine<T extends { severity: number; message: string }>(markers: T[]): { severity: number; message: string; count: number } | null {
  if (!markers.length) return null;
  const sorted = [...markers].sort((a, b) => b.severity - a.severity);
  return { severity: sorted[0].severity, message: sorted[0].message, count: markers.length };
}
