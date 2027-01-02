/**
 * Gaps between neighbours. On the canvas (and in any browser) the bottom
 * margin of one block and the top margin of the next share the larger of the
 * two. In the email most margins are padding on a cell around the block (Word
 * drops a table's margins), and paddings add up: 24px under one box and 24px
 * over the next came out as 48px.
 *
 * Here the second one's top margin gives up what the first already leaves, so
 * the gap is the larger of the two in every client, and on every screen: where
 * an `@media` rule changes either margin, a generated class (`mah-tN`) sets
 * what's left there. Velocity branches count as "either could be above": only
 * what every one of them leaves is taken off.
 *
 * A margin at the end of a box and the box's own don't share: neither do they
 * on the canvas (a box holds its content's margins).
 */
import { selectAll } from 'css-select';
import { MahElement, MahNode, getAttr, hasAttr, isBlankText, isElement } from './ast';
import { CssItem, CssRule, Decl, desktopFrom, desktopQuery, longhands, makeAdapter, parseDecls, setStyle, specificity } from './css';
import { directiveKind } from './editor/directives';
import { MARK } from './marks';

type Spec = ReturnType<typeof specificity>;
/** A screen: no `@media` at all, up to a width, or (the email's own desktop styles) from one. */
interface Screen {
  max: number;
  min?: number;
}
interface MediaMargin {
  at: Screen;
  spec: Spec;
  order: number;
  decls: Decl[];
}
/** What a block that could be just above leaves under it, per screen; `pad`: as padding, so nothing merges by itself. */
interface Above {
  left: number[];
  pad: boolean;
}
type State = Above[];

const TEXT_BLOCK = /^(p|h[1-6])$/;
/** `hide-on`: hidden below a width (`mah-hm600`), or only shown there (`mah-hdt600`). */
const HIDE_CLASS = /(?:^|\s)mah-h(m|d)[a-z]?(\d+)(?:\s|$)/;
/** On a `<div>`: its first and last child's margins stay inside it. */
const HOLDS_MARGINS = /^(padding|border|height|min-height|max-height|overflow|float|position)(-|$)/;

/** Where a block's margins are written (`holder`), and the element a class for the cell around it goes on (`carrier`). */
export function marginHolder(n: MahElement): { holder: MahElement; carrier: MahElement; pad: boolean } | undefined {
  if (n.name === 'table') {
    const inside = (from: MahElement, depth: number): MahElement | undefined => (depth ? from.children.filter(isElement).map((c) => inside(c, depth - 1))[0] : from);
    if (hasAttr(n, MARK.box)) {
      const td = inside(n, 2);
      return td && { holder: td, carrier: n, pad: true };
    }
    if (hasAttr(n, MARK.btn)) {
      const a = inside(n, 3);
      return a && { holder: a, carrier: n, pad: true };
    }
    return { holder: n, carrier: n, pad: hasAttr(n, MARK.spacedRow) };
  }
  // A numbered list with Velocity in it stays a list, with margins.
  if (n.name === 'ul' || n.name === 'ol') return { holder: n, carrier: n, pad: n.name === 'ul' || !n.children.some((c) => c.type === 'directive') };
  if (n.name === 'hr') return { holder: n, carrier: n, pad: true };
  if (n.name === 'div' || TEXT_BLOCK.test(n.name)) return { holder: n, carrier: n, pad: false };
  return undefined;
}

const px = (v: string | undefined): number | undefined => {
  const m = /^\s*(\d+(?:\.\d+)?)(px)?\s*$/.exec(v ?? '');
  return m && (m[2] || Number(m[1]) === 0) ? Number(m[1]) : undefined;
};

export function shareMargins(roots: MahNode[], items: CssItem[]): void {
  const media = new Map<MahElement, MediaMargin[]>();
  /** Divs that hold their children's margins on some screen only. */
  const holds = new Set<MahElement>();
  const adapter = makeAdapter(roots);
  let order = 0;
  for (const at of items) {
    if (at.type !== 'at' || at.name !== 'media' || !at.rules) continue;
    const bp = /^\s*(?:only\s+)?(?:screen\s+and\s+)?\(\s*max-width\s*:\s*(\d+(?:\.\d+)?)px\s*\)\s*$/i.exec(at.prelude);
    const from = desktopFrom(at.prelude);
    if (!bp && !from) continue;
    const screen: Screen = from ? { max: Infinity, min: from } : { max: Number(bp![1]) };
    for (const r of at.rules) {
      if (r.type !== 'rule') continue;
      const margins = longhands(r.decls).filter((d) => /^margin-(top|bottom)$/.test(d.prop));
      const inside = r.decls.some((d) => HOLDS_MARGINS.test(d.prop));
      if (!margins.length && !inside) continue;
      for (const sel of r.selector.split(/,(?![^(]*\))/)) {
        let found: MahElement[];
        try {
          found = selectAll(sel, roots as any, { adapter: adapter as any, xmlMode: false }) as unknown as MahElement[];
        } catch {
          continue;
        }
        order++;
        for (const n of found) {
          if (inside) holds.add(n);
          if (!margins.length) continue;
          if (!media.has(n)) media.set(n, []);
          media.get(n)!.push({ at: screen, spec: specificity(sel), order, decls: margins });
        }
      }
    }
  }
  // The widths where a margin changes, or something is hidden.
  const all = Array.from(media.values()).flatMap((l) => l.map((m) => m.at));
  const widths = new Set(all.filter((s) => !s.min).map((s) => s.max));
  const from = Array.from(new Set(all.flatMap((s) => s.min ?? [])));
  const hides = (nodes: MahNode[]): void =>
    nodes.forEach((n) => {
      if (!isElement(n)) return;
      const hide = HIDE_CLASS.exec(getAttr(n, 'class') || '');
      if (hide && marginHolder(n)) widths.add(Number(hide[2]));
      hides(n.children);
    });
  hides(roots);
  const devices: Screen[] = [...Array.from(widths).sort((a, b) => b - a).map((max) => ({ max })), ...from.map((min) => ({ max: Infinity, min }))];
  const screens: Screen[] = [{ max: Infinity }, ...devices];
  /** Whether a device's rule is in force on a screen. */
  const reaches = (rule: Screen, s: Screen) => (rule.min ? !!s.min && s.min >= rule.min : rule.max >= (s.min ?? s.max) && (s.max !== Infinity || !!s.min));
  const NONE: State = [{ left: screens.map(() => 0), pad: false }];

  /** The margin on each screen; undefined where it isn't a plain px length. */
  const marginOf = (n: MahElement, side: 'top' | 'bottom'): (number | undefined)[] => {
    const prop = `margin-${side}`;
    const last = (list: Decl[]) => longhands(list).filter((d) => d.prop === prop).pop()?.value;
    const own = last(parseDecls(getAttr(n, 'style') || ''));
    // Not written: a browser's (an <hr>'s 8px; a text's depends on its size).
    const base = own !== undefined ? px(own) : n.name === 'hr' ? 8 : TEXT_BLOCK.test(n.name) ? undefined : 0;
    const rules = (media.get(n) || []).slice().sort((a, b) => a.spec[0] - b.spec[0] || a.spec[1] - b.spec[1] || a.spec[2] - b.spec[2] || a.order - b.order);
    return screens.map((s) => rules.filter((r) => reaches(r.at, s)).reduce((v, r) => {
      const next = last(r.decls);
      return next === undefined ? v : px(next);
    }, base));
  };

  const classes = new Map<string, string>();
  const added = new Map<Screen, CssRule[]>();
  const setTop = (at: NonNullable<ReturnType<typeof marginHolder>>, from: (number | undefined)[], to: (number | undefined)[]) => {
    if (to[0] !== from[0]) {
      const list = longhands(parseDecls(getAttr(at.holder, 'style') || ''));
      const sides = ['top', 'right', 'bottom', 'left'].map((s) => list.filter((d) => d.prop === `margin-${s}`).pop()?.value);
      const rest = list.filter((d) => !/^margin-/.test(d.prop));
      sides[0] = `${to[0]}px`.replace(/^0px$/, '0');
      const all = sides.every((v) => v !== undefined);
      const names = ['top', 'right', 'bottom', 'left'];
      const [t, r, b, l] = sides;
      const short = r !== l ? [t, r, b, l] : t !== b ? [t, r, b] : t !== r ? [t, r] : [t];
      const own: Decl[] = all
        ? [{ prop: 'margin', value: short.join(' '), important: false }]
        : sides.flatMap((value, k) => (value === undefined ? [] : [{ prop: `margin-${names[k]}`, value, important: false }]));
      // An <hr> without margins of its own has a browser's under it too.
      if (at.holder.name === 'hr' && sides[2] === undefined) own.push({ prop: 'margin-bottom', value: '8px', important: false });
      setStyle(at.holder, [...compactPadding(rest), ...own]);
    }
    // Screens where a rule of the author's would set it again, or where it isn't the desktop's.
    const rules = devices.map((at, k) => ({ at, value: to[k + 1] })).filter((r, k) => r.value !== undefined && (from[k + 1] !== from[0] || to[k + 1] !== to[0]));
    if (!rules.length) return;
    const key = JSON.stringify([at.pad, rules]);
    let name = classes.get(key);
    if (!name) {
      classes.set(key, (name = `mah-t${classes.size}`));
      // On the cell around the block, or on the text itself, where it has to win over the author's selectors.
      const selector = at.pad ? `.${name}` : `.${name}`.repeat(3);
      for (const r of rules) {
        if (!added.has(r.at)) added.set(r.at, []);
        added.get(r.at)!.push({ type: 'rule', selector, decls: [{ prop: at.pad ? 'padding-top' : 'margin-top', value: `${r.value}px`, important: true }] });
      }
    }
    const cls = at.carrier.attrs.find((a) => a.name === 'class');
    if (cls) cls.value = `${cls.value} ${name}`;
    else at.carrier.attrs.push({ name: 'class', value: name });
  };

  const transparent = (n: MahElement) =>
    n.name === 'div' && !holds.has(n) && !parseDecls(getAttr(n, 'style') || '').some((d) => (HOLDS_MARGINS.test(d.prop) && !/^0(px)?$/.test(d.value.trim())) || (d.prop === 'display' && d.value !== 'block'));

  const walk = (nodes: MahNode[], start: State): State => {
    let state = start;
    /** Open Velocity blocks: what was above each, and what each finished branch leaves. */
    const open: { before: State; ends: State; loop: boolean; otherwise: boolean }[] = [];
    for (const n of nodes) {
      if (isBlankText(n) || n.type === 'comment' || n.type === 'declaration') continue;
      if (n.type === 'directive') {
        const kind = directiveKind(n.value);
        const top = open[open.length - 1];
        if (kind === 'if') open.push({ before: state, ends: [], loop: false, otherwise: false });
        else if (kind === 'foreach') {
          open.push({ before: state, ends: [], loop: true, otherwise: false });
          // Above the first element: what's before the loop, or the loop's own last one.
          state = NONE;
        } else if ((kind === 'else' || kind === 'elseif') && top) {
          top.ends = [...top.ends, ...state];
          top.otherwise = top.otherwise || kind === 'else';
          state = top.before;
        } else if (kind === 'end' && top) {
          open.pop();
          state = [...top.ends, ...state, ...(top.otherwise ? [] : top.before)];
        } else if (kind !== 'set' && kind !== 'comment') state = NONE; // A macro, or the end of a block that opened inside a line.
        continue;
      }
      if (n.type !== 'element') {
        state = NONE;
        continue;
      }
      const at = marginHolder(n);
      if (!at) {
        walk(n.children, NONE);
        state = NONE;
        continue;
      }
      const before = state;
      const top = marginOf(at.holder, 'top');
      const bottom = marginOf(at.holder, 'bottom').map((v) => v ?? 0);
      // Two plain margins merge by themselves.
      if (at.pad || before.some((a) => a.pad)) {
        const left = top.map((t, k) => (t === undefined ? t : t - Math.min(t, ...before.map((a) => a.left[k]))));
        if (left.some((v, k) => v !== top[k])) setTop(at, top, left);
      }
      if (transparent(n)) {
        const inner = walk(n.children, before.map((a) => ({ left: a.left.map((v, k) => Math.max(v, top[k] ?? 0)), pad: a.pad })));
        state = inner.map((a) => ({ left: a.left.map((v, k) => Math.max(v, bottom[k])), pad: a.pad }));
      } else {
        walk(n.children, NONE);
        state = [{ left: bottom, pad: at.pad }];
      }
      // Where it's hidden, the one before it is above the next.
      const hide = HIDE_CLASS.exec(getAttr(n, 'class') || '');
      if (hide) {
        const hidden = screens.map((s) => (s.min ?? s.max) <= Number(hide[2]) === (hide[1] === 'm'));
        state = state.flatMap((a) => before.map((b) => ({ left: a.left.map((v, k) => (hidden[k] ? b.left[k] : v)), pad: a.pad || b.pad })));
      }
    }
    return state;
  };
  walk(roots, NONE);
  devices.forEach((at) => added.has(at) && items.push({ type: 'at', name: 'media', prelude: at.min ? desktopQuery(at.min) : `(max-width: ${at.max}px)`, rules: added.get(at)! }));
}

/** `padding-top/right/bottom/left` in a row → `padding` again (`longhands` split it). */
function compactPadding(list: Decl[]): Decl[] {
  const out: Decl[] = [];
  for (let k = 0; k < list.length; k++) {
    const four = list.slice(k, k + 4);
    if (four.length === 4 && ['top', 'right', 'bottom', 'left'].every((s, j) => four[j].prop === `padding-${s}` && four[j].important === four[0].important)) {
      const [t, r, b, l] = four.map((d) => d.value);
      const value = r !== l ? `${t} ${r} ${b} ${l}` : t !== b ? `${t} ${r} ${b}` : t !== r ? `${t} ${r}` : t;
      out.push({ prop: 'padding', value, important: four[0].important });
      k += 3;
    } else out.push(list[k]);
  }
  return out;
}
