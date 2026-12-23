/** What a line of Velocity is, and whether a branch it opens is empty. Imports nothing of the editor: the types use it. */
import type { Component } from 'grapesjs';

export type DirectiveKind = 'if' | 'elseif' | 'else' | 'foreach' | 'end' | 'set' | 'comment' | 'other';

export function directiveKind(code: string): DirectiveKind {
  const s = String(code || '').trim();
  if (/^##|^#\*/.test(s)) return 'comment';
  if (/^#\{?elseif\}?\b/i.test(s)) return 'elseif';
  if (/^#\{?else\}?\b/i.test(s)) return 'else';
  if (/^#\{?if\}?\b/i.test(s)) return 'if';
  if (/^#\{?foreach\}?\b/i.test(s)) return 'foreach';
  if (/^#\{?end\}?\b/i.test(s)) return 'end';
  if (/^#\{?set\}?\b/i.test(s)) return 'set';
  return 'other';
}

const code = (c: Component) => String(c.get('mahValue') ?? '');

/** A line that opens a branch with nothing in it: what comes next is its `#else` or `#end`. */
export function isEmptyBranch(cmp: Component | undefined): boolean {
  if (!cmp || !['if', 'elseif', 'else', 'foreach'].includes(directiveKind(code(cmp)))) return false;
  const next = cmp.parent()?.components().at(cmp.index() + 1);
  return !!next && ['elseif', 'else', 'end'].includes(directiveKind(code(next)));
}
