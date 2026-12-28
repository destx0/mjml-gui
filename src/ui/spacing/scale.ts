/**
 * Makes a stylesheet follow Settings → Appearance → Spacing: its paddings,
 * margins and gaps are multiplied, its bars and controls get taller or lower
 * by whole pixels. Components keep writing plain sizes (`height: 36px`,
 * `px-3`); this rewrites them, once, to sizes that read the variables below.
 *
 *   --mah-gap   what every distance is multiplied by
 *   --mah-ctl   added to buttons, fields and rows (24 to 31 px)
 *   --mah-bar   added to headers and other bars (32 to 48 px)
 *
 * Used for the app's own stylesheets (`spaced`, where they are put in the
 * page) and for Tailwind's and Svelte's (vite.config.mjs). Never for the email,
 * its previews or Monaco. No imports: the build config loads it too.
 */
const TAILWIND = /^(?:calc\(\s*var\(--spacing\)\s*\*\s*(-?[\d.]+)\s*\)|var\(--spacing\))$/;
const DISTANCE = /^(?:(?:padding|margin)(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?|(?:row-|column-)?gap)$/;
const HEIGHT = /^(?:min-)?height$/;
/** The sizes others are made of (looks.ts, headerCss.ts, designSystem.ts, inspector/css/shell.ts). */
const CONTROL_TOKEN = /^--(?:mj-(?:control-h|row-h|bar-h)|ds-ctl(?:-sm|-lg)?|mjml-status-h)$/;
const ONE_SIDE = /-(?:left|right|inline-(?:start|end))$/;
/** Room on one side for what lies over it, an icon or a button: it stays. */
const KEPT_ROOM = 18;

/** Split at spaces, not inside brackets. */
function parts(value: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let at = '';
  for (const c of value.trim()) {
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (/\s/.test(c) && !depth) {
      if (at) out.push(at);
      at = '';
    } else at += c;
  }
  if (at) out.push(at);
  return out;
}

function px(part: string): number | null {
  const plain = /^(-?[\d.]+)px$/.exec(part);
  if (plain) return Number(plain[1]);
  const tw = TAILWIND.exec(part);
  return tw ? 4 * Number(tw[1] ?? 1) : null;
}

const taller = (part: string, name: 'ctl' | 'bar') => `calc(${part} + var(--mah-${name}, 0px))`;

/** One declaration's value, following the setting; as it was where there is nothing to follow. */
export function scaleValue(prop: string, value: string): string {
  if (CONTROL_TOKEN.test(prop)) return px(value.trim()) ? taller(value.trim(), 'ctl') : value;
  if (prop === '--mj-topbar-h') return px(value.trim()) ? taller(value.trim(), 'bar') : value;
  if (HEIGHT.test(prop)) {
    const [size, ...rest] = parts(value);
    const n = px(size ?? '');
    return n === null || n < 24 || n > 48 ? value : [taller(size, n < 32 ? 'ctl' : 'bar'), ...rest].join(' ');
  }
  if (!DISTANCE.test(prop)) return value;
  const all = parts(value);
  const uneven = all.length > 3 && all[1] !== all[3];
  return all
    .map((part, i) => {
      // Tailwind's space-x and space-y: a distance times 0 or 1.
      if (part.includes('--tw-space-')) return `calc(${part} * var(--mah-gap, 1))`;
      const n = px(part);
      if (n === null || Math.abs(n) < 3) return part;
      if (n > KEPT_ROOM && (ONE_SIDE.test(prop) || (uneven && i % 2))) return part;
      return `calc(${part} * var(--mah-gap, 1))`;
    })
    .join(' ');
}

const DECLARATION = /(?<![\w-])((?:padding|margin)(?:-[a-z]+)*|(?:row-|column-)?gap|(?:min-)?height|--m[jh][a-z-]+|--ds-ctl[a-z-]*)(\s*:\s*)([^;{}()]*(?:\([^;{}]*\))?[^;{}()]*)(?=[;}])/g;

/** A whole stylesheet, as text. */
export const spaced = (css: string) => css.replace(DECLARATION, (_, prop: string, colon: string, value: string) => prop + colon + scaleValue(prop, value));
