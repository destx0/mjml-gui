/**
 * Live diagnostics for the MJML code view: tag balance, MJML validator
 * errors placed on the exact attribute / tag, and an offset-preserving CSS
 * "shadow" of `<mj-style>` + inline `style=""` for Monaco's CSS linter.
 *
 * Everything here is pure (no Monaco): offsets in, offsets out.
 */
import { ENDING_TAGS, MjmlNode, scanMjml, walkMjml } from '../mjmlScan';

export type DiagSeverity = 'error' | 'warning';

export interface Diagnostic {
  severity: DiagSeverity;
  message: string;
  /** Offsets into the source. */
  start: number;
  end: number;
  source: string;
  /** Rule id (`mah/unknown-tag`), for ignore comments. */
  code?: string;
}

/** Raw entry from mjml-browser's `errors`. */
export interface MjmlValidationError {
  line?: number;
  message?: string;
  tagName?: string;
  formattedMessage?: string;
  /** Validators that grade their own findings (.mah): a warning never blocks Apply. */
  level?: 'error' | 'warning';
  /** Rule id (`mah/unknown-tag`). */
  code?: string;
  /** Checker name shown with the problem (default `MJML`). */
  source?: string;
}

const TAG_AT = /<(\/?)(mjml|(?:mj|mah)-[a-z0-9-]+)\b((?:[^<>"']|"[^"]*"|'[^']*')*?)(\/?)>/iy;
const TAG_START = /<!--|<\/?(?:mjml|(?:mj|mah)-[a-z0-9-]+)\b/gi;

/** Template code (Velocity, Marketo tokens) — values holding it are never validated. */
export const hasTemplateCode = (s: string) => /\$!?\{|\$!?[a-zA-Z_]|\{\{|#\{?(?:if|elseif|else|end|foreach|set)\b/.test(s);

/**
 * Unclosed / unexpected / malformed `<mj-*>` tags and unterminated comments.
 * mjml-browser's parser silently repairs these, so they'd otherwise go unseen.
 */
export function checkTagBalance(src: string): Diagnostic[] {
  const out: Diagnostic[] = [];
  const stack: { tag: string; start: number; nameEnd: number }[] = [];
  const err = (start: number, end: number, message: string) =>
    out.push({ severity: 'error', message, start, end: Math.max(end, start + 1), source: 'MJML' });
  const re = new RegExp(TAG_START.source, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const at = m.index;
    if (m[0] === '<!--') {
      const close = src.indexOf('-->', at + 4);
      if (close < 0) {
        err(at, at + 4, 'Comment is never closed (missing -->)');
        break;
      }
      re.lastIndex = close + 3;
      continue;
    }
    const tagRe = new RegExp(TAG_AT.source, 'iy');
    tagRe.lastIndex = at;
    const t = tagRe.exec(src);
    const nameEnd = at + m[0].length;
    if (!t) {
      err(at, nameEnd, `Tag ${m[0].replace(/^<\/?/, '<')} is not closed with ">"`);
      continue;
    }
    const [full, slash, rawTag, , selfSlash] = t;
    const tag = rawTag.toLowerCase();
    re.lastIndex = at + full.length;
    if (slash) {
      const idx = stack.map((s) => s.tag).lastIndexOf(tag);
      if (idx < 0) {
        err(at, at + full.length, `Unexpected </${tag}>: no open <${tag}> to close`);
        continue;
      }
      while (stack.length > idx + 1) {
        const open = stack.pop()!;
        err(open.start + 1, open.nameEnd, `<${open.tag}> is never closed (expected </${open.tag}> before </${tag}>)`);
      }
      stack.pop();
      continue;
    }
    if (selfSlash) continue;
    if (ENDING_TAGS.has(tag)) {
      // Raw content (HTML, CSS): skip to the closing tag.
      const closeRe = new RegExp(`</${tag}\\s*>`, 'ig');
      closeRe.lastIndex = re.lastIndex;
      const close = closeRe.exec(src);
      if (!close) {
        err(at + 1, nameEnd, `<${tag}> is never closed (missing </${tag}>)`);
        break;
      }
      re.lastIndex = close.index + close[0].length;
      continue;
    }
    stack.push({ tag, start: at, nameEnd });
  }
  stack.forEach((open) => err(open.start + 1, open.nameEnd, `<${open.tag}> is never closed (missing </${open.tag}>)`));
  return out;
}

const lineStarts = (src: string) => {
  const starts = [0];
  for (let i = 0; i < src.length; i++) if (src.charCodeAt(i) === 10) starts.push(i + 1);
  return starts;
};

/** The open tag of `tagName` reported on `line` (1-based), or null. */
function findOpenTag(src: string, starts: number[], line: number, tagName: string) {
  const from = starts[line - 1];
  if (from === undefined) return null;
  const re = new RegExp(`<${tagName.replace(/[-]/g, '\\-')}(?=[\\s/>])`, 'ig');
  re.lastIndex = from;
  const m = re.exec(src);
  // Same line, or the next couple (parsers differ on where a tag "starts").
  const limit = starts[line + 2] ?? src.length;
  if (!m || m.index >= limit) return null;
  const tagRe = new RegExp(TAG_AT.source, 'iy');
  tagRe.lastIndex = m.index;
  const t = tagRe.exec(src);
  const end = t ? m.index + t[0].length : m.index + m[0].length;
  return { start: m.index, nameStart: m.index + 1, nameEnd: m.index + m[0].length, end };
}

/** Range of attribute `name` (or of its value) inside an open tag. */
function findAttr(src: string, tag: { nameEnd: number; end: number }, name: string, value: boolean) {
  const text = src.slice(tag.nameEnd, tag.end);
  const re = new RegExp(`(^|\\s)(${name.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')})(?:\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>"']+)))?`, 'i');
  const m = re.exec(text);
  if (!m) return null;
  const nameAt = tag.nameEnd + m.index + m[1].length;
  if (!value) return { start: nameAt, end: nameAt + m[2].length };
  const val = m[3] ?? m[4] ?? m[5];
  if (val === undefined) return { start: nameAt, end: nameAt + m[2].length };
  const valAt = tag.nameEnd + m.index + m[0].length - val.length - (m[5] === undefined ? 1 : 0);
  return { start: valAt, end: valAt + Math.max(val.length, 1), value: val };
}

export interface MapErrorsOptions {
  /** Tags the app adds on top of MJML (custom components): never "unknown", contents skipped. */
  isCustomTag?: (tag: string) => boolean;
}

/** Place mjml-browser errors on their tag / attribute, with a severity. */
export function mapMjmlErrors(src: string, errors: MjmlValidationError[], opts: MapErrorsOptions = {}): Diagnostic[] {
  const starts = lineStarts(src);
  const isCustom = opts.isCustomTag ?? (() => false);
  // Lines covered by custom tags: their (expanded) content isn't the user's MJML.
  const customRanges: [number, number][] = [];
  walkMjml(scanMjml(src), (n: MjmlNode) => {
    if (isCustom(n.tag)) {
      customRanges.push([n.start, n.end]);
      return false;
    }
  });
  const inCustom = (at: number) => customRanges.some(([a, b]) => at >= a && at < b);
  const out: Diagnostic[] = [];
  const seen = new Set<string>();

  (errors || []).forEach((e) => {
    const message = String(e?.message ?? e?.formattedMessage ?? e ?? '').trim();
    if (!message) return;
    const tagName = String(e?.tagName || '').toLowerCase();
    const line = typeof e?.line === 'number' ? e.line : 0;
    const tag = line && tagName ? findOpenTag(src, starts, line, tagName) : null;
    if (tag && inCustom(tag.start)) return;
    if (!tag && line && starts[line - 1] !== undefined && inCustom(starts[line - 1])) return;
    if (/doesn't exist or is not registered/.test(message) && isCustom(tagName)) return;

    let severity: DiagSeverity = e?.level === 'warning' ? 'warning' : 'error';
    let range: { start: number; end: number } | null = tag ? { start: tag.nameStart, end: tag.nameEnd } : null;

    const illegal = /^Attribute (\S+) is illegal/.exec(message);
    const invalid = /^Attribute (\S+) has invalid value: ([\s\S]*?) for type/.exec(message);
    if (illegal) {
      severity = 'warning';
      range = (tag && findAttr(src, tag, illegal[1], false)) || range;
    } else if (invalid) {
      severity = 'warning';
      if (hasTemplateCode(invalid[2])) return;
      const found = tag && findAttr(src, tag, invalid[1], true);
      if (found && 'value' in found && hasTemplateCode(String(found.value))) return;
      range = found || range;
    }
    if (!range) {
      // Unplaceable: whole reported line (or the first line).
      const from = starts[Math.max(0, line - 1)] ?? 0;
      const lineEnd = src.indexOf('\n', from);
      const to = lineEnd < 0 ? src.length : lineEnd;
      const lead = /^\s*/.exec(src.slice(from, to))![0].length;
      range = { start: from + lead, end: Math.max(to, from + lead + 1) };
    }
    const key = `${range.start}:${message}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ severity, message, start: range.start, end: range.end, source: e?.source || 'MJML', ...(e?.code ? { code: e.code } : {}) });
  });
  return out;
}

/** Same-length stand-in for template code inside CSS (`${x}` → `xxxx`). */
const blankTemplates = (css: string) =>
  css.replace(/\$!?\{[^}\n]*\}|\$!?[a-zA-Z_][\w.]*|\{\{[^}\n]*\}\}/g, (m) => 'x'.repeat(m.length));

/**
 * A CSS document the same length (and line layout) as `src`: `<mj-style>`
 * content verbatim, each inline `style="…"` as `x{…}`, everything else
 * blanked to spaces. Monaco CSS markers on it map 1:1 onto the MJML.
 */
export function cssShadow(src: string): string {
  const out = src.replace(/[^\n]/g, ' ').split('');
  const copy = (from: number, to: number) => {
    const text = blankTemplates(src.slice(from, to));
    for (let i = 0; i < text.length; i++) out[from + i] = text[i];
  };
  const styleRanges: [number, number][] = [];
  walkMjml(scanMjml(src), (n) => {
    if (n.tag === 'mj-style' && !n.selfClosing) {
      copy(n.openEnd, n.closeStart);
      styleRanges.push([n.openEnd, n.closeStart]);
    }
  });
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
