/**
 * Search (and replace) across every email of Studio (Ctrl+Shift+F): plain
 * text, whole words, match case or a regular expression. The Search view of
 * the drawer lists the hits by file; a replace goes into the open email as
 * one undo step and into the others as edits (a folder's are auto-saved).
 */

export interface SearchQuery {
  text: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  regex: boolean;
}

export interface SearchHit {
  start: number;
  end: number;
  /** 1-based. */
  line: number;
  /** The line around the hit: before it, the hit, after it (shortened). */
  before: string;
  match: string;
  after: string;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The query as a global RegExp; null for an empty query; `{ error }` for a regex that doesn't compile. */
export function compileQuery(q: SearchQuery): RegExp | { error: string } | null {
  if (!q.text) return null;
  let src = q.regex ? q.text : escapeRe(q.text);
  if (q.wholeWord) src = `(?<![\\w$-])(?:${src})(?![\\w-])`;
  try {
    const re = new RegExp(src, q.caseSensitive ? 'gm' : 'gim');
    // A pattern that matches nothing but emptiness would find a hit at every place.
    if (re.test('') && q.regex) return { error: 'The pattern matches empty text' };
    re.lastIndex = 0;
    return re;
  } catch (err) {
    return { error: err instanceof Error ? err.message.replace(/^Invalid regular expression: /, '') : 'Invalid pattern' };
  }
}

/** Text kept before a hit (the drawer is narrow: the hit stays in view) and after it. */
const BEFORE = 14;
const AFTER = 80;

/** Every hit of `re` in `text` (at most `limit`). */
export function findAll(text: string, re: RegExp, limit = 1000): SearchHit[] {
  const hits: SearchHit[] = [];
  re.lastIndex = 0;
  let line = 1;
  let lineStart = 0;
  let scanned = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) && hits.length < limit) {
    if (!m[0]) {
      re.lastIndex++;
      continue;
    }
    for (let i = scanned; i < m.index; i++) {
      if (text.charCodeAt(i) === 10) {
        line++;
        lineStart = i + 1;
      }
    }
    scanned = m.index;
    let lineEnd = text.indexOf('\n', m.index);
    if (lineEnd < 0) lineEnd = text.length;
    const end = m.index + m[0].length;
    const from = Math.max(lineStart, m.index - BEFORE);
    const to = Math.min(lineEnd, end + AFTER);
    const before = (from > lineStart ? '…' : '') + text.slice(from, m.index).replace(/^\s+/, '');
    const after = text.slice(end, Math.min(to, Math.max(end, lineEnd))).replace(/\r$/, '') + (to < lineEnd ? '…' : '');
    hits.push({ start: m.index, end, line, before, match: text.slice(m.index, Math.min(end, lineEnd)), after });
  }
  return hits;
}

/**
 * `text` with every hit replaced. A regex's replacement may name its groups
 * (`$1`, `$<name>`); a plain search's is taken as written.
 */
export function replaceAll(text: string, re: RegExp, replacement: string, regex: boolean): { text: string; count: number } {
  re.lastIndex = 0;
  let count = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m[0]) count++;
    else re.lastIndex++;
  }
  if (!count) return { text, count };
  re.lastIndex = 0;
  const out = regex ? text.replace(re, replacement) : text.replace(re, () => replacement);
  return { text: out, count };
}
