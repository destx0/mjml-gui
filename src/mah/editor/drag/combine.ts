/**
 * What becomes of blocks dropped onto the middle of another one: every kind
 * onto every kind. The first choice is the one shown; Tab goes through the
 * rest. Used by the mouse, the keyboard, new elements and pictures from disk.
 */
import type { Component, Editor } from 'grapesjs';
import { MahNode, el, text } from '../../ast';
import { componentProps } from '../../include';
import { px } from '../../lower';
import { projectSettings } from '../../../library/projectSettings';
import { setAttrs } from '../attrs';
import { losesBlocks } from '../boardGuard';
import { T, astOf, includeSlotsOf } from '../convert';
import { componentTargetOf } from '../extract';
import { getMahState } from '../state';
import { projectStyleClasses } from '../tokens';
import { isBand } from '../container';
import { isNewSource } from '../newImages';
import { MADE, colsOf, fitInto, madeKey, resized } from './fit';
import { ICON_MAX, Item, attrOf, cardOf, closest, conditional, contentOf, holdsBlocks, imageWidth, isComponent, isDirective, isIcon, isNewLogic, isTextual, itemsIn, kids, kindOf, nameOf, plainOf, tagOf, typeOf } from './kinds';
import { Load, accepts, asPartsOf, canBeside, colDef, copyOf, moving, placeBeside, placeColumns, placeIn, put, rowDef, tableOf, textDef, used } from './place';

export interface Choice {
  id: string;
  label: string;
  /** Do it; returns the block that came out of it. */
  run: (load: Load, target: Component) => Component | undefined;
}

const choice = (id: string, label: string, run: Choice['run']): Choice => ({ id, label, run });

/* ---------- cards ---------- */

const CARD_STYLE = 'margin:0 0 16px;padding:16px;background-color:#f6f6f6;border-radius:8px';

/** A new box, in the project's look for cards. */
export function cardDef(editor: Editor, names: string[]): Item {
  const look = projectSettings(editor).defaults.box;
  const have = new Set(projectStyleClasses(editor).map((c) => c.name));
  const cls = names.find((n) => have.has(n));
  const mahAttrs = look ? Object.entries(look).map(([name, value]) => ({ name, value })) : [cls ? { name: 'class', value: cls } : { name: 'style', value: CARD_STYLE }];
  const def: Record<string, any> = { type: T.box, tagName: 'div', mahTag: 'box', mahAttrs };
  def[MADE] = madeKey(def);
  return def;
}

/** Top to bottom in a card: picture, heading, text, list, the rest, button. */
const ORDER: Record<string, number> = { image: 0, video: 0, heading: 1, text: 2, item: 2, list: 3, button: 5 };
const orderOf = (i: Item) => ORDER[kindOf(i)] ?? 4;

const asBlock = (item: Item): Item => (kindOf(item) === 'item' ? textDef('p', contentOf(item)) : item);

type Layout = 'top' | 'left' | 'right';
const ICON_SIZE = 60;

/** Pictures in one column, the rest in the other. */
function pictureRow(parent: Component, at: number, images: Item[], side: 'left' | 'right', room: number): { pic: Component; rest: Component } {
  const icon = images.every((i) => (imageWidth(i) ?? 600) <= ICON_MAX);
  const width = icon ? Math.max(...images.map((i) => imageWidth(i) ?? ICON_SIZE)) : Math.round(room * 0.4);
  const row = put(parent, rowDef(icon ? { gap: '16px', valign: 'middle', 'no-stack': null } : { gap: '16px', valign: 'middle' }), at);
  const a = put(row, colDef(icon ? `${width}px` : side === 'left' ? '40%' : '60%'));
  const b = put(row, colDef(icon ? (side === 'left' ? '' : `${width}px`) : side === 'left' ? '60%' : '40%'));
  if (icon && side === 'right') setAttrs(a, { width: '' });
  const [pic, rest] = side === 'left' ? [a, b] : [b, a];
  images.forEach((i) => fitInto(put(pic, i), width));
  return { pic, rest };
}

/** The target and what's dropped on it, as one card. */
function makeCard(load: Load, target: Component, layout: Layout, look = true): Component {
  const parent = target.parent()!;
  const room = load.widthOf(parent) - (look ? 32 : 0);
  return moving(load, () => {
    const all = [target as Item, ...load.items].map((item, i) => ({ item, i })).sort((a, b) => orderOf(a.item) - orderOf(b.item) || a.i - b.i).map((x) => x.item);
    const images = all.filter((i) => kindOf(i) === 'image');
    const at = target.index();
    const icons = images.some(isIcon);
    let box: Component | undefined;
    if (look) {
      box = put(parent, cardDef(load.editor, icons ? ['icon-card', 'card', 'box'] : ['card', 'box']), at);
      if (target.get('mahBlank')) box.set('mahBlank', true);
    }
    const into = (holder: Component, list: Item[], from?: number) =>
      list.forEach((i, k) => {
        const next = asBlock(i);
        const c = put(holder, next, from === undefined ? undefined : from + k);
        next !== i && used(i);
        fitInto(c, room);
      });
    if (layout === 'top' || !images.length || images.length === all.length) {
      into(box ?? parent, all, box ? undefined : at);
      return box ?? target;
    }
    const { rest, pic } = pictureRow(box ?? parent, box ? 0 : at, images, layout, room);
    into(rest, all.filter((i) => !images.includes(i)));
    return box ?? pic.parent()!;
  });
}

/** The nearest box around a block, when it's small enough to be a card. */
function cardAround(target: Component): Component | undefined {
  const card = cardOf(target);
  return card && kindOf(card) === 'box' && !isBand(card) && kids(card).length <= 6 ? card : undefined;
}
const imagesIn = (c: Component): Component[] => kids(c).flatMap((k) => (kindOf(k) === 'image' ? [k] : ['row', 'col'].includes(kindOf(k)) ? imagesIn(k) : []));

/** A picture into a card that has none: the card's own content goes next to it, or under it. */
function pictureInto(load: Load, card: Component, layout: Layout): Component {
  const room = load.widthOf(card);
  return moving(load, () => {
    if (layout === 'top') {
      load.items.forEach((i, k) => fitInto(put(card, i, k), room));
      return card;
    }
    const before = kids(card).filter((k) => !load.items.includes(k));
    const { rest } = pictureRow(card, 0, load.items, layout, room);
    before.forEach((k) => put(rest, k));
    return card;
  });
}

/** The same place in a card for the same kind of block: headings first, buttons last. */
function roleInto(load: Load, card: Component, near?: Component): Component {
  const holder = near && holdsBlocks(near.parent()!) ? near.parent()! : card;
  const first = Math.min(...load.items.map(orderOf));
  const list = kids(holder).filter((k) => !load.items.includes(k));
  const next = list.find((k) => orderOf(k) > first && kindOf(k) !== 'line');
  placeIn(load, holder, next ? next.index() : holder.components().length);
  return card;
}

/* ---------- one thing from two ---------- */

const mergeText = (load: Load, target: Component) =>
  moving(load, () => {
    const content = [target as Item, ...load.items].map(contentOf).filter(Boolean).join('<br><br>');
    load.items.forEach(used);
    setContent(target, content);
    return target;
  });

/** A text's source: also when it was edited (its text is in children then). */
function setContent(c: Component, content: string): void {
  if (c.components().length) c.components('');
  c.set('content', content);
}

const toList = (load: Load, target: Component) =>
  moving(load, () => {
    const parent = target.parent()!;
    const list = put(parent, { type: T.el, tagName: 'ul', mahTag: 'ul', mahAttrs: [] }, target.index());
    if (target.get('mahBlank')) list.set('mahBlank', true);
    [target as Item, ...load.items].forEach((i) => {
      put(list, textDef('li', contentOf(i)));
      used(i);
    });
    return list;
  });

/** Texts and lists as the items of one list, in the order given. */
const intoList = (load: Load, list: Component, at: number) => (placeIn(load, list, at), list);

const backgroundOf = (src: string) => (/[()'"\s]/.test(src) ? `url('${src.replace(/'/g, '%27')}')` : `url(${src})`);

/** A picture behind the content of a box. */
function setBackground(load: Load, holder: Component): Component {
  return moving(load, () => {
    const [image] = load.items;
    setAttrs(holder, {
      'style:background-image': backgroundOf(String(attrOf(image, 'src') ?? '')),
      'style:background-size': 'cover',
      'style:background-position': 'center',
    });
    used(image);
    return holder;
  });
}

/** What is in the boxes goes in this one, and they go. */
const merge = choice('merge', 'One box', (load, t) =>
  moving(load, () => {
    load.items.forEach((i) => {
      itemsIn(i).slice().forEach((k) => put(t, k));
      used(i);
    });
    return t;
  }),
);

/** Texts over a picture: a box as tall as the picture, with it as its background. */
function textOnPicture(load: Load, image: Item, texts: Item[], place: Component): Component {
  const room = load.widthOf(place.parent()!);
  const width = Math.min(imageWidth(image) ?? room, room);
  const known = px(attrOf(image, 'height'));
  const shown = isComponent(image) ? (image.getEl?.() as HTMLElement | undefined)?.offsetHeight : 0;
  const height = Math.round(known && imageWidth(image) ? (known * width) / imageWidth(image)! : shown || width / 2);
  return moving(load, () => {
    const box = put(
      place.parent()!,
      {
        type: T.box,
        tagName: 'div',
        mahTag: 'box',
        mahAttrs: [
          { name: 'height', value: String(Math.max(80, height)) },
          { name: 'valign', value: 'middle' },
          {
            name: 'style',
            value: `margin:0 0 16px;padding:24px;background-color:#1f2d3d;background-image:${backgroundOf(String(attrOf(image, 'src') ?? ''))};background-size:cover;background-position:center;color:#ffffff;text-align:center`,
          },
        ],
      },
      place.index(),
    );
    if (place.get('mahBlank')) box.set('mahBlank', true);
    texts.forEach((t) => {
      const next = asBlock(t);
      put(box, next);
      next !== t && used(t);
    });
    used(image);
    return box;
  });
}

const replacePicture = (load: Load, target: Component) =>
  moving(load, () => {
    const [image] = load.items;
    // A block without a picture yet: the picture's own width, as far as there's room.
    const own = imageWidth(image);
    const kept = own && isNewSource(attrOf(target, 'src')) ? undefined : imageWidth(target);
    const width = kept ?? (own && Math.min(own, load.widthOf(target.parent()!) || own));
    const size = width ? resized(image, width) : {};
    setAttrs(target, { src: attrOf(image, 'src') ?? null, alt: attrOf(image, 'alt') ?? null, height: '', ...size });
    used(image);
    return target;
  });

/** What a block is in a built-in block's source. */
const nodesOf = (load: Load, items: Item[]): MahNode[] =>
  items.flatMap((i) => {
    if (isComponent(i) && i.collection) return astOf([i], load.editor);
    // Not on the canvas (a copy, a new element): in and out of the email, to be read.
    const root = load.editor.getWrapper()!;
    const c = put(root, copyOf(i));
    const nodes = astOf([c], load.editor);
    c.remove();
    return nodes;
  });

const addInner = (make: (load: Load, items: Item[]) => MahNode[]): Choice['run'] => (load, target) =>
  moving(load, () => {
    const inner = make(load, load.items);
    load.items.forEach(used);
    target.set('mahInner', [...((target.get('mahInner') as MahNode[]) || []), ...inner]);
    return target;
  });

const linkOf = (item: Item) => String(attrOf(item, 'href') ?? 'https://');

/* ---------- a project's component ---------- */

const IMAGE_PROP = /icon|image|img|src|picture|photo|logo|poster|avatar/i;
const LINK_PROP = /href|link|url/i;
const LABEL_PROP = /cta|button|label/i;

/** The component's settings a dropped block can fill. */
function propChoices(editor: Editor, items: Item[], target: Component): Choice[] {
  const state = getMahState(editor);
  const { path } = state ? componentTargetOf(target, state) : { path: undefined };
  const src = path ? state!.files[path] : undefined;
  if (!src || items.length !== 1) return [];
  const [item] = items;
  const kind = kindOf(item);
  const props = componentProps(src).map((p) => p.name);
  const fill = (name: string, values: () => Record<string, string>) =>
    choice(`prop-${name}`, `${nameOf(target)}: ${name}`, (load) =>
      moving(load, () => {
        const next = values();
        load.items.forEach(used);
        setAttrs(target, next);
        return target;
      }),
    );
  if (kind === 'image') return props.filter((p) => IMAGE_PROP.test(p)).map((p) => fill(p, () => ({ [p]: String(attrOf(item, 'src') ?? '') })));
  if (kind === 'button') {
    const link = props.find((p) => LINK_PROP.test(p));
    const label = props.find((p) => LABEL_PROP.test(p) && p !== link);
    return link ? [fill(link, () => ({ [link]: linkOf(item), ...(label ? { [label]: plainOf(item) } : {}) }))] : [];
  }
  if (isTextual(item)) {
    const rank = (p: string) => (kind === 'heading' ? /title|heading/i : /text|body|copy|description/i).test(p) ? 0 : 1;
    return props
      .filter((p) => !IMAGE_PROP.test(p) && !LINK_PROP.test(p) && !/colou?r|size|width|align|class|style|bg/i.test(p))
      .sort((a, b) => rank(a) - rank(b))
      .map((p) => fill(p, () => ({ [p]: plainOf(item) })));
  }
  return [];
}

/* ---------- the table ---------- */

const card = (label = 'Card') => choice('card', label, (load, target) => makeCard(load, target, 'top'));
const beside = choice('beside', 'Side by side', (load, target) => {
  const [col] = placeBeside(load, target, 'right');
  return col?.parent();
});

/** A new, still empty layout dropped on a block goes around it. */
const around = (label: string) =>
  choice('around', label, (load, target) => {
    const parent = target.parent()!;
    const room = load.widthOf(parent);
    const made = put(parent, load.items[0], target.index());
    if (target.get('mahBlank')) made.set('mahBlank', true);
    const holder = kindOf(made) === 'row' ? colsOf(made)[0] : made;
    kids(holder).slice().forEach((k) => k.remove());
    put(holder, target);
    fitInto(made, room);
    return made;
  });
const AROUND: Record<string, string> = { box: 'Into the box', row: 'Into its first column', quote: 'Into the quote' };

/** A new condition or loop dropped on a block goes around it: its sample content isn't needed. Its first line is what's selected, to be filled in. */
const logicAround = (label: string) =>
  choice('logic', label, (load, target) => {
    const parent = target.parent()!;
    const { items } = load;
    const rest = asPartsOf(parent, items.slice(items.findIndex((i, k) => k > 0 && isDirective(i))));
    const opener = put(parent, items[0], target.index());
    if (target.get('mahBlank')) opener.set('mahBlank', true);
    rest.forEach((i, k) => put(parent, i, target.index() + 1 + k));
    return opener;
  });

/** Results that keep a dropped block as it is, so its condition can stay around it. */
const KEEPS = /^(card|beside|role|into|caption|column|(icon|picture)-.+)$/;
const withCondition = (c: Choice): Choice => ({
  ...c,
  run: (load, target) =>
    moving(load, () => {
      const [opener, block, closer] = load.items;
      const result = c.run({ ...load, items: [block] }, target);
      const now = block as Component;
      const parent = now.parent();
      if (!parent) return result;
      put(parent, opener, now.index());
      put(parent, closer, now.index() + 1);
      return result;
    }),
});

const pictureChoices = (icon: boolean, run: (load: Load, target: Component, layout: Layout) => Component): Choice[] =>
  icon
    ? [
        choice('icon-left', 'Icon card', (l, t) => run(l, t, 'left')),
        choice('icon-top', 'Icon on top', (l, t) => run(l, t, 'top')),
        choice('icon-right', 'Icon on the right', (l, t) => run(l, t, 'right')),
      ]
    : [
        choice('picture-top', 'Picture card', (l, t) => run(l, t, 'top')),
        choice('picture-left', 'Picture on the left', (l, t) => run(l, t, 'left')),
        choice('picture-right', 'Picture on the right', (l, t) => run(l, t, 'right')),
      ];

/** Every sensible result of dropping `items` onto the middle of `target`, best first. */
export function combineChoices(editor: Editor, items: Item[], target: Component): Choice[] {
  const kind = kindOf(target);
  const kinds = items.map(kindOf);
  const all = (test: (i: Item) => boolean) => items.every(test);
  const one = items.length === 1;
  if (isNewLogic(items)) {
    // Around a whole row of a table, not in a cell.
    const block = kind === 'cell' && typeOf(target) === T.text ? closest(target, (c) => kindOf(c) === 'tr') : target;
    if (!block?.parent() || ['line', 'col'].includes(kind) || kindOf(block) === 'cell' || typeOf(target) === 'wrapper') return [];
    const made = logicAround(/^#\{?foreach/i.test(String((items[0] as { mahValue?: string }).mahValue)) ? 'Repeat this' : 'Condition around this');
    return [{ ...made, run: (load, t) => made.run(load, t === target ? block : (closest(t, (c) => kindOf(c) === kindOf(block)) ?? t)) }];
  }
  const own = conditional(items);
  if (own) return kind === 'item' ? [] : combineChoices(editor, [own], target).filter((c) => KEEPS.test(c.id)).map(withCondition);
  if (!items.length || kind === 'line' || kind === 'col' || kind === 'tr' || kinds.some((k) => ['line', 'tr', 'cell', 'col'].includes(k))) return [];
  if (typeOf(target) === 'wrapper' || !target.parent() || items.some((i) => isComponent(i) && (i === target || closest(target, (c) => c === i)))) return [];
  const images = all((i) => kindOf(i) === 'image');
  const texts = all(isTextual);


  const behind = (): Choice[] => {
    const holder = images && one && closest(target, (c) => typeOf(c) === T.box && kindOf(c) !== 'quote');
    return holder ? [choice('background', 'Behind the text', (load) => setBackground(load, holder))] : [];
  };
  const into = (label: string) => choice('into', label, (load, t) => roleInto(load, t));

  // From Elements, not from the email.
  const fresh = one && !isComponent(items[0]);
  // A box for the whole row it's in; first when that is a picture with its text.
  const row = fresh && kinds[0] === 'box' ? closest(target, (c) => kindOf(c) === 'row') : undefined;
  if (row && colsOf(row).length > 1) {
    const whole = choice('around-row', 'Around the whole row', (load, t) => around('').run(load, closest(t, (c) => kindOf(c) === 'row')!));
    const pictured = colsOf(row).some((c) => kids(c).length === 1 && kindOf(kids(c)[0]) === 'image');
    const boxed = kindOf(row.parent()!) === 'box' && !isBand(row.parent()!) && kids(row.parent()!).length === 1;
    const one = kind === 'row' ? [] : [around(AROUND.box), card()];
    return pictured && !boxed ? [whole, ...one] : [...one, whole];
  }
  if (fresh && AROUND[kinds[0]] && ['heading', 'text', 'image', 'button', 'list', 'table', 'quote', 'menu', 'social', 'video', 'use', 'grid'].includes(kind)) {
    return [around(AROUND[kinds[0]]), card()];
  }

  switch (kind) {
    case 'heading':
    case 'text': {
      const own = cardAround(target);
      if (images) {
        const icon = all(isIcon);
        if (own) {
          const [have] = one ? imagesIn(own).filter((i) => !items.includes(i)) : [];
          if (have) return [choice('replace', 'Replace the picture', (load) => (replacePicture(load, have), own)), ...behind()];
          return [...pictureChoices(icon, (load, _t, layout) => pictureInto(load, own, layout)), ...behind()];
        }
        return [...pictureChoices(icon, makeCard), ...(icon ? [choice('icon-plain', 'Icon, no box', (l, t) => makeCard(l, t, 'left', false))] : []), ...(one && !icon ? [choice('text-on', 'Text on the picture', (l, t) => textOnPicture(l, l.items[0], [t], t))] : []), ...behind()];
      }
      if (texts) {
        const heads = one && (kinds[0] === 'heading') !== (kind === 'heading');
        const joined = [choice('merge', 'One text', mergeText), choice('list', 'List', toList)];
        if (own) return heads ? [choice('role', 'Into the card', (load, t) => roleInto(load, own, t)), ...joined] : joined;
        return heads ? [card('Card with a heading'), ...joined] : fresh ? [card(), ...joined.reverse()] : [...joined, card()];
      }
      if (one && kinds[0] === 'button') {
        const button = items[0];
        return [
          own ? choice('role', 'Button in the card', (load, t) => roleInto(load, own, t)) : card('Card with a button'),
          choice('label', 'Text becomes the button', (load, t) =>
            moving(load, () => {
              const made = put(t.parent()!, load.items[0], t.index());
              setContent(made, plainOf(t) || plainOf(made));
              t.remove();
              return made;
            }),
          ),
          choice('link', 'Text with its link', (load, t) =>
            moving(load, () => {
              setContent(t, `<a href="${linkOf(button)}">${contentOf(t).replace(/<\/?a\b[^>]*>/gi, '')}</a>`);
              load.items.forEach(used);
              return t;
            }),
          ),
        ];
      }
      if (all((i) => kindOf(i) === 'list') && one) return [own ? choice('role', 'Into the card', (load, t) => roleInto(load, own, t)) : card('Card with a list'), choice('one-list', 'First item of the list', (load, t) =>
        moving(load, () => {
          const list = put(t.parent()!, load.items[0], t.index());
          put(list, textDef('li', contentOf(t)), 0);
          t.remove();
          return list;
        }),
      )];
      return own ? [choice('role', 'Into the card', (load, t) => roleInto(load, own, t))] : [card()];
    }

    case 'image': {
      const own = cardAround(target);
      if (images) return [...(canBeside(target, items) ? [beside] : []), ...(one ? [choice('replace', 'Replace the picture', replacePicture)] : []), ...behind()];
      if (texts) {
        const over = choice('text-on', items.length > 1 ? 'Texts on the picture' : 'Text on the picture', (l, t) => textOnPicture(l, t, l.items, t));
        const caption = choice('caption', 'Text under it', (l, t) => (placeIn(l, t.parent()!, t.index() + 1), t.parent()!));
        if (own) return [caption, ...(isIcon(target) ? [] : [over])];
        return [...pictureChoices(isIcon(target), makeCard), ...(isIcon(target) ? [] : [over])];
      }
      if (one && kinds[0] === 'button' && !own) return [card('Card with a button'), choice('text-on', 'Button on the picture', (l, t) => textOnPicture(l, t, l.items, t))];
      return own ? [choice('role', 'Into the card', (load) => roleInto(load, own))] : [card()];
    }

    case 'button': {
      const own = cardAround(target);
      if (all((i) => kindOf(i) === 'button')) return canBeside(target, items) ? [beside] : [];
      if (texts && one)
        return [
          choice('label', 'New label', (load, t) =>
            moving(load, () => {
              setContent(t, plainOf(load.items[0]) || plainOf(t));
              load.items.forEach(used);
              return t;
            }),
          ),
          own ? choice('role', 'Into the card', (load) => roleInto(load, own)) : card('Card with a button'),
        ];
      return [own ? choice('role', 'Into the card', (load) => roleInto(load, own)) : card('Card with a button')];
    }

    case 'list':
      if (all((i) => isTextual(i) || kindOf(i) === 'list'))
        return [choice('items', all((i) => kindOf(i) === 'list') ? 'One list' : 'New list item', (load, t) => intoList(load, t, t.components().length)), ...(texts ? [card('Card with a list')] : [])];
      return images ? [...pictureChoices(all(isIcon), makeCard), ...behind()] : [card('Card with a list')];

    case 'item':
      if (!all((i) => isTextual(i) || kindOf(i) === 'list')) return combineOnList(editor, items, target);
      return [
        choice('items', 'New list item', (load, t) => intoList(load, t.parent()!, t.index() + 1)),
        ...(texts
          ? [
              choice('merge', 'Into this item', (load, t) =>
                moving(load, () => {
                  const content = [t as Item, ...load.items].map(contentOf).filter(Boolean).join(' ');
                  load.items.forEach(used);
                  setContent(t, content);
                  return t;
                }),
              ),
            ]
          : []),
      ];

    case 'cell':
      if (!texts || typeOf(target) !== T.text) return [];
      return [
        choice('cell', 'Into this cell', (load, t) =>
          moving(load, () => {
            const was = contentOf(t).replace(/^(&nbsp;|\s)+$/, '');
            const content = [was, ...load.items.map(contentOf)].filter(Boolean).join('<br>');
            load.items.forEach(used);
            setContent(t, content);
            return t;
          }),
        ),
        choice('row', 'New table row', (load, t) => placeIn(load, t.parent()!.parent()!, t.parent()!.index() + 1)[0]),
      ];

    case 'table':
      return texts ? [choice('row', 'New table row', (load, t) => {
        let last: Component | undefined;
        t.onAll((c) => {
          if (kindOf(c) === 'tr' && tableOf(c) === t) last = c;
        });
        return last ? placeIn(load, last.parent()!, last.index() + 1)[0] : undefined;
      }), card('Card with a table')] : [card('Card with a table')];

    case 'quote':
      return [into('Into the quote')];

    case 'box':
      if (images) {
        const [have] = one ? imagesIn(target).filter((i) => !items.includes(i)) : [];
        return have
          ? [choice('replace', 'Replace the picture', (load, t) => (replacePicture(load, have), t)), into('Into the card'), ...behind()]
          : [...(kids(target).some((k) => !items.includes(k)) ? pictureChoices(all(isIcon), pictureInto) : [into('Into the box')]), ...behind()];
      }
      if (all((i) => kindOf(i) === 'box')) return [...(canBeside(target, items) ? [beside] : []), into('Into the card'), ...(items.some((i) => itemsIn(i).length) && kids(target).length ? [merge] : [])];
      return [into('Into the card')];

    case 'row':
      if (all((i) => kindOf(i) === 'row'))
        return [
          choice('one-row', 'One row', (load, t) => {
            const cols = load.items.flatMap((i) => itemsIn(i)).filter((c) => kindOf(c) === 'col');
            return moving(load, () => {
              placeColumns({ ...load, items: cols }, t, t.components().length);
              load.items.forEach((i) => isComponent(i) && i.collection && used(i));
              return t;
            });
          }),
          card(),
        ];
      return [choice('column', 'New column', (load, t) => (placeColumns(load, t, t.components().length), t))];

    case 'grid':
      return [choice('cell', items.length > 1 ? 'New cells' : 'New cell', addInner((load, list) => nodesOf(load, list)))];

    case 'menu':
      if (all((i) => isTextual(i) || kindOf(i) === 'button'))
        return [choice('menu', 'New menu link', addInner((_l, list) => list.map((i) => el('a', [{ name: 'href', value: linkOf(i) }], [text(plainOf(i))])))), card()];
      return [card()];

    case 'social':
      if (images)
        return [
          choice('social', 'New icon', addInner((_l, list) => list.map((i) => el('a', [{ name: 'href', value: 'https://' }, { name: 'icon', value: String(attrOf(i, 'src') ?? '') }, { name: 'title', value: String(attrOf(i, 'alt') ?? '') }], [])))),
          card(),
        ];
      return [card()];

    case 'video':
      if (images && one)
        return [
          choice('poster', 'Use as its poster', (load, t) =>
            moving(load, () => {
              setAttrs(t, { poster: String(attrOf(load.items[0], 'src') ?? '') });
              used(load.items[0]);
              return t;
            }),
          ),
          ...(canBeside(target, items) ? [beside] : []),
        ];
      return [card('Card with a video')];

    case 'use': {
      // A text would take the place of the one that's there: after the card then.
      const props = propChoices(editor, items, target);
      const taken = texts ? props.filter((p) => String(attrOf(target, p.id.replace(/^prop-/, '')) ?? '').trim()) : [];
      // Into its content area, when it has one.
      const slot = includeSlotsOf(target).find((s) => accepts(s, items));
      const inside = slot ? [choice('slot', `Into the ${/card/i.test(tagOf(target)) ? 'card' : 'component'}`, (load, t) => (placeIn(load, includeSlotsOf(t)[0], includeSlotsOf(t)[0].components().length), t))] : [];
      // Side by side with its variants there is no card around it to keep.
      const around = losesBlocks(editor, target.parent()) ? [] : [card()];
      return [...props.filter((p) => !taken.includes(p)), ...inside, ...around, ...taken];
    }

    default:
      return holdsBlocks(target) && accepts(target, items) ? [choice('into', 'Inside', (load, t) => (placeIn(load, t, t.components().length), t))] : [];
  }
}

/** Not something for a list item: the whole list then. */
function combineOnList(editor: Editor, items: Item[], item: Component): Choice[] {
  const list = item.parent();
  if (!list || kindOf(list) !== 'list') return [];
  return combineChoices(editor, items, list).map((c) => ({ ...c, run: (load, target) => c.run(load, target.parent()!) }));
}

/** Another version of the drop for a block just like the target ("Do it to all 3"). */
export const canRepeat = (id: string) => !['merge', 'items', 'one-row', 'one-list', 'beside'].includes(id);


