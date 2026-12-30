/**
 * `#parse("footer.vm")` and `#include("terms.txt")`: the files a template
 * brings in. Java finds them through its resource loader; here a folder's
 * files are looked up by path, and what isn't found is shown as code (as a
 * `$name` without a value is) so it never just disappears.
 */
import { lexVelocity } from './velocity';

export type { IncludeFiles } from './types';

export interface VmInclude {
  /** Offsets of the directive. */
  start: number;
  end: number;
  kind: 'parse' | 'include';
  /** As written; null: from a value (`#parse($footer)`), so only known when it runs. */
  path: string | null;
}

/** The quoted names in the brackets, or null for anything that isn't one. */
const names = (args: string): (string | null)[] => {
  const out: (string | null)[] = [];
  for (const m of args.matchAll(/"([^"]*)"|'([^']*)'|\$!?\{?[A-Za-z_][^\s,)]*/g)) {
    const text = m[1] ?? m[2];
    out.push(text === undefined || (m[1] !== undefined && text.includes('$')) ? null : text);
  }
  return out;
};

export function includesIn(src: string): VmInclude[] {
  if (!/#\{?(?:parse|include)\b/.test(src)) return [];
  return lexVelocity(src).flatMap((t) => {
    if (t.kind !== 'directive' || (t.name !== 'parse' && t.name !== 'include')) return [];
    const kind = t.name;
    const args = t.text.slice(t.text.indexOf('(') + 1, -1);
    return names(args).map((path) => ({ start: t.start, end: t.end, kind, path }));
  });
}

const clean = (path: string) => {
  const out: string[] = [];
  for (const part of path.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
};

/**
 * Which of `paths` a template at `from` means by `name`: from the top of the
 * folder (as a resource loader reads it), then next to the template, then the
 * one file whose path ends so (`mail/parts/footer.vm` when the Java side's
 * root is higher up, or `footer.vm` when it is lower down).
 */
export function findInclude(name: string, from: string, paths: readonly string[]): string | undefined {
  const want = clean(name.replace(/^(?:classpath|file):/i, ''));
  if (!want) return undefined;
  if (paths.includes(want)) return want;
  const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/')) : '';
  const beside = clean(`${dir}/${name}`);
  if (paths.includes(beside)) return beside;
  const ending = paths.filter((p) => p.endsWith(`/${want}`) || want.endsWith(`/${p}`));
  return ending.length === 1 ? ending[0] : undefined;
}
