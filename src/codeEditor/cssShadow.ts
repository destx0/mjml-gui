/**
 * The CSS of a source by itself, for Monaco's linter: every offset stays, so
 * its markers fit the source. Velocity becomes what CSS can read: a variable
 * a word as long, a directive the space it took. What only Velocity can tell
 * (which of two branches, a property's name) says nothing wrong.
 */
import { closingQuote, velocityBlock, velocityEnd } from '../mah/velocityText';

const space = (s: string) => s.replace(/[^\n]/g, ' ');

/** `css` with its Velocity out of the way; `attr`: a `style="…"`, where `##` is no note. */
export function blankVelocity(css: string, attr = false): string {
  if (!/[$#]|\{\{/.test(css)) return css;
  const out = css.split('');
  const put = (from: number, to: number, text: string) => {
    for (let i = from; i < to; i++) out[i] = text[i - from];
  };
  /** Names a variable is part of, and declarations in a condition: where they are. */
  const made: [number, number][] = [];
  const conditional: [number, number][] = [];
  const word = (from: number, to: number) => {
    put(from, to, 'x'.repeat(to - from));
    made.push([from, to]);
  };

  const walk = (from: number, to: number) => {
    /** A declaration or rule can begin here. */
    let fresh = true;
    for (let i = from; i < to; ) {
      const c = css[i];
      if (/\s/.test(c)) {
        i++;
        continue;
      }
      if (css.startsWith('/*', i)) {
        const close = css.indexOf('*/', i + 2);
        i = close < 0 ? to : close + 2;
        continue;
      }
      if (css.startsWith('{{', i) && /^\{\{[^}\n]*\}\}/.test(css.slice(i, to))) {
        const end = css.indexOf('}}', i) + 2;
        word(i, end);
        i = end;
        fresh = false;
        continue;
      }
      const note = c === '#' && (css[i + 1] === '#' || css[i + 1] === '*');
      const end = note && attr ? -1 : velocityEnd(css, i);
      if (end <= i || end > to) {
        fresh = c === ';' || c === '{' || c === '}';
        i++;
        continue;
      }
      const next = end + /^\s*/.exec(css.slice(end, to))![0].length;
      if (c === '$') {
        const gap = css.slice(end, next);
        const stop = css.slice(next, to).search(/[{;}]/);
        const selector = stop >= 0 && css[next + stop] === '{';
        // `$styles;`, `$css` on a line of its own: CSS we don't see.
        if (fresh && css[next] !== ':' && (next >= to || css[next] === ';' || css[next] === '}' || (gap && (!selector || (gap.includes('\n') && !/[{,]/.test(css[next])))))) {
          put(i, end, space(css.slice(i, end)));
          if (css[next] === ';') out[next] = ' ';
          i = css[next] === ';' ? next + 1 : end;
        } else {
          word(i, end);
          i = end;
          fresh = false;
        }
        continue;
      }
      const block = velocityBlock(css, i);
      if (block && block.end <= to && css[block.end + /^\s*/.exec(css.slice(block.end, to))![0].length] === ':') {
        // `#if($a)width#{else}height#end: 1px`
        put(i, block.end, space(css.slice(i, block.end)));
        word(block.end - 4, block.end);
        i = block.end;
        fresh = false;
        continue;
      }
      if (block && block.end <= to) {
        const [first] = block.branches;
        const whole = css.slice(i, block.end);
        if (fresh) {
          put(i, block.end, space(whole));
          for (const b of block.branches) {
            put(b.from, b.to, css.slice(b.from, b.to));
            conditional.push([b.from, b.to]);
            walk(b.from, b.to);
          }
        } else {
          // In a value: one of them.
          put(i, block.end, space(whole));
          put(first.from, first.to, css.slice(first.from, first.to));
          walk(first.from, first.to);
        }
        i = block.end;
        continue;
      }
      put(i, end, space(css.slice(i, end)));
      i = end;
    }
  };
  walk(0, css.length);
  if (!made.length && !conditional.length) return out.join('');

  // A property with a name CSS can't check, or that may stand twice: one of our own, `--xxx`.
  const text = out.join('');
  const own = (from: number, to: number) => put(from, to, `--${'x'.repeat(Math.max(0, to - from - 2))}`);
  const within = (list: [number, number][], from: number, to: number) => list.some(([a, b]) => a < to && b > from);
  for (const m of text.matchAll(/(^|[;{}\s])(-?[A-Za-z_][\w-]*)(?=\s*:)/g)) {
    const from = m.index + m[1].length;
    const to = from + m[2].length;
    if (within(made, from, to)) own(from, to);
    else if (within(conditional, from, to) && to - from > 2) {
      const open = Math.max(text.lastIndexOf('{', from), 0);
      const close = text.indexOf('}', to);
      const rule = text.slice(open, close < 0 ? text.length : close);
      if ((rule.match(new RegExp(`(^|[;{}\\s])${m[2]}\\s*:`, 'gi')) ?? []).length > 1) own(from, to);
    }
  }
  return out.join('');
}

/**
 * A CSS document the same length (and line layout) as `src`: the content of
 * each `<style>`, each inline `style="…"` as `x{…}`, everything else blanked.
 */
export function cssShadow(src: string): string {
  const out = src.replace(/[^\n]/g, ' ').split('');
  const copy = (from: number, to: number, attr = false) => {
    const text = blankVelocity(src.slice(from, to), attr);
    for (let i = 0; i < text.length; i++) out[from + i] = text[i];
  };
  const styleRanges: [number, number][] = [];
  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi;
  let st: RegExpExecArray | null;
  while ((st = styleRe.exec(src))) {
    const from = st.index + st[0].indexOf('>') + 1;
    const to = from + st[1].length;
    copy(from, to);
    styleRanges.push([from, to]);
  }
  const re = /(\sstyle)(\s*=\s*)(["'])/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const at = m.index;
    if (styleRanges.some(([a, b]) => at >= a && at < b)) continue;
    const before = src.lastIndexOf('<!--', at);
    if (before >= 0 && src.indexOf('-->', before) > at) continue; // inside a comment
    const eq = at + m[1].length;
    const quote = eq + m[2].length;
    const close = closingQuote(src, m[3], quote + 1);
    if (close < 0) break;
    re.lastIndex = close + 1;
    if (!src.slice(quote + 1, close).trim()) continue;
    out[eq] = 'x';
    out[quote] = '{';
    copy(quote + 1, close, true);
    out[close] = '}';
  }
  return out.join('');
}
