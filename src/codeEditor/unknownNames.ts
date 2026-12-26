/**
 * Hints for names nothing in the project has: a class without a rule in any
 * stylesheet, a `$variable` the test data doesn't give. Only when the project
 * knows its classes or its data, and never for what Velocity makes up. Pure.
 */
import { lexVelocity } from '../templating/velocity';
import type { CompletionContext } from './completions';
import type { Diagnostic } from './diagnostics';
import { type KnownNames, madeVariables, ownClassNames } from './knownNames';
import { type SourceTag, sourceTags } from './sourceTags';
import { meant } from './tagActions';
import { scanVm } from './vmBlocks';

/* ---------- classes ---------- */

function classHints(tags: SourceTag[], src: string, known: KnownNames, ctx: CompletionContext): Diagnostic[] {
  const own = new Set(ownClassNames(src));
  const has = (name: string) => known.classes!.has(name) || own.has(name) || !!known.classStarts?.some((s) => name.startsWith(s));
  const out: Diagnostic[] = [];
  let names: string[] | undefined;
  for (const tag of tags) {
    if (tag.closing) continue;
    for (const a of tag.attrs) {
      if (a.name !== 'class' || !a.value || a.valueFrom === undefined) continue;
      // Velocity's own words out of the way; a word it touches is half a name.
      const code = lexVelocity(a.value).filter((t) => t.kind !== 'text');
      for (const m of a.value.matchAll(/[^\s]+/g)) {
        const from = m.index;
        const to = from + m[0].length;
        if (code.some((t) => t.start <= to && t.end >= from) || !/^-?[A-Za-z_][\w-]*$/.test(m[0]) || has(m[0])) continue;
        names ??= [...new Set([...(ctx.classes ?? []).map((c) => c.name), ...own])];
        const fix = m[0].length > 3 ? meant(m[0], names) : undefined;
        const start = a.valueFrom + from;
        out.push({
          severity: 'info', code: 'mah/unknown-class', source: '.mah', start, end: start + m[0].length,
          message: `No stylesheet has .${m[0]}${fix ? `. Did you mean ${fix}?` : ''}`,
          ...(fix ? { fix: { title: `Change to ${fix}`, text: fix } } : {}),
        });
      }
    }
  }
  return out;
}

/* ---------- variables ---------- */

/** Java gives these, or Velocity itself. */
const GIVEN = new Set('foreach velocityCount velocityHasNext bodyContent template macro define evaluate math number date esc display convert alternator class context link list loop sorter field render text log params request session response application page screen system null'.split(' '));
/** `$a.b.c`, up to a call or an index. */
const REF = /\$(!?)(\{?)([A-Za-z_]\w*)((?:\.[A-Za-z_]\w*(?![\w(]))*)(\.?\w*\()?/g;

/** `Name` and `name` are one to a Java getter. */
const same = (key: string) => key[0].toLowerCase() + key.slice(1);
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const keyIn = (o: Record<string, unknown>, key: string) => (Object.prototype.hasOwnProperty.call(o, key) ? key : Object.keys(o).find((k) => same(k) === same(key)));

/** Where a path stops being in the data: the place of that name, and what is there instead. Undefined when a case has it. */
function lost(path: string[], cases: Record<string, unknown>[]): { at: number; keys: string[] } | undefined {
  let at = 0;
  const keys = new Set<string>();
  for (const data of cases) {
    let here: unknown = data;
    let k = 0;
    for (; k < path.length && isObject(here); k++) {
      const key = keyIn(here, path[k]);
      if (key === undefined) break;
      here = here[key];
    }
    // A list, text or nothing: what Java has there isn't told by the data.
    if (k === path.length || !isObject(here)) return undefined;
    if (k > at) {
      at = k;
      keys.clear();
    }
    if (k === at) Object.keys(here).forEach((key) => keys.add(key));
  }
  return { at, keys: [...keys] };
}

/** The parts of the source Velocity prints values in: not comments, not stylesheets. */
function quietRanges(src: string): [number, number][] {
  const out: [number, number][] = [];
  for (const m of src.matchAll(/<!--(?!\[vm\s|\s*\[if|<!)[\s\S]*?-->|<(style|script)\b[\s\S]*?<\/\1\s*>|#\[\[[\s\S]*?\]\]#|#\*[\s\S]*?\*#|##[^\n]*/gi)) out.push([m.index, m.index + m[0].length]);
  return out;
}

function variableHints(src: string, known: KnownNames): Diagnostic[] {
  const made = new Set([...(known.made ?? []), ...madeVariables(src)]);
  const quiet = quietRanges(src);
  const asked = scanVm(src).directives.filter((d) => d.keyword === 'if' || d.keyword === 'elseif');
  let q = 0;
  let c = 0;
  const seen = new Set<string>();
  const missing = new Set<string>();
  const found: { hint: Diagnostic; sure: boolean }[] = [];
  for (const m of src.matchAll(REF)) {
    while (q < quiet.length && quiet[q][1] <= m.index) q++;
    if (q < quiet.length && m.index >= quiet[q][0]) continue;
    if (src[m.index - 1] === '\\') continue;
    const [, bang, brace, root, rest, call] = m;
    if (GIVEN.has(root) || made.has(root)) continue;
    const path = [root, ...rest.split('.').filter(Boolean)];
    const gone = lost(path, known.data!);
    if (!gone) {
      seen.add(root);
      continue;
    }
    // `$util.format(…)`: an object of the Java side.
    if (call && gone.at === 0) continue;
    missing.add(root);
    while (c < asked.length && asked[c].end <= m.index) c++;
    const inCondition = c < asked.length && m.index >= asked[c].start;
    const name = path[gone.at];
    const start = m.index + 1 + bang.length + brace.length + path.slice(0, gone.at).join('.').length + (gone.at ? 1 : 0);
    const fix = name.length > 3 ? meant(name, gone.at ? gone.keys : [...gone.keys, ...made]) : undefined;
    // `$!name` and `#if($name)` are ready for it not to be there.
    if (!fix && (bang || inCondition)) continue;
    found.push({
      sure: !!fix,
      hint: {
        severity: 'info', code: 'mah/unknown-variable', source: 'Velocity', start, end: start + name.length,
        message: `The test data has no $${path.slice(0, gone.at + 1).join('.')}${fix ? `. Did you mean ${fix}?` : ''}`,
        ...(fix ? { fix: { title: `Change to ${fix}`, text: fix } } : {}),
      },
    });
  }
  // Data with only a few of the names in it is just begun: it doesn't tell what is missing.
  const complete = seen.size >= missing.size;
  return found.filter((f) => f.sure || complete).map((f) => f.hint);
}

export function unknownNames(src: string, ctx: CompletionContext, tags = sourceTags(src)): Diagnostic[] {
  const known = ctx.names;
  if (!known) return [];
  return [...(known.classes?.size ? classHints(tags, src, known, ctx) : []), ...(known.data?.length ? variableHints(src, known) : [])];
}
