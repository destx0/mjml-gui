/**
 * What is broken in an email's own HTML and Velocity, for the code editor's
 * Error Lens (the .mah compiler does this for `.mah`): an `#if` or `#foreach`
 * with no `#end`, an `#end` or `#else` with nothing to belong to, a tag never
 * closed, a closing tag with nothing to close.
 *
 * Emails are cut up on purpose, so it only speaks when sure: tags inside
 * Outlook's conditional comments are left alone (ghost tables open in one
 * and close in another), an `#if` counts as its first branch (every branch
 * may open the same row), and tags HTML closes by itself aren't reported.
 */
import { Tok, tokenize } from './beautify';
import type { Diagnostic, ValidationError } from './diagnostics';
import { velocityProblems } from './vmBlocks';

/** HTML ends these by itself. */
const OPTIONAL = new Set(['p', 'li', 'dt', 'dd', 'option', 'html', 'head', 'body', 'tbody', 'thead', 'tfoot', 'colgroup']);

type Open = Extract<Tok, { t: 'open' }>;

/** `</a>>`: the second `>` belongs to nothing, and every inbox shows it. */
export function strayBrackets(src: string, isOff: (rule: string) => boolean = () => false): Diagnostic[] {
  if (isOff('html/stray-bracket') || !/>>/.test(src)) return [];
  const toks = tokenize(src);
  return toks.flatMap((tok, i): Diagnostic[] => {
    const before = toks[i - 1];
    if (tok.t !== 'text' || tok.ws || tok.raw[0] !== '>' || (before?.t !== 'close' && before?.t !== 'open')) return [];
    const end = tok.start + /^>+/.exec(tok.raw)![0].length;
    return [{ severity: 'warning', message: 'Extra >: every inbox shows it as text', start: tok.start, end, source: 'HTML', code: 'html/stray-bracket', fix: { title: 'Remove it', text: '' } }];
  });
}

export function checkHtml(src: string): ValidationError[] {
  const out: ValidationError[] = [];
  const toks = tokenize(src);
  const report = (tok: Tok, message: string, code: string, level: 'error' | 'warning', end = tok.end) =>
    out.push({ message, code, level, start: tok.start, end, source: 'HTML' });

  velocityProblems(src).forEach((d) => out.push({ ...d, level: 'error' }));
  // Which branch is which is a guess then: tags can't be told.
  if (out.length) return out;

  /* Tags, as if every #if took its first branch. */
  const stack: Open[] = [];
  /** Where each open #if's first branch ended (tokens are skipped until its #end). */
  let skipping = 0;
  let inConditional = false;
  const closed = (tok: Open) => OPTIONAL.has(tok.name) || report(tok, `<${tok.name}> is never closed`, 'html/unclosed', 'warning', Math.min(tok.end, tok.start + tok.name.length + 1));
  for (const tok of toks) {
    if (tok.t === 'condOpen') inConditional = true;
    else if (tok.t === 'condClose') inConditional = false;
    if (tok.t === 'vtl') {
      if (skipping) {
        if (tok.kind === 'open') skipping++;
        else if (tok.kind === 'end') skipping--;
      } else if (tok.kind === 'mid') skipping = 1;
      continue;
    }
    if (skipping || inConditional) continue;
    if (tok.t === 'open' && !tok.void) stack.push(tok);
    else if (tok.t === 'close') {
      let i = stack.length - 1;
      while (i >= 0 && stack[i].name !== tok.name) i--;
      if (i < 0) {
        if (!OPTIONAL.has(tok.name)) report(tok, `</${tok.name}> closes nothing`, 'html/stray-close', 'warning');
        continue;
      }
      stack.splice(i).slice(1).forEach(closed);
    }
  }
  stack.forEach(closed);
  return out;
}
