/**
 * The Velocity conditions and loops the visual builders edit:
 * `#if($lead.Country.equalsIgnoreCase("US") && $lead.Score > 10)`,
 * `#if(!$lead.Vip)`, `#foreach($item in $lead.Orders)`. Anything else (parentheses,
 * `and`/`or` words, method calls on both sides…) parses to null and stays
 * code.
 */
import type { ConditionOp, ConditionRow, TemplateGrammar } from './types';

/** `$a.b`, `$!a.b`, `${a.b}`, `$!{a.b}` → `a.b` (group 1). */
const REF = String.raw`\$!?\{?([A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)*)\}?`;
/** `"text"` (1), `'text'` (2), a number or a boolean (3). */
const LIT = String.raw`(?:"([^"]*)"|'([^']*)'|(-?\d+(?:\.\d+)?|true|false))`;

const METHOD_RE = new RegExp(String.raw`^${REF}\.(equalsIgnoreCase|contains)\(\s*${LIT}\s*\)$`);
const COMPARE_RE = new RegExp(String.raw`^${REF}\s*(==|!=|>|<)\s*${LIT}$`);
const TRUTHY_RE = new RegExp(String.raw`^${REF}$`);
const FALSY_RE = new RegExp(String.raw`^!\s*${REF}$`);
const LOOP_RE = new RegExp(String.raw`^\$\{?([A-Za-z_]\w*)\}?\s+in\s+${REF}$`);
/** `#if(…)`: the keyword (1, kept as written: `#if`, `#{elseif}`) and its arguments (2). */
const DIRECTIVE_RE = /^(#\{?[a-zA-Z]+\}?)\s*\(([\s\S]*)\)\s*$/;

/** Row with how its value was written, so an untouched row prints back the same. */
type Row = ConditionRow & { quoted?: boolean };

/** Split on `&&` / `||` outside quotes and parentheses; null when there's nothing to split. */
function splitTerms(expr: string): { terms: string[]; joins: ('and' | 'or')[] } | null {
  const terms: string[] = [];
  const joins: ('and' | 'or')[] = [];
  let depth = 0;
  let quote = '';
  let from = 0;
  for (let i = 0; i < expr.length; i++) {
    const c = expr[i];
    if (quote) {
      if (c === quote) quote = '';
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (depth === 0 && (expr.startsWith('&&', i) || expr.startsWith('||', i))) {
      terms.push(expr.slice(from, i).trim());
      joins.push(c === '&' ? 'and' : 'or');
      from = i + 2;
      i++;
    }
  }
  if (quote || depth) return null;
  terms.push(expr.slice(from).trim());
  return { terms, joins };
}

const literal = (m: RegExpExecArray, at: number): { value: string; quoted: boolean } =>
  m[at] !== undefined ? { value: m[at], quoted: true } : m[at + 1] !== undefined ? { value: m[at + 1], quoted: true } : { value: m[at + 2], quoted: false };

function parseTerm(term: string): Omit<Row, 'join'> | null {
  let m = METHOD_RE.exec(term);
  if (m) return { variable: m[1], op: m[2] as ConditionOp, ...literal(m, 3) };
  m = COMPARE_RE.exec(term);
  if (m) return { variable: m[1], op: m[2] as ConditionOp, ...literal(m, 3) };
  m = TRUTHY_RE.exec(term);
  if (m) return { variable: m[1], op: 'truthy', value: '' };
  m = FALSY_RE.exec(term);
  if (m) return { variable: m[1], op: 'falsy', value: '' };
  return null;
}

const quote = (v: string) => (v.includes('"') ? `'${v}'` : `"${v}"`);
const isBare = (v: string) => /^(-?\d+(?:\.\d+)?|true|false)$/.test(v);

function formatTerm(row: Row): string {
  const ref = `$${row.variable.trim() || 'variable'}`;
  const v = row.value ?? '';
  switch (row.op) {
    case 'truthy':
      return ref;
    case 'falsy':
      return `!${ref}`;
    case 'equalsIgnoreCase':
    case 'contains':
      return `${ref}.${row.op}(${quote(v)})`;
    default: {
      const bare = row.quoted === true ? false : row.quoted === false ? isBare(v) : isBare(v.trim());
      return `${ref} ${row.op} ${bare ? v.trim() : quote(v)}`;
    }
  }
}

export const velocityGrammar: TemplateGrammar = {
  parseCondition(code) {
    const d = DIRECTIVE_RE.exec(code.trim());
    if (!d || !/^#\{?(if|elseif)\}?$/.test(d[1])) return null;
    const split = splitTerms(d[2].trim());
    if (!split || split.terms.some((t) => !t)) return null;
    const rows: Row[] = [];
    for (let i = 0; i < split.terms.length; i++) {
      const term = parseTerm(split.terms[i]);
      if (!term) return null;
      rows.push({ ...term, join: i ? split.joins[i - 1] : 'and' });
    }
    return rows;
  },

  formatCondition(code, rows) {
    const d = DIRECTIVE_RE.exec(code.trim());
    const keyword = d ? d[1] : '#if';
    const expr = rows
      .map((row, i) => `${i ? (row.join === 'or' ? ' || ' : ' && ') : ''}${formatTerm(row)}`)
      .join('');
    return `${keyword}(${expr || '$condition'})`;
  },

  parseLoop(code) {
    const d = DIRECTIVE_RE.exec(code.trim());
    if (!d || !/^#\{?foreach\}?$/.test(d[1])) return null;
    const m = LOOP_RE.exec(d[2].trim());
    return m ? { item: m[1], list: m[2] } : null;
  },

  formatLoop(code, loop) {
    const d = DIRECTIVE_RE.exec(code.trim());
    const keyword = d ? d[1] : '#foreach';
    return `${keyword}($${loop.item.trim() || 'item'} in $${loop.list.trim() || 'items'})`;
  },
};
