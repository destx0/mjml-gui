/**
 * What Velocity Tools give a template on the Java side: `$math` and
 * `$number`, there for every template and for derived values.
 */

const num = (v: unknown): number | null => {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const n = parseFloat(String(v ?? '').replace(/,/g, ''));
  return isFinite(n) ? n : null;
};
const both = (a: unknown, b: unknown, f: (x: number, y: number) => number) => {
  const x = num(a);
  const y = num(b);
  return x === null || y === null ? null : f(x, y);
};

/** `$math`, like Velocity Tools' MathTool (numbers may be strings, as in the XML). */
export const MATH_TOOL = {
  add: (a: unknown, b: unknown) => both(a, b, (x, y) => x + y),
  sub: (a: unknown, b: unknown) => both(a, b, (x, y) => x - y),
  mul: (a: unknown, b: unknown) => both(a, b, (x, y) => x * y),
  div: (a: unknown, b: unknown) => both(a, b, (x, y) => (y === 0 ? NaN : x / y)),
  mod: (a: unknown, b: unknown) => both(a, b, (x, y) => x % y),
  max: (a: unknown, b: unknown) => both(a, b, Math.max),
  min: (a: unknown, b: unknown) => both(a, b, Math.min),
  abs: (a: unknown) => (num(a) === null ? null : Math.abs(num(a)!)),
  round: (a: unknown) => (num(a) === null ? null : Math.round(num(a)!)),
  floor: (a: unknown) => (num(a) === null ? null : Math.floor(num(a)!)),
  ceil: (a: unknown) => (num(a) === null ? null : Math.ceil(num(a)!)),
  roundTo: (d: unknown, a: unknown) => {
    const n = num(a);
    const p = 10 ** (num(d) ?? 0);
    return n === null ? null : Math.round(n * p) / p;
  },
  /** Lenient: "65 years 133 days" → 65. */
  toNumber: (a: unknown) => num(a),
  toInteger: (a: unknown) => (num(a) === null ? null : Math.trunc(num(a)!)),
};

/** `$number.format("#,##0.00", $x)`, like NumberTool (common patterns only). */
export const NUMBER_TOOL = {
  format: (pattern: unknown, value: unknown) => {
    const n = num(value);
    if (n === null) return value;
    const p = String(pattern);
    const named: Record<string, string> = { number: '#,##0.###', integer: '#,##0', currency: '#,##0.00', percent: '#,##0%' };
    const pat = named[p] || p;
    const pct = pat.endsWith('%');
    const dec = /\.(0*)(#*)/.exec(pat);
    const v = pct ? n * 100 : n;
    const s = v.toLocaleString('en-GB', {
      minimumFractionDigits: dec ? dec[1].length : 0,
      maximumFractionDigits: dec ? dec[1].length + dec[2].length : 0,
      useGrouping: pat.includes(','),
    });
    return pct ? `${s}%` : s;
  },
};

