/** Where in the code each CSS rule is: a browser says which rules there are, not where they came from. */
export interface RuleAt {
  selector: string;
  /** Inside an @media or the like. */
  nested: boolean;
  line: number;
  body: string;
}

/** A selector as one can compare it: a browser writes `a>b` as `a > b`. */
export const plainSelector = (s: string) =>
  s.replace(/\s+/g, ' ').replace(/\s*([>+~,()[\]=])\s*/g, '$1').replace(/["']/g, '').replace(/::?(before|after|first-line|first-letter)\b/gi, ':$1').trim().toLowerCase();

/** The same length, so places stay: comments and Velocity's own lines are no CSS. */
const blank = (s: string) => s.replace(/[^\n]/g, ' ');
const clean = (css: string) =>
  css.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, blank).replace(/<!--|-->/g, blank).replace(/##[^\n]*/g, blank).replace(/#\{?(?:if|elseif|else|end|foreach|set)\b\}?(?:[ \t]*\((?:[^()\n]|\([^()\n]*\))*\))?/g, blank);

export function rulesIn(source: string): RuleAt[] {
  const out: RuleAt[] = [];
  const starts = [0];
  for (let i = source.indexOf('\n'); i >= 0; i = source.indexOf('\n', i + 1)) starts.push(i + 1);
  const lineAt = (at: number) => {
    let [lo, hi] = [0, starts.length - 1];
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= at) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
  for (const m of source.matchAll(/(<style\b[^>]*>)([\s\S]*?)<\/style/gi)) {
    const base = m.index + m[1].length;
    const css = clean(m[2]);
    let from = 0;
    let depth = 0;
    for (let i = 0; i < css.length; i++) {
      const c = css[i];
      if (c === ';') from = i + 1;
      else if (c === '}') {
        depth = Math.max(0, depth - 1);
        from = i + 1;
      } else if (c === '{') {
        const name = css.slice(from, i);
        const at = base + from + (name.length - name.trimStart().length);
        from = i + 1;
        if (/^\s*@(media|supports|layer|container)\b/i.test(name)) {
          depth++;
          continue;
        }
        const end = css.indexOf('}', i);
        const stop = end < 0 ? css.length : end;
        if (!name.trim().startsWith('@')) out.push({ selector: plainSelector(name), nested: depth > 0, line: lineAt(at), body: css.slice(i + 1, stop).toLowerCase() });
        i = stop;
        from = stop + 1;
      }
    }
  }
  return out;
}

/** The line of a rule that sets `prop`, the `nth` of those with its selector; null when it isn't in the code. */
export function ruleLine(rules: RuleAt[], selector: string, nested: boolean, prop: string, nth: number): number | null {
  const own = plainSelector(selector);
  // `margin-top` may be written as `margin`.
  const family = prop.split('-')[0];
  const alike = rules.filter((r) => r.selector === own && r.nested === nested);
  const sets = alike.filter((r) => r.body.includes(family));
  return (sets[nth] ?? sets[sets.length - 1] ?? alike[alike.length - 1])?.line ?? null;
}

/** How strong a selector is, as one number: ids, then classes and attributes, then tags. */
export function strength(selector: string): number {
  const plain = selector.replace(/:where\([^)]*\)/g, '').replace(/:(?:not|is|has)\(/g, ' ');
  const count = (re: RegExp) => (plain.match(re) ?? []).length;
  const elements = count(/::[\w-]+/g) + count(/(?:^|[\s>+~(])[a-z][\w-]*/gi);
  return count(/#[\w-]+/g) * 1e6 + (count(/\.[\w-]+/g) + count(/\[[^\]]*\]/g) + count(/(?<!:):[\w-]+/g)) * 1e3 + elements;
}
