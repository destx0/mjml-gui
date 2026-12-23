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
import type { ValidationError } from './diagnostics';

/** HTML ends these by itself. */
const OPTIONAL = new Set(['p', 'li', 'dt', 'dd', 'option', 'html', 'head', 'body', 'tbody', 'thead', 'tfoot', 'colgroup']);
const NAME = /^#\{?([a-z]+)/;

type Open = Extract<Tok, { t: 'open' }>;

export function checkHtml(src: string): ValidationError[] {
  const out: ValidationError[] = [];
  const toks = tokenize(src);
  const report = (tok: Tok, message: string, code: string, level: 'error' | 'warning', end = tok.end) =>
    out.push({ message, code, level, start: tok.start, end, source: code.startsWith('velocity') ? 'Velocity' : 'HTML' });

  /* Velocity: every opener has its #end. */
  const blocks: { tok: Tok; name: string }[] = [];
  for (const tok of toks) {
    if (tok.t !== 'vtl') continue;
    const name = NAME.exec(tok.raw)?.[1] ?? '';
    if (tok.kind === 'open') blocks.push({ tok, name });
    else if (tok.kind === 'mid') {
      const top = blocks[blocks.length - 1];
      if (!top || (top.name !== 'if' && !(top.name === 'foreach' && name === 'else'))) report(tok, `#${name} has no #if to belong to`, 'velocity/stray', 'error');
    } else if (tok.kind === 'end' && !blocks.pop()) report(tok, '#end closes nothing: every #if and #foreach before it is already closed', 'velocity/stray', 'error');
  }
  blocks.forEach(({ tok, name }) => report(tok, `#${name} is never closed: add #end where it should stop`, 'velocity/unclosed', 'error'));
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
