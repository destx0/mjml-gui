/**
 * Bidirectional Input <-> Final Output line/span synchronization.
 *
 * When tools like Minify collapse hundreds of formatted HTML/Velocity lines
 * onto a handful of long lines, a standard diff becomes an unreadable wall of
 * red and green. Instead, this module matches structural anchors (opening tags,
 * Velocity directives, comments, and normalized text snippets) between Input
 * and Output so moving the cursor in Input highlights & scrolls to the exact
 * corresponding span in Output — and clicking in Output jumps right back to
 * the originating line in Input.
 */

export interface TextSpan {
  start: number;
  end: number;
  startLine: number;
  startCol: number;
  endLine: number;
  endCol: number;
}

export interface SyncAnchor {
  input: TextSpan;
  output: TextSpan;
}

export interface SyncIndex {
  inputLineStarts: number[];
  outputLineStarts: number[];
  anchors: SyncAnchor[];
}

interface Token {
  key: string;
  start: number;
  end: number;
}

const TOKEN_RE =
  /(<!--[\s\S]*?-->|<!doctype[^>]*>|#\{?(?:if|elseif|else|end|foreach|set|macro|parse|include|evaluate|define|stop|break)\b\}?(?:\([^)]*\))?|<\/?[a-zA-Z][\w:-]*(?:\s[^<>]*?)?\/?>|[^<#>]+)/gi;

function lineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return starts;
}

export function offsetToPos(starts: readonly number[], offset: number): { line: number; col: number } {
  const clamped = Math.max(0, offset);
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= clamped) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, col: clamped - starts[lo] + 1 };
}

export function posToOffset(starts: readonly number[], line: number, col = 1, textLen = Infinity): number {
  const idx = Math.max(0, Math.min(starts.length - 1, line - 1));
  return Math.min(textLen, starts[idx] + Math.max(0, col - 1));
}

function makeSpan(starts: readonly number[], start: number, end: number): TextSpan {
  const a = offsetToPos(starts, start);
  const b = offsetToPos(starts, Math.max(start, end));
  return { start, end, startLine: a.line, startCol: a.col, endLine: b.line, endCol: b.col };
}

/** Normalize an HTML tag, Velocity directive, or text chunk into a stable matching key. */
function normalizeToken(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Ignore pure HTML comments (often stripped by minify), keep MSO conditionals.
  if (trimmed.startsWith('<!--')) {
    if (/^<!--\[if\b/i.test(trimmed)) {
      return `mso:${trimmed.slice(0, 32).replace(/\s+/g, ' ').toLowerCase()}`;
    }
    return null;
  }

  if (/^<!doctype/i.test(trimmed)) return 'doctype';

  // Velocity directives stay intact across all passes.
  if (trimmed[0] === '#') {
    return `vm:${trimmed.replace(/\s+/g, '')}`;
  }

  // HTML tag: match by tag name + stable identifying attribute (id / href / src / alt) when present.
  if (trimmed[0] === '<') {
    const m = /^<(\/?[a-zA-Z][\w:-]*)/.exec(trimmed);
    if (!m) return null;
    const tag = m[1].toLowerCase();
    if (tag.startsWith('/')) return `tag:${tag}`;
    const id = /\bid\s*=\s*["']([^"']+)["']/i.exec(trimmed)?.[1];
    const href = /\bhref\s*=\s*["']([^"']{1,48})["']/i.exec(trimmed)?.[1];
    const src = /\bsrc\s*=\s*["']([^"']{1,48})["']/i.exec(trimmed)?.[1];
    if (id) return `tag:${tag}#${id}`;
    if (href) return `tag:${tag}@${href}`;
    if (src) return `tag:${tag}@${src}`;
    return `tag:${tag}`;
  }

  // Visible text node: collapse whitespace & common entity substitutions so Fix characters / widows still match.
  const norm = trimmed
    .replace(/&nbsp;|&#160;|&#xa0;/gi, ' ')
    .replace(/&(?:mdash|ndash|rsquo|lsquo|ldquo|rdquo|hellip);|&#x?[0-9a-f]+;/gi, '')
    .replace(/[\u2013\u2014\u2018\u2019\u201c\u201d\u2026]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48)
    .toLowerCase();
  if (norm.length < 2) return null;
  return `txt:${norm}`;
}

function tokenize(text: string): Token[] {
  const out: Token[] = [];
  TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN_RE.exec(text))) {
    const raw = m[0];
    const key = normalizeToken(raw);
    if (!key) continue;
    // Trim leading/trailing whitespace off the highlighted span itself.
    const lead = raw.length - raw.trimStart().length;
    const trail = raw.length - raw.trimEnd().length;
    const start = m.index + lead;
    const end = Math.max(start + 1, m.index + raw.length - trail);
    out.push({ key, start, end });
  }
  return out;
}

/**
 * Build a monotonic anchor map between `input` and `output`.
 * Fast greedy forward lookahead (O(N)) handles 10k-line templates in a few ms.
 */
export function buildSyncIndex(input: string, output: string): SyncIndex {
  const inputLineStarts = lineStarts(input);
  const outputLineStarts = lineStarts(output);
  if (!input || !output) return { inputLineStarts, outputLineStarts, anchors: [] };

  const inTokens = tokenize(input);
  const outTokens = tokenize(output);
  if (!inTokens.length || !outTokens.length) return { inputLineStarts, outputLineStarts, anchors: [] };

  // Index output token positions by key for O(1) forward lookup.
  const outByKey = new Map<string, number[]>();
  for (let j = 0; j < outTokens.length; j++) {
    const k = outTokens[j].key;
    let list = outByKey.get(k);
    if (!list) {
      list = [];
      outByKey.set(k, list);
    }
    list.push(j);
  }

  const anchors: SyncAnchor[] = [];
  let outCursor = 0;
  const MAX_JUMP = 48;

  for (let i = 0; i < inTokens.length; i++) {
    const tok = inTokens[i];
    const candidates = outByKey.get(tok.key);
    if (!candidates) continue;

    // Binary search for first candidate >= outCursor.
    let lo = 0;
    let hi = candidates.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (candidates[mid] < outCursor) lo = mid + 1;
      else hi = mid;
    }
    if (lo >= candidates.length) continue;
    const matchIdx = candidates[lo];

    // Allow larger jumps for high-uniqueness anchors (text, Velocity, id/href tags),
    // tighter window for generic tags like `<td>` / `<tr>`.
    const isSpecific = !tok.key.startsWith('tag:') || tok.key.includes('#') || tok.key.includes('@');
    const limit = isSpecific ? 220 : MAX_JUMP;
    if (matchIdx - outCursor > limit) continue;

    const outTok = outTokens[matchIdx];
    anchors.push({
      input: makeSpan(inputLineStarts, tok.start, tok.end),
      output: makeSpan(outputLineStarts, outTok.start, outTok.end),
    });
    outCursor = matchIdx + 1;
  }

  return { inputLineStarts, outputLineStarts, anchors };
}

/** Find the best matching Output span for a given Input 1-based line (and optional column). */
export function findOutputForInput(index: SyncIndex, inputLine: number, inputCol = 1): TextSpan | null {
  const { anchors, inputLineStarts } = index;
  if (!anchors.length) return null;
  const targetOffset = posToOffset(inputLineStarts, inputLine, inputCol);

  // Prefer an anchor that directly spans the cursor or starts on the same line.
  let bestSameLine: SyncAnchor | null = null;
  let bestDist = Infinity;
  let closest: SyncAnchor = anchors[0];
  let closestDist = Infinity;

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    if (targetOffset >= a.input.start && targetOffset < a.input.end) {
      return a.output;
    }
    if (a.input.startLine <= inputLine && a.input.endLine >= inputLine) {
      const d = Math.abs(a.input.start - targetOffset);
      if (d < bestDist) {
        bestDist = d;
        bestSameLine = a;
      }
    }
    const dist = Math.min(Math.abs(a.input.start - targetOffset), Math.abs(a.input.end - targetOffset));
    if (dist < closestDist) {
      closestDist = dist;
      closest = a;
    }
  }

  return (bestSameLine || closest).output;
}

/** Find the best matching Input span for a given Output character offset (or 1-based line/col). */
export function findInputForOutput(index: SyncIndex, outputLine: number, outputCol = 1): TextSpan | null {
  const { anchors, outputLineStarts } = index;
  if (!anchors.length) return null;
  const targetOffset = posToOffset(outputLineStarts, outputLine, outputCol);

  let closest: SyncAnchor = anchors[0];
  let closestDist = Infinity;

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    if (targetOffset >= a.output.start && targetOffset < a.output.end) {
      return a.input;
    }
    const dist = Math.min(Math.abs(a.output.start - targetOffset), Math.abs(a.output.end - targetOffset));
    if (dist < closestDist) {
      closestDist = dist;
      closest = a;
    }
  }

  return closest.input;
}
