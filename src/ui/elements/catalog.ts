/**
 * What the Elements panel lists: the editor's `.mah` blocks in groups people
 * look in. Built-in elements have a fixed place; a component goes by what it
 * is made of (its outer tag): sections, cards, and the small parts that go
 * inside them. Those the project doesn't have yet keep a group of their own.
 */
import { withoutMark } from '../../mah/variants';
import type { Editor } from 'grapesjs';
import { MahElement, isComponentUse } from '../../mah/ast';
import { componentProps, componentTarget } from '../../mah/include';
import { best } from '../../core/fuzzy';
import { blockWords } from '../../mah/editor/blockWords';
import { MAH_BLOCK_PREFIX, isBlockForFormat } from '../../mah/editor/blocks';
import { getMahState } from '../../mah/editor/state';
import { parseMah } from '../../mah/parse';

export type GroupId = 'content' | 'layout' | 'code' | 'cards' | 'parts' | 'library' | 'ready';

export const GROUPS: { id: GroupId; label: string; title?: string }[] = [
  { id: 'content', label: 'Content' },
  { id: 'layout', label: 'Layout' },
  { id: 'code', label: 'Code' },
  { id: 'cards', label: 'Boxes', title: 'Components in a box of their own' },
  { id: 'parts', label: 'Parts', title: 'Small components that go inside others' },
  { id: 'library', label: 'Library', title: 'Shared components this project doesn’t have yet: copied into it when you use one' },
  { id: 'ready', label: 'Ready-made', title: 'Come with mahMail: added to this project, with their styles, when you use one' },
];

export type ComponentKind = 'cards' | 'parts';

export interface ComponentInfo {
  /** `components/Hero.mah` */
  path: string;
  /** `Hero`: how it's written, `<Hero>`. */
  tag: string;
  props: string[];
  /** What it is made of, whichever group it shows in. */
  kind: ComponentKind;
  /** The comment it starts with. */
  note: string;
  /** Files it needs that the project may lack. */
  files?: Record<string, string>;
}

export interface ElementItem {
  /** The block's id. */
  id: string;
  /** Without the prefix: `btn`. */
  key: string;
  /** Its full name. */
  label: string;
  /** Its name where there's little room. */
  short: string;
  group: GroupId;
  /** A column layout. */
  shape?: boolean;
  component?: ComponentInfo;
  /** Never shown: what it is for, in other words (blockWords.ts). */
  words: string;
  /** The block's own icon or wireframe. */
  media: string;
}

/** Built-in elements, in the order they show. */
const PLACES: [key: string, group: GroupId, short?: string][] = [
  ['p', 'content'],
  ['h2', 'content'],
  ['img', 'content'],
  ['btn', 'content'],
  ['list', 'content'],
  ['quote', 'content'],
  ['table', 'content', 'Table'],
  ['hr', 'content'],
  ['menu', 'content'],
  ['social', 'content', 'Social'],
  ['video', 'content'],
  ['spacer', 'content'],
  ['box', 'layout'],
  ['if', 'layout'],
  ['if-else', 'layout'],
  ['grid', 'layout'],
  ['row-icon', 'layout', 'Icon row'],
  ['bg-box', 'layout', 'Cover'],
  ['row-2', 'layout', '2 cols'],
  ['row-3', 'layout', '3 cols'],
  ['row-4', 'layout', '4 cols'],
  ['row-1-2', 'layout', '1 : 2'],
  ['row-2-1', 'layout', '2 : 1'],
  ['foreach', 'code'],
  ['set', 'code', 'Set'],
  ['raw', 'code', 'HTML'],
];
const SHAPE = /^row-\d/;

/** `FeatureCard` → "Feature card", `FAQList` → "FAQ list". */
export function readableName(name: string): string {
  const words = name
    .replace(/[-_]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .trim()
    .split(/\s+/);
  return words.map((w, i) => (w.length > 1 && w === w.toUpperCase() ? w : i ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
}

/** The comment a component's file starts with, said in one go. */
export function componentNote(src: string): string {
  const text = /^\s*<!--([\s\S]*?)-->/.exec(src)?.[1].replace(/\s+/g, ' ').trim() || '';
  return /^mah-ignore/.test(text) ? '' : text;
}

/** Where a component belongs, from its outer tags: a box (or a list of boxes), anything smaller. */
export function componentGroup(path: string, files: Record<string, string>, depth = 0): ComponentKind {
  const src = files[path];
  if (!src || depth > 4) return 'parts';
  const host = { readFile: (p: string) => files[p] };
  let found = 'parts' as ComponentKind;
  const look = (list: { type: string }[]) => {
    for (const n of list as MahElement[]) {
      if (n.type !== 'element' || found === 'cards') continue;
      if (n.name === 'box') found = 'cards';
      else if (isComponentUse(n)) {
        const target = componentTarget(n, path, host).path;
        const of = target && target !== path ? componentGroup(target, files, depth + 1) : 'parts';
        if (of !== 'parts') found = of;
      } else if (['div', 'content', 'each', 'item'].includes(n.name)) look(n.children);
    }
  };
  look(parseMah(src).doc.children);
  return found;
}

/** The panel's elements for the open file, in order. */
export function listElements(editor: Editor): ElementItem[] {
  const state = getMahState(editor);
  if (!state) return [];
  const blocks = ((editor.Blocks.getAll() as unknown as { models: any[] }).models || []).filter((b) => isBlockForFormat(editor, b.id));
  const items = blocks.map((b): ElementItem => {
    const id = String(b.id);
    const label = String(b.get('label') || '');
    const key = id.slice(MAH_BLOCK_PREFIX.length);
    const media = String(b.get('media') || '');
    const [, from, name] = /^(inc|lib|ready)-(.+)$/.exec(key) || [];
    if (from) {
      const file = name.endsWith('.mah') ? name : `${name}.mah`;
      const path = `components/${file}`;
      const lent = b.get('previewFiles') as Record<string, string> | undefined;
      const files = lent ? { ...lent, ...state.files } : state.files;
      const src = files[path] || '';
      const short = readableName(label);
      const made = componentGroup(path, files);
      const group: GroupId = from === 'lib' ? 'library' : from === 'ready' ? 'ready' : made;
      const kind = GROUPS.find((g) => g.id === group)!.label;
      const note = componentNote(withoutMark(src));
      return {
        id,
        key,
        label: short,
        short,
        group,
        media,
        words: `${blockWords(b)} ${kind} ${note}`,
        component: { path, tag: label, kind: made, props: componentProps(src).map((p) => p.name), note, ...(lent ? { files: lent } : {}) },
      };
    }
    const place = PLACES.find(([k]) => k === key);
    const kind = GROUPS.find((g) => g.id === place?.[1])?.label ?? '';
    return { id, key, label, short: place?.[2] ?? label, group: place?.[1] ?? 'content', media, words: `${blockWords(b)} ${place?.[2] ?? ''} ${kind}`, ...(SHAPE.test(key) ? { shape: true } : {}) };
  });
  const at = (i: ElementItem) => {
    const n = PLACES.findIndex(([k]) => k === i.key);
    return n < 0 ? PLACES.length : n;
  };
  return items.sort((a, b) => at(a) - at(b) || a.label.localeCompare(b.label));
}

/** What a search finds, best first: by name, then by what an element is for. */
export const searchElements = (items: ElementItem[], query: string): ElementItem[] =>
  best(
    items,
    query.replace(/[-_:#]+/g, ' '),
    (i) => ({ title: i.short === i.label ? i.label : `${i.short} ${i.label}`, category: GROUPS.find((g) => g.id === i.group)?.label, keywords: i.words }),
    { starts: true },
  );

export interface ShownGroup {
  id: GroupId;
  label: string;
  title?: string;
  items: ElementItem[];
  shapes: ElementItem[];
  drawings: ElementItem[];
  /** The column layouts come first: one of them fits best. */
  shapesFirst: boolean;
}

/** The items by group: in `order`, or while searching, the group of the best match first. */
export function groupElements(items: ElementItem[], order: GroupId[], searching: boolean): ShownGroup[] {
  const ids = searching ? [...new Set(items.map((i) => i.group))] : order;
  return ids.flatMap((id) => {
    const own = items.filter((i) => i.group === id);
    if (!own.length) return [];
    return { ...GROUPS.find((g) => g.id === id)!, items: own, shapes: own.filter((i) => i.shape), drawings: own.filter((i) => !i.shape), shapesFirst: searching && !!own[0].shape };
  });
}
