/**
 * Is what stands in `#if(…)`, `#foreach(…)` or `#set(…)` something Velocity
 * can read? Follows Java's grammar (1.7 and 2.x: words like `and` and `eq`,
 * lists, maps, ranges, `$a-b` names) and says where it goes wrong, with the
 * right way of writing it when that is clear. Pure.
 */
export interface ExpressionProblem {
  message: string;
  /** Offsets in the text checked. */
  start: number;
  end: number;
  fix?: string;
}

interface Tok {
  t: 'value' | 'word' | 'op';
  s: string;
  start: number;
  end: number;
}

class Wrong extends Error {
  constructor(readonly problem: ExpressionProblem) {
    super(problem.message);
  }
}
const wrong = (message: string, at: { start: number; end: number }, fix?: string): never => {
  throw new Wrong({ message, start: at.start, end: at.end, ...(fix ? { fix } : {}) });
};

const SPACE = /\s*/y;
const NUMBER = /\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\.\d+/y;
const WORD = /[A-Za-z_][\w-]*/y;
const REF_HEAD = /\$!?(?:\{|[A-Za-z_][\w-]*)/y;
const REF_MORE = /(?:\??\.[A-Za-z_][\w-]*)|[([]/y;
/** Longest first. */
const OPS = ['==', '!=', '<=', '>=', '&&', '||', '..', '<', '>', '!', '+', '-', '*', '/', '%', '=', '(', ')', '[', ']', '{', '}', ',', ':'];
const WORD_OPS = new Set(['and', 'or', 'eq', 'ne', 'lt', 'gt', 'le', 'ge']);
const CONSTANTS = new Set(['true', 'false', 'null']);
const BINARY = new Set(['==', '!=', '<=', '>=', '&&', '||', '<', '>', '+', '-', '*', '/', '%']);
/** Two signs that are one, written wrong. */
const MEANT: [RegExp, string][] = [
  [/!\s+=(?!=)|!==|<>/y, '!='],
  [/&\s+&|&(?!&)/y, '&&'],
  [/\|\s+\||\|(?!\|)/y, '||'],
  [/<\s+=(?!=)|=</y, '<='],
  [/>\s+=(?!=)|=>/y, '>='],
  [/={3,}|=\s+=|=(?!=)/y, '=='],
];

const at = (re: RegExp, s: string, i: number): string | undefined => {
  re.lastIndex = i;
  return re.exec(s)?.[0];
};

/** The end of the group opening at `i`, strings skipped; -1 when it stays open. */
function groupEnd(s: string, i: number): number {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (c === '"' || c === "'") {
      j = s.indexOf(c, j + 1);
      if (j < 0) return -1;
    } else if (c === '(' || c === '[' || c === '{') depth++;
    else if ((c === ')' || c === ']' || c === '}') && !--depth) return j + 1;
  }
  return -1;
}

function tokens(s: string, condition: boolean): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const push = (t: Tok['t'], end: number) => {
    out.push({ t, s: s.slice(i, end), start: i, end });
    i = end;
  };
  for (;;) {
    i += at(SPACE, s, i)!.length;
    if (i >= s.length) return out;
    const c = s[i];
    if (c === '"' || c === "'") {
      const end = s.indexOf(c, i + 1);
      if (end < 0) wrong(`This text has no closing ${c}`, { start: i, end: s.length });
      push('value', end + 1);
      continue;
    }
    if (c === '$') {
      const head = at(REF_HEAD, s, i);
      if (!head) wrong('$ needs a name after it, like $name', { start: i, end: i + 1 });
      let j = i + head!.length;
      if (head!.endsWith('{')) {
        j = groupEnd(s, j - 1);
        if (j < 0) wrong('${ is never closed: add }', { start: i, end: s.length });
      }
      for (let more = at(REF_MORE, s, j); more; more = at(REF_MORE, s, j)) {
        const opens = more === '(' || more === '[';
        // `$name(` isn't a call: only `$name.method(`.
        if (more === '(' && !/\.[\w-]+$/.test(s.slice(i, j))) break;
        const end = opens ? groupEnd(s, j) : j + more.length;
        if (end < 0) wrong(`${more} is never closed: add ${more === '(' ? ')' : ']'}`, { start: j, end: s.length });
        j = end;
      }
      push('value', j);
      continue;
    }
    const number = at(NUMBER, s, i);
    if (number && !s.startsWith('..', i)) {
      push('value', i + number.length);
      continue;
    }
    const word = at(WORD, s, i);
    if (word) {
      push('word', i + word.length);
      continue;
    }
    if (condition)
      for (const [re, right] of MEANT) {
        const typed = at(re, s, i);
        if (typed) wrong(`${typed} isn't a comparison Velocity knows. Did you mean ${right}?`, { start: i, end: i + typed.length }, right);
      }
    const op = OPS.find((o) => s.startsWith(o, i));
    if (!op) wrong(`Velocity can't read ${c} here`, { start: i, end: i + 1 });
    push('op', i + op!.length);
  }
}

const BRACED = /\$!?\{[A-Za-z_][\w-]*/y;
/** `a ? 'x' : 'y'`, as JavaScript has it. */
const TERNARY = /^\s*([\s\S]+?)\s*\?\s*('[^']*'|"[^"]*"|[\w$.-]+)\s*:\s*('[^']*'|"[^"]*"|[\w$.-]+)\s*$/;

/**
 * What is wrong in the `${…}` from `i` to `end`: Java's Velocity takes a name
 * there and what follows from it, and stops at anything else.
 */
export function referenceProblem(src: string, i: number, end: number): ExpressionProblem | null {
  const name = at(BRACED, src, i);
  if (!name || src[end - 1] !== '}' || src.slice(i, end).includes('{{')) return null;
  let j = i + name.length;
  for (let more = at(REF_MORE, src, j); more; more = at(REF_MORE, src, j)) {
    const next = more === '(' || more === '[' ? groupEnd(src, j) : j + more.length;
    if (next < 0) return null;
    j = next;
  }
  // `${name|'none'}`: what is printed without it.
  if (j >= end - 1 || src[j] === '|') return null;
  const m = TERNARY.exec(src.slice(src.indexOf('{', i) + 1, end - 1));
  if (!m) return { message: `Velocity can't read this: only a name goes in the braces, like ${name}}`, start: i, end };
  const text = (s: string) => (/^['"]/.test(s) ? s.slice(1, -1) : /^[A-Za-z_]/.test(s) ? `$${s}` : s);
  const other = text(m[3]);
  const condition = m[1].replace(/(^|[\s(!&|=<>])(?!(?:true|false|null|and|or|not|eq|ne|lt|gt|le|ge)\b)([A-Za-z_])/g, '$1$$$2');
  return { message: 'Velocity has no a ? b : c: write #if', start: i, end, fix: `#if(${condition})${text(m[2])}${other ? `#{else}${other}` : ''}#end` };
}

/** What is wrong with the inside of `#keyword(…)`; null when nothing is, or when it can't be told. */
export function expressionProblem(text: string, keyword: 'if' | 'elseif' | 'foreach' | 'set'): ExpressionProblem | null {
  // A component's prop, or signs written as entities: not ours to judge.
  if (text.includes('{{') || /&#?\w+;/.test(text)) return null;
  const all = { start: 0, end: text.length };
  try {
    const condition = keyword === 'if' || keyword === 'elseif';
    if (!text.trim())
      wrong(condition ? `#${keyword} has no condition: write it in the brackets, like #${keyword}($name)` : keyword === 'foreach' ? '#foreach has no list: write #foreach($item in $items)' : '#set has nothing to set: write #set($name = "value")', all);
    const toks = tokens(text, condition);
    let p = 0;
    const last = () => toks[toks.length - 1];
    const isOp = (s: string) => toks[p]?.t === 'op' && toks[p].s === s;
    const need = (s: string, open: Tok) => (isOp(s) ? p++ : wrong(`${open.s} is never closed: add ${s}`, toks[p] ?? open));
    const list = (close: string, open: Tok, item: () => void) => {
      if (!isOp(close))
        do item();
        while (isOp(',') && ++p);
      need(close, open);
    };
    const value = (): void => {
      while (isOp('!') || isOp('-') || (toks[p]?.t === 'word' && toks[p].s === 'not')) p++;
      const tok = toks[p];
      if (!tok) wrong(`Something is missing after ${last().s}`, last());
      if (tok.t === 'value') return void p++;
      if (tok.t === 'word') {
        if (CONSTANTS.has(tok.s)) return void p++;
        if (WORD_OPS.has(tok.s)) wrong(`Something is missing before ${tok.s}`, tok);
        wrong(`${tok.s} is neither a $variable nor text. Text needs quotes: "${tok.s}"`, tok, `"${tok.s}"`);
      }
      if (tok.s === '(') {
        p++;
        expression();
        return void need(')', tok);
      }
      if (tok.s === '[') {
        p++;
        return list(']', tok, () => {
          expression();
          if (isOp('..')) {
            p++;
            expression();
          }
        });
      }
      if (tok.s === '{') {
        p++;
        return list('}', tok, () => {
          expression();
          need(':', { ...tok, s: 'A map entry' });
          expression();
        });
      }
      wrong(`Something is missing before ${tok.s}`, tok);
    };
    const expression = (): void => {
      value();
      while (toks[p] && ((toks[p].t === 'op' && BINARY.has(toks[p].s)) || (toks[p].t === 'word' && WORD_OPS.has(toks[p].s)))) {
        p++;
        value();
      }
    };
    if (!condition) {
      const name = toks[0];
      if (name.t !== 'value' || name.s[0] !== '$') wrong(`#${keyword} starts with a $variable: ${keyword === 'set' ? '#set($name = "value")' : '#foreach($item in $items)'}`, name);
      const link = toks[1];
      const linked = keyword === 'set' ? link?.t === 'op' && link.s === '=' : link?.t === 'word' && link.s === 'in';
      if (!linked) {
        const right = keyword === 'set' ? '=' : 'in';
        wrong(`${link ? `${link.s} should be` : 'Then comes'} ${right}: ${keyword === 'set' ? '#set($name = "value")' : '#foreach($item in $items)'}`, link ?? name, link && (link.s === '==' || link.s === ':') ? right : undefined);
      }
      p = 2;
    }
    expression();
    const rest = toks[p];
    if (rest) wrong(rest.t === 'op' ? `${rest.s} doesn't belong here` : `Something is missing between ${toks[p - 1].s} and ${rest.s}: && or ==?`, rest);
    return null;
  } catch (err) {
    if (err instanceof Wrong) return err.problem;
    throw err;
  }
}
