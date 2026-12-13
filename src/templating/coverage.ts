/**
 * Branch coverage of sample data: which `#if` / `#elseif` / `#else` bodies
 * the scenarios reach, and data that reaches the ones they don't.
 *
 * The template is reduced to its directives with a marker in each branch
 * (text and output references dropped), so a scenario renders in well under
 * a millisecond and a search can try a few hundred data variants.
 */
import type { TemplateLanguage } from './types';

export interface Branch {
  /** Order in the template (marker number). */
  index: number;
  /** The directive as written: `#if($a == "x")`, `#else`… */
  text: string;
  name: 'if' | 'elseif' | 'else';
  /** Directives whose conditions decide this branch: enclosing ones, then its own chain. */
  deps: string[];
  /** Enclosing branches, outermost first. */
  parents: number[];
  /** Earlier branches of its own chain (they must not match). */
  siblings: number[];
}

export interface Skeleton {
  source: string;
  branches: Branch[];
}

export interface Coverage {
  branches: Branch[];
  /** Branch index → names of the scenarios that reach it. */
  hits: Map<number, string[]>;
  missed: Branch[];
}

const BRANCH = new Set(['if', 'elseif', 'else']);
const OPENERS = new Set(['if', 'foreach', 'macro', 'define']);
const marker = (i: number) => `\u2060cov${i}\u2060`;
const MARKERS = /\u2060cov(\d+)\u2060/g;

/** The directives of `src`, a marker after each branch opener. */
export function skeleton(lang: TemplateLanguage, src: string): Skeleton {
  const branches: Branch[] = [];
  const stack: { chain: string[]; ids: number[] }[] = [];
  let out = '';
  for (const t of lang.lex(src)) {
    if (t.kind !== 'directive') continue;
    const name = t.name || '';
    if (name === 'end') {
      stack.pop();
      out += '#{end}';
      continue;
    }
    if (BRANCH.has(name)) {
      if (name === 'if') stack.push({ chain: [], ids: [] });
      const top = stack[stack.length - 1];
      if (!top) continue;
      const index = branches.length;
      const siblings = [...top.ids];
      top.chain.push(t.text);
      top.ids.push(index);
      const deps = stack.flatMap((s) => s.chain);
      const parents = stack.slice(0, -1).flatMap((s) => s.ids.slice(-1));
      branches.push({ index, text: t.text, name: name as Branch['name'], deps, parents, siblings });
      out += (name === 'else' ? '#{else}' : t.text) + marker(index);
      continue;
    }
    if (OPENERS.has(name)) stack.push({ chain: [t.text], ids: [] });
    out += t.text;
  }
  return { source: out, branches };
}

/** Branch indexes one data set reaches (none if the template throws). */
export function reached(lang: TemplateLanguage, skel: Skeleton, data: Record<string, any>): Set<number> {
  const hit = new Set<number>();
  let text = '';
  try {
    text = lang.render(skel.source, data);
  } catch {
    return hit;
  }
  text.replace(MARKERS, (m, i) => (hit.add(Number(i)), m));
  return hit;
}

export function coverage(lang: TemplateLanguage, src: string, scenarios: { name: string; data: Record<string, any> }[]): Coverage {
  const skel = skeleton(lang, src);
  const hits = new Map<number, string[]>();
  for (const s of scenarios) reached(lang, skel, s.data).forEach((i) => (hits.get(i) || (hits.set(i, []), hits.get(i)!)).push(s.name));
  return { branches: skel.branches, hits, missed: skel.branches.filter((b) => !hits.has(b.index)) };
}

/** Values worth trying for the variables of a condition: its literals, booleans, empty. */
function candidates(texts: string[]): unknown[] {
  const out: unknown[] = [];
  const add = (v: unknown) => !out.some((o) => o === v) && out.push(v);
  for (const t of texts) {
    t.replace(/"((?:[^"\\]|\\.)*)"|'([^']*)'/g, (m, dq, sq) => (add(dq ?? sq), m));
    t.replace(/(^|[^\w$.])(-?\d+(?:\.\d+)?)(?![\w.])/g, (m, pre, num) => {
      const n = Number(num);
      [n, n + 1, n - 1].forEach(add);
      return m;
    });
  }
  ['true', 'false', true, false, '', 0, 1].forEach(add);
  return out;
}

function setPath(data: Record<string, any>, path: string, value: unknown): Record<string, any> {
  const copy = JSON.parse(JSON.stringify(data ?? {}));
  const parts = path.split('.');
  let o = copy;
  parts.slice(0, -1).forEach((p) => {
    if (!o[p] || typeof o[p] !== 'object') o[p] = {};
    o = o[p];
  });
  o[parts[parts.length - 1]] = value;
  return copy;
}

/**
 * How close `hit` is to reaching `b`: enclosing branches reached (outermost
 * first), then how far down its own chain the match is. Infinity: reached.
 */
function closeness(b: Branch, hit: Set<number>): number {
  if (hit.has(b.index)) return Infinity;
  let level = 0;
  while (level < b.parents.length && hit.has(b.parents[level])) level++;
  if (level < b.parents.length) return level * 1000;
  const at = b.siblings.findIndex((i) => hit.has(i));
  return level * 1000 + (at < 0 ? b.siblings.length : at);
}

/**
 * Data that reaches `branch`: a hill climb from each base, changing one
 * variable its conditions read at a time (then two) toward reaching its
 * enclosing branches and past its earlier siblings. Gives up after `budget`
 * renders.
 */
export function dataFor(lang: TemplateLanguage, skel: Skeleton, branch: Branch, bases: Record<string, any>[], budget = 600): Record<string, any> | null {
  const vars = Array.from(new Set(branch.deps.flatMap((d) => lang.variables(d))));
  if (!vars.length) return null;
  const values = candidates(branch.deps);
  let tries = 0;
  const score = (data: Record<string, any>) => (tries++, closeness(branch, reached(lang, skel, data)));
  for (const base of bases.length ? bases : [{}]) {
    let best = base;
    let bestScore = score(best);
    while (bestScore !== Infinity && tries < budget) {
      let next: Record<string, any> | null = null;
      let nextScore = bestScore;
      const tryData = (d: Record<string, any>) => {
        const sc = score(d);
        if (sc > nextScore) (next = d), (nextScore = sc);
        return sc === Infinity || tries >= budget;
      };
      single: for (const v of vars) for (const x of values) if (tryData(setPath(best, v, x))) break single;
      if (!next)
        pairs: for (let a = 0; a < vars.length; a++)
          for (let b = a + 1; b < vars.length; b++)
            for (const x of values) for (const y of values) if (tryData(setPath(setPath(best, vars[a], x), vars[b], y))) break pairs;
      if (!next) break;
      best = next;
      bestScore = nextScore;
    }
    if (bestScore === Infinity) return best;
  }
  return null;
}

/** A short scenario name for a branch: `condn7`, `else of ifNGRF`… */
export function branchLabel(lang: TemplateLanguage, b: Branch): string {
  const own = b.name === 'else' ? b.deps[b.deps.length - 2] || '' : b.text;
  const v = lang.variables(own)[0] || own.replace(/^#\{?\w+\}?\(?/, '').slice(0, 20);
  return b.name === 'else' ? `Not ${v}` : v;
}
