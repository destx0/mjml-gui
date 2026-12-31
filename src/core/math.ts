/**
 * Sums as people type them: `24*2`, `600/3 - 16`, `(12 + 4) × 2px`, `50% of
 * 600`, `18pt in px`. Units go along; two different lengths meet in the first
 * one. Null for anything that isn't a sum (a name, a plain number, a list of
 * values), so a field can keep it as it is. No `eval`.
 */
export interface Sum {
  num: number;
  unit: string;
}

/** One of each in px: 96 to the inch, and the email's usual 16px text. */
const PX: Record<string, number> = { px: 1, pt: 96 / 72, pc: 16, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, em: 16, rem: 16 };
/** `1,000` and `12,500.5` have grouping commas; `1,5` and `0,125` a decimal one. */
const TOKEN = /\s*(?:([1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?(?![\d,])|\d+(?:[.,]\d+)?|[.,]\d+)\s*(px|pt|pc|in|cm|mm|rem|em|%)?(?![a-wyz\d])|(\bof\b|[-+*/()×÷−x]))/iy;

type Token = Sum | string;

const GROUPED = /^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/;
const number = (text: string) => Number(GROUPED.test(text) ? text.replace(/,/g, '') : text.replace(',', '.'));

function tokens(text: string): Token[] | null {
  const out: Token[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    if (!text.slice(TOKEN.lastIndex).trim()) break;
    const m = TOKEN.exec(text);
    if (!m) return null;
    if (m[1]) out.push({ num: number(m[1]), unit: (m[2] || '').toLowerCase() });
    else out.push({ '×': '*', x: '*', X: '*', '÷': '/', '−': '-' }[m[3]] || m[3].toLowerCase());
  }
  return out;
}

const convert = (v: Sum, unit: string): Sum | null => (v.unit === unit ? v : PX[v.unit] && PX[unit] ? { num: (v.num * PX[v.unit]) / PX[unit], unit } : null);
/** Six digits are plenty, and hide 0.1 + 0.2. */
const tidy = (v: Sum): Sum | null => (Number.isFinite(v.num) ? { num: Number(v.num.toFixed(6)), unit: v.unit } : null);

/** `text` as a sum, or null. With `from`, one that starts with + * or / goes on from that value (`*2`, `+8`). */
export function sum(text: string, from?: Sum): Sum | null {
  const to = /^(.+?)\s+(?:in|to|as)\s+(px|pt|pc|in|cm|mm|rem|em)\s*$/i.exec(text);
  if (to) {
    const v = value(to[1], from, true);
    const out = v && convert(v.unit ? v : { ...v, unit: 'px' }, to[2].toLowerCase());
    return out && tidy(out);
  }
  const v = value(text.replace(/=\s*$/, ''), from);
  return v && tidy(v);
}

function value(text: string, from?: Sum, plain = false): Sum | null {
  const list = tokens(text);
  if (!list?.length) return null;
  if (typeof list[0] === 'string' && '+*/'.includes(list[0])) {
    if (!from) return null;
    list.unshift(from);
  }
  // `-5` and `12px` are values, not sums.
  const signs = list.filter((t, i) => typeof t === 'string' && (i > 0 || t !== '-'));
  if (!plain && !signs.length) return null;

  let at = 0;
  const next = () => list[at];
  const take = (signsWanted: string) => (typeof next() === 'string' && signsWanted.split(' ').includes(next() as string) ? (list[at++] as string) : null);

  const one = (): Sum | null => {
    if (take('-')) {
      const v = one();
      return v && { ...v, num: -v.num };
    }
    if (take('(')) {
      const v = add();
      return v && take(')') ? v : null;
    }
    const v = next();
    if (!v || typeof v === 'string') return null;
    at++;
    return v;
  };
  const times = (): Sum | null => {
    let a = one();
    for (let sign = a && take('* / of'); a && sign; sign = take('* / of')) {
      const b: Sum | null = one();
      if (!b) return null;
      if (sign === '/') {
        // 600px / 200px is a plain 3.
        const same = b.unit ? convert(b, a.unit) : b;
        if (!same || (b.unit && !a.unit)) return null;
        a = { num: a.num / same.num, unit: b.unit ? '' : a.unit };
      } else if (a.unit === '%') a = { num: (a.num * b.num) / 100, unit: b.unit };
      else if (b.unit === '%') a = { num: (a.num * b.num) / 100, unit: a.unit };
      else if (sign === 'of' || (a.unit && b.unit)) return null;
      else a = { num: a.num * b.num, unit: a.unit || b.unit };
    }
    return a;
  };
  const add = (): Sum | null => {
    let a = times();
    for (let sign = a && take('+ -'); a && sign; sign = take('+ -')) {
      const b = times();
      if (!b) return null;
      const by = sign === '+' ? 1 : -1;
      // 600 - 10%: less a tenth, as on a calculator.
      if (b.unit === '%' && a.unit !== '%') a = { num: a.num * (1 + (by * b.num) / 100), unit: a.unit };
      else if (!a.unit || !b.unit) a = { num: a.num + by * b.num, unit: a.unit || b.unit };
      else {
        const same = convert(b, a.unit);
        if (!same) return null;
        a = { num: a.num + by * same.num, unit: a.unit };
      }
    }
    return a;
  };
  const out = add();
  return out && at === list.length ? out : null;
}

export const sumText = (v: Sum): string => `${v.num}${v.unit}`;

/** To the nearest `step`, without the digits 0.1 + 0.2 leaves behind. */
export const round = (n: number, step: number): number => {
  const decimals = (String(step).split('.')[1] || '').length;
  return parseFloat((Math.round(n / step) * step).toFixed(decimals));
};
