/**
 * Ignore comments for the code view's checks (like `eslint-disable`):
 *
 *   <!-- mah-ignore-next-line -->                 every problem on the next line
 *   <!-- mah-ignore-next-line html-semantics -->  only these rules (space separated)
 *   <!-- mah-ignore css-gap mah/unknown-tag -->   these rules in the whole file
 *
 * A rule is what the problem list shows: a Compatibility feature
 * (`html-semantics`), a .mah check (`mah/unknown-tag`), a CSS lint
 * (`css/unknownProperties`), or a whole group: `compat`, `mah`, `css`.
 * .mah leaves comments out of its output and Studio's drops these
 * (`dropIgnoreComments`), so they never reach the inbox.
 * Errors that block Apply (broken tags, compile errors) can't be ignored.
 *
 * Pure: no Monaco.
 */

export type IgnoreGroup = 'compat' | 'mah' | 'css' | 'velocity';

/** A problem's rule id and its group. */
export interface RuleRef {
  rule: string;
  group: IgnoreGroup;
}

/** Is a problem on `line` (1-based) with this rule ignored? */
export type IgnoreCheck = (line: number, ref: RuleRef) => boolean;

const DIRECTIVE = /<!--\s*mah-ignore(-next-line)?(?=[\s-])((?:(?!-->)[\s\S])*)-->/g;
const ALL = '*';

const matches = (wanted: Set<string>, ref: RuleRef) =>
  wanted.has(ALL) || wanted.has(ref.group) || wanted.has(ref.rule) || Array.from(wanted).some((w) => ref.rule.startsWith(`${w}/`));

export function ignoreRules(src: string): IgnoreCheck {
  const file = new Set<string>();
  const byLine = new Map<number, Set<string>>();
  let line = 1;
  let at = 0;
  const lineAt = (offset: number) => {
    for (; at < offset; at++) if (src.charCodeAt(at) === 10) line++;
    return line;
  };
  const re = new RegExp(DIRECTIVE.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const rules = m[2].trim().split(/[\s,]+/).filter(Boolean);
    const list = rules.length ? rules : [ALL];
    if (m[1]) {
      const target = lineAt(m.index + m[0].length) + 1;
      const set = byLine.get(target) || new Set<string>();
      list.forEach((r) => set.add(r));
      byLine.set(target, set);
    } else list.forEach((r) => file.add(r));
  }
  if (!file.size && !byLine.size) return () => false;
  return (ln, ref) => matches(file, ref) || (byLine.has(ln) && matches(byLine.get(ln)!, ref));
}

/** The code without its ignore comments (and without the line, when one has it to itself). */
export const dropIgnoreComments = (src: string): string =>
  src.includes('mah-ignore') ? src.replace(new RegExp(`^[ \\t]*${DIRECTIVE.source}[ \\t]*\\r?\\n|${DIRECTIVE.source}`, 'gm'), '') : src;

/** The comment that ignores `rule` on the line below it, indented like that line. */
export function ignoreNextLineComment(rule: string, indent = ''): string {
  return `${indent}<!-- mah-ignore-next-line ${rule} -->\n`;
}

/** A rule id from a Monaco marker (`owner` + `code`), as the problem list and ignore comments name it. */
export function ruleOfMarker(marker: { owner?: string; code?: string | { value: string }; source?: string }): RuleRef {
  const code = typeof marker.code === 'object' && marker.code ? marker.code.value : marker.code;
  switch (marker.owner) {
    case 'email-compat':
      return { rule: code || 'compat', group: 'compat' };
    case 'mah-css':
      return { rule: code ? `css/${code}` : 'css', group: 'css' };
    case 'mah':
      return { rule: code || 'mah', group: 'mah' };
    default:
      return { rule: code || String(marker.owner || 'velocity'), group: 'velocity' };
  }
}
