/** Padding and margin (across and down, or each side) and corners (one, or each), joined into one block. */
import { type UiIconName, uiIcon } from '../../icons';
import { popoverMenu } from '../../ui/popover';
import type { Binding, FieldValue } from '../binding';
import { eachOf, setEach } from '../several';
import { CLS, type Field, h, resetValue } from './base';
import { numberField } from './number';
import { DRAG_HINT, scrubOn } from './scrub';
import { type Box, CORNERS, type Corner, SIDES, type Side, boxShorthand, moved, parseBoxValue, parseRadius, radiusShorthand, splitUnit } from './values';

/** The values of a block that go up or down together, by dragging the row's label. */
function scrubAll<K extends string>(handle: HTMLElement, binding: Binding, read: (b: Binding) => Record<K, string>, values: (all: Record<K, string>) => Record<string, string>, done: () => void) {
  if (!handle.title) handle.title = `All of them together. ${DRAG_HINT}`;
  scrubOn(handle, {
    editor: binding.editor,
    done,
    begin: () => {
      const from = new Map(eachOf(binding).map((b) => [b, read(b)]));
      const [first] = from.values();
      return {
        from: splitUnit(Object.values<string>(first)[0]).num ?? 0,
        step: 1,
        value: (delta) => JSON.stringify(Array.from(from.values(), (all) => moved(all, delta))),
        write: (delta, opts) => setEach(binding, (b) => values(moved(from.get(b)!, delta)), opts),
        forget: () => binding.forget?.(),
      };
    },
  });
}

/** The stack of values, and the tools beside it. */
function stack(attr: string, cls = '') {
  const el = h('div', { class: `${CLS}-box${cls ? ` ${cls}` : ''} ${CLS}-full`, 'data-attr': attr });
  const grid = h('div', { class: `${CLS}-box-grid ${CLS}-stack` });
  const tools = h('div', { class: `${CLS}-tools` });
  el.append(grid, tools);
  return { el, grid, tools };
}

/* -------------------------------------------------------------- padding */

export interface BoxFieldOptions {
  /** Shorthand attribute (`padding`, `inner-padding`). */
  attr: string;
  /** Longhand prefix, if the component supports `padding-top`… */
  longhands?: boolean;
  /** Shown side by side from the start: mostly one of them is meant. */
  sides?: boolean;
  title?: string;
  /** The spacing as drawn, for when none is set on the block itself. */
  drawn?: (b: Binding) => Box | undefined;
}

/** Per property: its sides one by one, or two at a time. */
const splitBoxes = new Map<string, boolean>();

export function boxField(binding: Binding, o: BoxFieldOptions): Field {
  const { el, grid, tools } = stack(o.attr);
  const modeBtn = h('button', { type: 'button', class: `${CLS}-icon-btn ${CLS}-box-mode`, title: 'Individual sides', 'aria-label': 'Individual sides', 'aria-pressed': 'false' });
  tools.append(modeBtn);
  const longs = SIDES.map((side) => `${o.attr}-${side}`);
  const names = [o.attr, ...longs];
  // As it was last left: who sets one side mostly goes on with it.
  let four = splitBoxes.get(o.attr) ?? !!o.sides;
  /** Nothing set here: the spacing a class or the stylesheet draws. Told apart from a set value (`inherited`), and kept on the sides that aren't changed. */
  const drawn = (v: FieldValue, b: Binding): Box | undefined => {
    if (v.value !== '' || (o.longhands && longs.some((l) => b.get(l).value !== ''))) return undefined;
    return o.drawn?.(b);
  };

  /** Effective sides: shorthand, then longhands (they win). */
  const readBox = (b: Binding): { box: Box; v: FieldValue } => {
    const v = b.get(o.attr);
    const from = drawn(v, b);
    if (from) return { box: { ...from }, v: { ...v, inherited: true, from: 'the stylesheet' } };
    const box = v.value === '' && o.longhands ? { ...(o.drawn?.(b) ?? parseBoxValue('')) } : parseBoxValue(v.value);
    if (o.longhands) {
      SIDES.forEach((side, i) => {
        const lv = b.get(longs[i]);
        if (lv.value !== '' && (!lv.inherited || v.inherited)) box[side] = lv.value;
      });
    }
    const anyOverride = v.overridden || (o.longhands && longs.some((l) => b.get(l).overridden));
    return { box, v: { ...v, overridden: !!anyOverride, inherited: !anyOverride && v.inherited } };
  };

  const boxValues = (box: Box) => {
    const values: Record<string, string> = { [o.attr]: boxShorthand(box) };
    if (o.longhands) longs.forEach((l) => (values[l] = ''));
    return values;
  };

  const symmetric = () => eachOf(binding).every((b) => (({ box }) => box.left === box.right && box.top === box.bottom)(readBox(b)));

  let fields: Field[] = [];
  const build = () => {
    grid.innerHTML = '';
    const make = (sides: Side[], face: { icon: UiIconName } | { label: string }, title: string) =>
      numberField(binding, {
        attr: `${o.attr}:${sides.join('-')}`,
        names,
        ...face,
        title,
        min: 0,
        read: (b) => {
          const { box, v } = readBox(b);
          return { ...v, value: box[sides[0]] };
        },
        // "8px 0 16px": all sides at once.
        whole: (text) => binding.set(boxValues(parseBoxValue(text))),
        values: (value, b) => {
          const { box } = readBox(b);
          sides.forEach((side) => (box[side] = value || '0px'));
          return boxValues(box);
        },
      });
    fields = four
      ? [make(['top'], { label: 'Top' }, 'Top'), make(['right'], { label: 'Right' }, 'Right'), make(['bottom'], { label: 'Bottom' }, 'Bottom'), make(['left'], { label: 'Left' }, 'Left')]
      : [make(['left', 'right'], { icon: 'padH' }, 'Horizontal'), make(['top', 'bottom'], { icon: 'padV' }, 'Vertical')];
    fields.forEach((f) => grid.appendChild(f.el));
    el.toggleAttribute?.('data-four', four);
    modeBtn.setAttribute('aria-pressed', String(four));
    modeBtn.innerHTML = uiIcon(four ? 'unlink' : 'link');
  };

  modeBtn.addEventListener('click', () => {
    four = !four;
    splitBoxes.set(o.attr, four);
    build();
  });

  const update = () => {
    if (!symmetric() && !four) {
      four = true;
      build();
    }
    fields.forEach((f) => f.update());
  };
  four ||= !symmetric();
  build();
  return {
    el,
    update,
    scrubBy: (handle) => scrubAll(handle, binding, (b) => readBox(b).box, boxValues, update),
    reset: () => resetValue(binding, names),
  };
}

/* -------------------------------------------------------------- corners */

const CORNER_FACES: Record<Corner, [UiIconName, string]> = {
  tl: ['radiusTL', 'Top left'],
  tr: ['radiusTR', 'Top right'],
  br: ['radiusBR', 'Bottom right'],
  bl: ['radiusBL', 'Bottom left'],
};

/** Corner radius: one value, or four corners (TL TR BR BL, CSS order). */
export function radiusField(binding: Binding, o: { attr: string; title?: string }): Field {
  const { el, grid, tools } = stack(o.attr, `${CLS}-radius`);
  const words = 'Which corners: all, top only, bottom only, or each by itself';
  const modeBtn = h('button', { type: 'button', class: `${CLS}-icon-btn ${CLS}-box-mode`, title: words, 'aria-label': words, 'aria-haspopup': 'menu', 'aria-pressed': 'false' });
  tools.append(modeBtn);
  let four = false;

  const read = (b = binding) => {
    const v = b.get(o.attr);
    return { v, r: parseRadius(v.value) };
  };
  const cornerValues = (r: Record<Corner, string>) => ({ [o.attr]: radiusShorthand(r) });

  let fields: Field[] = [];
  const build = () => {
    grid.innerHTML = '';
    const make = (corners: Corner[], icon: UiIconName, title: string) =>
      numberField(binding, {
        attr: `${o.attr}:${corners.join('-')}`,
        names: [o.attr],
        icon,
        title,
        placeholder: '0',
        min: 0,
        read: (b) => {
          const { v, r } = read(b);
          return { ...v, value: v.value === '' ? '' : r[corners[0]] };
        },
        // "0 0 8px 8px": all corners at once.
        whole: (text) => {
          binding.set(cornerValues(parseRadius(text)));
          update();
        },
        values: (value, b) => {
          const { r } = read(b);
          corners.forEach((c) => (r[c] = value || '0px'));
          return cornerValues(r);
        },
      });
    // Grid order: TL TR / BL BR, like the corners they edit.
    fields = four
      ? (['tl', 'tr', 'bl', 'br'] as Corner[]).map((c) => make([c], CORNER_FACES[c][0], CORNER_FACES[c][1]))
      : [make(CORNERS, 'radius', o.title || 'Corner radius')];
    fields.forEach((f) => grid.appendChild(f.el));
    el.toggleAttribute?.('data-four', four);
    modeBtn.setAttribute('aria-pressed', String(four));
    modeBtn.innerHTML = uiIcon(four ? 'unlink' : 'link');
  };

  /** Round only these, as much as the roundest is now. */
  const only = (corners: Corner[]) => {
    four = corners.length < 4;
    setEach(binding, (b) => {
      const { r } = read(b);
      const most = CORNERS.map((c) => r[c]).sort((x, y) => parseFloat(y) - parseFloat(x))[0];
      const size = parseFloat(most) ? most : '8px';
      return cornerValues(Object.fromEntries(CORNERS.map((c) => [c, corners.includes(c) ? size : '0px'])) as Record<Corner, string>);
    });
    build();
  };
  modeBtn.addEventListener('click', () => {
    const has = (...round: Corner[]) => eachOf(binding).every((b) => CORNERS.every((c) => !!parseFloat(read(b).r[c]) === round.includes(c)));
    popoverMenu(modeBtn, [
      { label: 'All corners', icon: 'radius', checked: has(...CORNERS), run: () => only(CORNERS) },
      { label: 'Top only', icon: 'radiusTL', checked: has('tl', 'tr'), run: () => only(['tl', 'tr']) },
      { label: 'Bottom only', icon: 'radiusBL', checked: has('bl', 'br'), run: () => only(['bl', 'br']) },
      { label: 'Each by itself', icon: 'corners', run: () => ((four = true), build()) },
    ]);
  });

  const uniform = () => eachOf(binding).every((b) => (({ r }) => CORNERS.every((c) => r[c] === r.tl))(read(b)));
  const update = () => {
    if (!four && !uniform()) {
      four = true;
      build();
    }
    fields.forEach((f) => f.update());
  };
  four = !uniform();
  build();
  return { el, update, scrubBy: (handle) => scrubAll(handle, binding, (b) => read(b).r, cornerValues, update), reset: () => resetValue(binding, [o.attr]) };
}
