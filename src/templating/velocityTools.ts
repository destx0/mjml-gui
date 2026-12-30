/**
 * What Velocity Tools give a template on the Java side: `$math` and
 * `$number`, there for every template and for derived values; `$date`,
 * `$esc` and `$display` where a template calls them (their names are often
 * values of its own: `$date`).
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

const NAMED: Record<string, string> = { number: '#,##0.###', integer: '#,##0', currency: '#,##0.00', percent: '#,##0%' };
const unquote = (s: string) => s.replace(/'([^']*)'/g, (_, t: string) => t || "'");

const formatNumber = (pattern: unknown, value: unknown) => {
  const n = num(value);
  if (n === null) return value;
  const pat = (NAMED[String(pattern)] || String(pattern)).split(';')[0];
  // Text around the digits (`£#,##0.00`, `0.0'x'`) is written as it is.
  const m = /^((?:'[^']*'|[^#0,.'])*)([#0,.]+)([\s\S]*)$/.exec(pat);
  if (!m) return pat;
  const [, before, digits, after] = m;
  const [whole, part = ''] = digits.split('.');
  const v = after.includes('%') ? n * 100 : n;
  const s = Math.abs(v).toLocaleString('en-GB', {
    minimumIntegerDigits: Math.max(1, (whole.match(/0/g) || []).length),
    minimumFractionDigits: (part.match(/0/g) || []).length,
    maximumFractionDigits: part.length,
    useGrouping: whole.includes(','),
    // As DecimalFormat rounds: 0.125 is 0.12, 0.375 is 0.38.
    roundingMode: 'halfEven',
  } as Intl.NumberFormatOptions);
  return `${v < 0 && /[1-9]/.test(s) ? '-' : ''}${unquote(before)}${s}${unquote(after)}`;
};

/** `$number.format('#,##0.00', $x)`, like NumberTool (common patterns only). Single quotes: in double ones `##` starts a comment. */
export const NUMBER_TOOL = {
  format: formatNumber,
  number: (v: unknown) => formatNumber('number', v),
  integer: (v: unknown) => formatNumber('integer', v),
  currency: (v: unknown) => formatNumber('currency', v),
  percent: (v: unknown) => formatNumber('percent', v),
  toNumber: (v: unknown) => num(v),
};

/* ---------- $date ---------- */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pad = (n: number, size: number) => String(n).padStart(size, '0');

/** A date from what sample data holds: a Date, milliseconds, `2026-12-30`, `30/12/2026`, `30 December 2026`… */
export function toDate(v: unknown): Date | null {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  if (typeof v === 'number') return new Date(v);
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (/^\d{12,}$/.test(s)) return new Date(Number(s));
  const time = /[T ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(s);
  const [h, m, sec] = time ? [Number(time[1]), Number(time[2]), Number(time[3] || 0)] : [0, 0, 0];
  const make = (y: number, mo: number, d: number) => {
    const out = new Date(y, mo - 1, d, h, m, sec);
    return out.getMonth() === mo - 1 && out.getDate() === d ? out : null;
  };
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  // With a zone, it is a moment; without one, that day here.
  if (iso) return time && /(?:Z|[+-]\d{2}:?\d{2})$/.test(s) && !isNaN(Date.parse(s)) ? new Date(s) : make(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const day = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(s);
  if (day) return make(Number(day[3]), Number(day[2]), Number(day[1]));
  return /[a-z]{3}/i.test(s) && /\d{4}/.test(s) && !isNaN(Date.parse(s)) ? new Date(s) : null;
}

/** SimpleDateFormat's letters, in English. */
function formatDate(pattern: string, d: Date): string {
  const zone = -d.getTimezoneOffset();
  const offset = (colon: string) => `${zone < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(zone) / 60), 2)}${colon}${pad(Math.abs(zone) % 60, 2)}`;
  return pattern.replace(/'([^']*)'|([A-Za-z])\2*/g, (run, quoted: string | undefined, c: string) => {
    if (quoted !== undefined) return quoted || "'";
    const n = run.length;
    switch (c) {
      case 'y':
      case 'Y':
      case 'u':
        return n === 2 ? pad(d.getFullYear() % 100, 2) : pad(d.getFullYear(), n);
      case 'M':
      case 'L':
        return n > 3 ? MONTHS[d.getMonth()] : n === 3 ? MONTHS[d.getMonth()].slice(0, 3) : pad(d.getMonth() + 1, n);
      case 'd':
        return pad(d.getDate(), n);
      case 'E':
        return n > 3 ? DAYS[d.getDay()] : DAYS[d.getDay()].slice(0, 3);
      case 'H':
        return pad(d.getHours(), n);
      case 'k':
        return pad(d.getHours() || 24, n);
      case 'h':
        return pad(d.getHours() % 12 || 12, n);
      case 'K':
        return pad(d.getHours() % 12, n);
      case 'm':
        return pad(d.getMinutes(), n);
      case 's':
        return pad(d.getSeconds(), n);
      case 'S':
        return pad(d.getMilliseconds(), n);
      case 'a':
        return d.getHours() < 12 ? 'AM' : 'PM';
      case 'Z':
        return offset('');
      case 'X':
        return zone ? offset(n > 2 ? ':' : '') : 'Z';
      case 'z':
        return zone ? `GMT${offset(':')}` : 'GMT';
      default:
        return run;
    }
  });
}

const DATE_STYLE: Record<string, string> = { short: 'dd/MM/yyyy', medium: 'd MMM yyyy', long: 'd MMMM yyyy', full: 'EEEE, d MMMM yyyy' };
const TIME_STYLE: Record<string, string> = { short: 'HH:mm', medium: 'HH:mm:ss', long: 'HH:mm:ss z', full: 'HH:mm:ss z' };
function datePattern(name: string): string {
  const p = name.trim();
  if (/^iso$/i.test(p)) return "yyyy-MM-dd'T'HH:mm:ssZ";
  const m = /^(default|short|medium|long|full)(?:_(date|time))?$/i.exec(p);
  if (!m) return p;
  const style = m[1].toLowerCase() === 'default' ? 'medium' : m[1].toLowerCase();
  return m[2] ? (m[2].toLowerCase() === 'date' ? DATE_STYLE : TIME_STYLE)[style] : `${DATE_STYLE[style]}, ${TIME_STYLE[style]}`;
}

/** `$date`, like DateTool: UK styles for `medium`, `long`… A value that is no date is given back as it is. */
export const DATE_TOOL = {
  get: (pattern: unknown) => formatDate(datePattern(String(pattern)), new Date()),
  format: (pattern: unknown, value: unknown = new Date()) => {
    const d = toDate(value);
    return d ? formatDate(datePattern(String(pattern)), d) : value;
  },
  getDate: () => new Date(),
  getSystemDate: () => new Date(),
  getSystemTime: () => Date.now(),
  toDate: (a: unknown, b?: unknown) => toDate(b === undefined ? a : b),
  getYear: (v: unknown = new Date()) => toDate(v)?.getFullYear() ?? null,
  /** From 0, as Java's Calendar counts. */
  getMonth: (v: unknown = new Date()) => toDate(v)?.getMonth() ?? null,
  getDay: (v: unknown = new Date()) => toDate(v)?.getDate() ?? null,
};

/* ---------- $esc ---------- */

const escXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const LATIN: Record<string, string> = { '\u00a0': 'nbsp', '£': 'pound', '©': 'copy', '®': 'reg', '€': 'euro', '™': 'trade', '–': 'ndash', '—': 'mdash', '‘': 'lsquo', '’': 'rsquo', '“': 'ldquo', '”': 'rdquo', '…': 'hellip', '•': 'bull', 'é': 'eacute', 'è': 'egrave', 'ü': 'uuml', 'ö': 'ouml', 'ä': 'auml' };
const escJava = (s: string) => s.replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t');
const text = (f: (s: string) => string) => (v: unknown) => (v === null || v === undefined ? null : f(String(v)));

/** `$esc`, like EscapeTool. */
export const ESC_TOOL = {
  html: text((s) => escXml(s).replace(/[\u0080-\uffff]/g, (c) => (LATIN[c] ? `&${LATIN[c]};` : c))),
  xml: text((s) => escXml(s).replace(/'/g, '&apos;')),
  javascript: text((s) => escJava(s).replace(/'/g, "\\'").replace(/\//g, '\\/')),
  java: text(escJava),
  sql: text((s) => s.replace(/'/g, "''")),
  url: text((s) => encodeURIComponent(s).replace(/%20/g, '+').replace(/[!'()~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)),
  d: '$', dollar: '$',
  h: '#', hash: '#',
  q: '"', quote: '"',
  s: "'", singleQuote: "'",
  e: '!', exclamation: '!',
  n: '\n', newline: '\n',
  b: '\\', backslash: '\\',
};

/* ---------- $display ---------- */

const items = (v: unknown): unknown[] => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : v === null || v === undefined ? [] : [v]);

/** `$display`, like DisplayTool. */
export const DISPLAY_TOOL = {
  alt: (v: unknown, other: unknown = 'null') => (v === null || v === undefined ? other : v),
  list: (v: unknown, delimiter: unknown = ', ', last: unknown = delimiter === ', ' ? ' and ' : delimiter) => {
    const all = items(v).map(String);
    return all.length < 2 ? all.join('') : `${all.slice(0, -1).join(String(delimiter))}${last}${all[all.length - 1]}`;
  },
  truncate: (v: unknown, max: unknown = 30, suffix: unknown = '...') => {
    const limit = num(max) ?? 30;
    const s = String(v ?? '');
    return v === null || v === undefined ? null : s.length <= limit ? s : `${s.slice(0, Math.max(0, limit - String(suffix).length))}${suffix}`;
  },
  capitalize: text((s) => s.charAt(0).toUpperCase() + s.slice(1)),
  uncapitalize: text((s) => s.charAt(0).toLowerCase() + s.slice(1)),
  plural: (n: unknown, one: unknown, many?: unknown) => {
    const word = String(one ?? '');
    if (Math.abs(num(n) ?? 0) === 1) return word;
    if (many !== undefined) return many;
    return /[^aeiou]y$/i.test(word) ? `${word.slice(0, -1)}ies` : /(?:s|x|z|ch|sh)$/i.test(word) ? `${word}es` : `${word}s`;
  },
  space: (n: unknown = 1) => ' '.repeat(Math.min(1000, Math.max(0, num(n) ?? 1))),
  br: text((s) => s.replace(/\r?\n/g, '<br />\n')),
  stripTags: text((s) => s.replace(/<[^>]*>/g, '')),
  cell: (v: unknown, size: unknown = 30) => String(v ?? '').slice(0, num(size) ?? 30).padEnd(num(size) ?? 30),
};

/** Tools whose names templates also use for values: only there where one of these is asked of them. */
const SHY = { date: DATE_TOOL, esc: ESC_TOOL, display: DISPLAY_TOOL } as const;
const shyCall = Object.entries(SHY).map(([name, tool]) => {
  const calls = Object.entries(tool).filter(([, v]) => typeof v === 'function').map(([k]) => k);
  const values = Object.entries(tool).filter(([, v]) => typeof v !== 'function').map(([k]) => k);
  return `${name}\\.(?:(?:${calls.join('|')})\\(${values.length ? `|(?:${values.join('|')})(?![\\w(])` : ''})`;
}).join('|');

/** A reference that is a tool's, so no value the data should give. */
export const TOOL_CALL = new RegExp(`^\\$!?\\{?(?:(?:math|number)\\.\\w+\\(|${shyCall})`);
const SHY_CALL = new RegExp(`\\$!?\\{?(?:${shyCall})`);

/** The tools a template can use; values of the same name win. */
export function toolsFor(code: string): Record<string, unknown> {
  return { math: MATH_TOOL, number: NUMBER_TOOL, ...(SHY_CALL.test(code) ? pick(code) : {}) };
}
function pick(code: string) {
  return Object.fromEntries(Object.entries(SHY).filter(([name]) => new RegExp(`\\$!?\\{?${name}\\.`).test(code)));
}
