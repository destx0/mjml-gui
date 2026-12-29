/**
 * Live diagnostics for the code view: compiler errors placed on their line.
 * The CSS that Monaco's linter reads is `cssShadow.ts`.
 *
 * Everything here is pure (no Monaco): offsets in, offsets out.
 */

export { cssShadow } from './cssShadow';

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
  fix?: Diagnostic['fix'];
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
    out.push({ severity, message, start: range.start, end: range.end, source: e?.source || '.mah', ...(e?.code ? { code: e.code } : {}), ...(e?.fix ? { fix: e.fix } : {}) });
  });
  return out;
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
