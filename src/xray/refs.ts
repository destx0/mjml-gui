/** How an agent names things, and what it can ask of them by name. */
import { type Reader, contrast, cornersText, height, hex, letters, marginOf, parseColor, round, width } from './facts';
import { edgesOf } from './edges';
import { gapBetween, neighbours, ragged } from './gaps';
import { AskError, type Drawn, type Email } from './engine';
import type { Item, Run } from './types';

export const KINDS = ['text', 'button', 'image', 'box', 'line'];

/**
 * `12` or `#12`; `S4`; `button`, `button "Review plan"`, `"Review plan"`;
 * `css:.cta`. Everything it names, in this view.
 */
export function pick(email: Email, view: Drawn, ref: string | number): Item[] {
  const q = String(ref).trim();
  let m = /^#?(\d+)$/.exec(q);
  if (m) {
    if (+m[1] < 1 || +m[1] > email.numbers.size) throw new AskError(`No #${m[1]}: this email has 1 to ${email.numbers.size}. For a thing that says ${m[1]}: text "${m[1]}".`);
    return view.items.filter((i) => i.n === +m![1]);
  }
  if ((m = /^s(\d+)$/i.exec(q))) {
    const s = email.sections[+m[1] - 1];
    if (!s) throw new AskError(`No section ${q}: this email has S1 to S${email.sections.length}.`);
    return view.items.filter((i) => s.items.includes(i.n));
  }
  if (/^css:/i.test(q)) {
    let els: Element[];
    try {
      els = Array.from(view.doc.querySelectorAll(q.slice(4).trim()));
    } catch {
      throw new AskError(`"${q.slice(4).trim()}" is not a CSS selector.`);
    }
    // The thing itself, or what is in it.
    const own = view.items.filter((i) => els.some((e) => e === i.el || (i.kind !== 'box' && i.el.contains(e) && i.kind === 'button')));
    return own.length ? own : view.items.filter((i) => els.some((e) => e.contains(i.el)));
  }
  m = /^(?:(text|button|image|box|line)s?)?\s*(?:"([^"]*)"|“([^”]*)”|'([^']*)')?$/i.exec(q);
  // Words without quotes: all of it, or a kind and then the words.
  if (!m && q) {
    const kind = /^(text|button|image|box|line)s?\s+(.+)$/i.exec(q);
    const whole = view.items.some((i) => i.name.toLowerCase().includes(q.toLowerCase()));
    m = (kind && !whole ? ['', kind[1], kind[2]] : ['', '', q]) as unknown as RegExpExecArray;
  }
  if (!m || !q) throw new AskError(`Can't read "${q}". Name a thing by number (12), section (S4), kind (${KINDS.join(', ')}), words (button "Review plan") or css:.class.`);
  const words = (m[2] ?? m[3] ?? m[4] ?? '').toLowerCase();
  const list = view.items.filter((i) => (!m![1] || i.kind === m![1].toLowerCase()) && (!words || i.name.toLowerCase().includes(words)));
  const exact = list.filter((i) => i.name.toLowerCase() === words);
  return words && exact.length ? exact : words && !m[1] ? list.filter((i) => i.kind !== 'box') : list;
}

export const refHelp = 'A thing: its number (12), its kind and words (button "Review plan"), only words ("Review plan"), a section (S4), or css:.class';

/* ---------- properties ---------- */

export const sidesText = (p: number[]) => {
  const [t, r, b, l] = p.map(round);
  return t === b && r === l ? (t === r ? String(t) : `${t} ${r}`) : `${t} ${r} ${b} ${l}`;
};

export type Props = Record<string, string | number | null>;

/** The names `where`, `check` and `inspect` know, each with its value. */
export function propsOf(rd: Reader, view: Drawn, it: Item): Props {
  const run = it.runs[0];
  const [pt, pr, pb, pl] = it.padding.map(round);
  const [mt, mr, mb, ml] = marginOf(rd, it.el).map(round);
  const near = neighbours(view.items).get(it);
  const gap = (o?: Item) => {
    const g = o && gapBetween(rd, it, o, view.items);
    return g && !ragged(g) ? g.px : null;
  };
  const edges = edgesOf(rd, it, view.items);
  return {
    width: round(width(it.box)),
    height: round(height(it.box)),
    left: round(it.box.l),
    right: round(view.width / view.scale - it.box.r),
    top: round(it.box.t),
    'edge-left': edges.left,
    'edge-right': edges.right,
    ...(run
      ? {
          'font-size': run.size,
          'line-height': run.line,
          'font-weight': run.weight,
          'font-family': run.family,
          color: run.color,
          'text-align': it.align,
          lines: new Set(it.lines.map((l) => Math.round(l.t / 4))).size,
          ...looks(run),
        }
      : {}),
    background: it.fill.color,
    corners: cornersText(it.corners),
    padding: sidesText(it.padding),
    'padding-top': pt,
    'padding-right': pr,
    'padding-bottom': pb,
    'padding-left': pl,
    'margin-top': mt,
    'margin-right': mr,
    'margin-bottom': mb,
    'margin-left': ml,
    border: it.border || 'none',
    'border-width': Math.max(...['top', 'right', 'bottom', 'left'].map((s) => round(rd.border(it.el, s)))),
    shadow: it.shadow ? rd.css(it.el).boxShadow : 'none',
    ...(it.kind === 'image' ? { alt: it.alt ?? null, src: it.src ?? null } : {}),
    ...(it.href !== undefined ? { href: it.href } : {}),
    'gap-below': gap(near?.below),
    'gap-right': gap(near?.right),
  };
}

const looks = (run: Run): Props => ({
  contrast: run.on && /^#[0-9A-F]{6}$/.test(run.color) && /^#[0-9A-F]{6}$/.test(run.on) ? contrast(run.color, run.on) : null,
  'font-style': run.italic ? 'italic' : 'normal',
  'text-decoration': run.decoration || 'none',
  'text-transform': run.transform || 'none',
  'letter-spacing': run.spacing,
});

/** The same for each style of its text: words in the middle can be smaller, paler or another link. */
export function propsPerStyle(rd: Reader, view: Drawn, it: Item): { words: string; props: Props }[] {
  const first = propsOf(rd, view, it);
  const out = [{ words: '', props: first }];
  const had = new Set([JSON.stringify(first)]);
  for (const run of it.runs) {
    // Made tiny to hide it, or a blank.
    if (run.size < 2 || !letters(run.text)) continue;
    const props: Props = {
      ...first,
      'font-size': run.size,
      'line-height': run.line,
      'font-weight': run.weight,
      'font-family': run.family,
      color: run.color,
      ...looks(run),
      ...(run.href !== undefined ? { href: run.href } : {}),
    };
    const key = JSON.stringify(props);
    if (had.has(key)) continue;
    had.add(key);
    out.push({ words: run.text, props });
  }
  return out;
}

/** Every name `propsOf` gives something for. */
const NAMES = ['width', 'height', 'left', 'right', 'top', 'edge-left', 'edge-right', 'font-size', 'line-height', 'font-weight', 'font-family', 'font-style', 'color', 'text-align', 'text-decoration', 'text-transform', 'letter-spacing', 'lines', 'contrast', 'background', 'corners', 'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'border', 'border-width', 'shadow', 'alt', 'src', 'href', 'gap-below', 'gap-right'];
/** Something one can ask for, or an error that says what there is: a slip must not read as "none found". */
export function known(prop: string): void {
  if (NAMES.includes(prop) || CSS.supports(prop, 'inherit')) return;
  throw new AskError(`No property "${prop}". Known: ${NAMES.join(', ')}, or any CSS property.`);
}
/** One of `NAMES`, or what the browser has for that CSS property, its lengths in email px. Undefined: a thing of this kind has none. */
export function valueOf(view: Drawn, it: Item, props: Props, prop: string): string | number | null | undefined {
  if (prop in props) return props[prop];
  if (NAMES.includes(prop)) return undefined;
  const css = view.reader.css(it.el).getPropertyValue(prop);
  return /^-?[\d.]+px$/.test(css) ? round(view.reader.len(it.el, css)) : css || null;
}

const ALIAS: Record<string, string> = { colour: 'color', 'font-color': 'color', 'text-color': 'color', 'background-color': 'background', fill: 'background', 'border-radius': 'corners', radius: 'corners', family: 'font-family', size: 'font-size', weight: 'font-weight', align: 'text-align', gap: 'gap-below', 'box-shadow': 'shadow', 'text-decoration-line': 'text-decoration' };
export const propName = (name: string) => {
  const n = name.trim().toLowerCase().replace(/_/g, '-');
  return ALIAS[n] ?? n;
};

const colours = new Map<string, string>();
/** `white`, `rgb(…)`, `#abcd` as `#rrggbb`; anything that is no colour as it is. */
function colour(s: string): string {
  if (!/^(?:[a-z]{3,}|(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color)a?\(.*\)|#[0-9a-f]{3,8})$/.test(s) || /^(?:inherit|initial|unset|revert|currentcolor)$/.test(s)) return s;
  const had = colours.get(s);
  if (had !== undefined) return had;
  const is = typeof CSS !== 'undefined' && CSS.supports('color', s) ? hex(parseColor(s)).toLowerCase() : s;
  colours.set(s, is);
  return is;
}
const NUMBERS = /^-?[\d.]+(?: -?[\d.]+){0,3}$/;
/** `12 24` as the four sides it stands for; null for anything else. */
const four = (s: string): number[] | null => {
  if (!NUMBERS.test(s)) return null;
  const [a, b = a, c = a, d = b] = s.split(' ').map(Number);
  return [a, b, c, d];
};
/** Two values that are the same to the eye: half a pixel is none. */
export function alike(have: unknown, want: unknown): boolean {
  const [a, b] = [normal(have), normal(want)];
  if (a === b || (a === 'none' && b === '0') || (a === '0' && b === 'none')) return true;
  const [x, y] = [four(a), four(b)];
  return !!x && !!y && x.every((v, i) => Math.abs(v - y[i]) <= 0.5);
}

/** Values as written by an agent against values as read: `#fff` is `#FFFFFF`, `8px` is `8`, `bold` is `700`, `white` is `#ffffff`. */
export function normal(v: unknown): string {
  const s = String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/#([0-9a-f])([0-9a-f])([0-9a-f])(?![0-9a-f])/g, '#$1$1$2$2$3$3');
  if (s === 'bold') return '700';
  if (s === 'normal' || s === 'regular') return '400';
  if (s === 'transparent') return 'none';
  return colour(s.replace(/(\d)px\b/g, '$1'));
}

/** `font-size < 14`, `corners = 0`, `color != #333`, `alt missing`. */
export function condition(text: string): { prop: string; test: (v: string | number | null | undefined) => boolean } {
  const gone = /^([\w-]+)\s+(?:is\s+)?missing$/i.exec(text.trim());
  if (gone) return { prop: propName(gone[1]), test: (v) => v === null || v === undefined || v === '' };
  const m = /^([\w-]+)\s*(<=|>=|!=|=|<|>|contains)\s*(.+)$/i.exec(text.trim());
  if (!m) throw new AskError(`Can't read the condition "${text}". Examples: "font-size < 14", "corners = 0", "color != #333333", "alt missing".`);
  const [, name, op, raw] = m;
  const want = normal(raw.replace(/^["']|["']$/g, ''));
  if (/[<>]/.test(op) && Number.isNaN(parseFloat(want))) throw new AskError(`"${text}" needs a number after ${op}.`);
  return {
    prop: propName(name),
    test: (v) => {
      if (v === null || v === undefined) return false;
      const have = normal(v);
      if (op === '=') return have === want || (have !== '' && Number(have) === Number(want)) || (/ /.test(have) && alike(have, want));
      if (op === '!=') return have !== want && !(/ /.test(have) && alike(have, want));
      if (op.toLowerCase() === 'contains') return have.includes(want);
      const [a, b] = [parseFloat(have), parseFloat(want)];
      return op === '<' ? a < b : op === '>' ? a > b : op === '<=' ? a <= b : a >= b;
    },
  };
}
