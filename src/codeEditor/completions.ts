/**
 * Code completion for `.mah`, without Monaco: what can go at an offset of a
 * source. Tags and their attributes come from `mah/schema.ts`; components,
 * classes, colours, images, links and variables from the open project
 * (`CompletionContext`).
 */
import { VOID_TAGS } from '../mah/ast';
import { CSS_PROPS } from '../mah/cssProps';
import type { ComponentPropSpec } from '../mah/include';
import { AttrKind, AttrSpec, GLOBAL_ATTRS, TAGS } from '../mah/schema';

export type CompletionKind = 'tag' | 'component' | 'attribute' | 'value' | 'class' | 'color' | 'property' | 'variable' | 'image' | 'link';

export interface CompletionItem {
  label: string;
  kind: CompletionKind;
  /** Text (or snippet) that goes in. */
  insert: string;
  snippet?: boolean;
  /** Short note beside the label. */
  detail?: string;
  doc?: string;
  /** Lower comes first. */
  rank?: number;
  /** Ask again right after (a value follows the attribute). */
  more?: boolean;
  /** What a colour looks like. */
  color?: string;
}

export interface Completions {
  from: number;
  to: number;
  items: CompletionItem[];
}

export interface ComponentInfo {
  name: string;
  props: ComponentPropSpec[];
  lists: { name: string; props: ComponentPropSpec[] }[];
  /** Named content areas ('' = the default one). */
  areas: string[];
}

export interface CompletionContext {
  components?: ComponentInfo[];
  classes?: { name: string; summary?: string; color?: string }[];
  colors?: { name: string; value: string }[];
  /** `$name`, a component's own `{{prop}}`. */
  variables?: { token: string; detail?: string }[];
  /** `cid:logo`, `assets/photo.jpg`. */
  images?: string[];
  links?: { name: string; url: string }[];
}

interface Open {
  name: string;
  attrs: string[];
}

interface Spot {
  kind: 'text' | 'tag' | 'close' | 'attr' | 'value' | 'css' | 'none';
  /** Where the token being typed starts. */
  from: number;
  /** The tag being written (attr, value) or the enclosing one. */
  tag?: string;
  attr?: string;
  attrs?: string[];
  /** Attribute value written so far. */
  value?: string;
  valueFrom?: number;
  stack: Open[];
}

const NAME = /[\w:.-]/;

/** Where `offset` is: reads the source up to it. */
export function spotAt(src: string, offset: number): Spot {
  const stack: Open[] = [];
  let i = 0;
  const at = (kind: Spot['kind'], from: number, extra: Partial<Spot> = {}): Spot => ({ kind, from, stack, ...extra });
  while (i < offset) {
    const lt = src.indexOf('<', i);
    if (lt < 0 || lt >= offset) break;
    if (src.startsWith('<!--', lt)) {
      const end = src.indexOf('-->', lt + 4);
      if (end < 0 || end + 3 > offset) return at('none', offset);
      i = end + 3;
      continue;
    }
    let j = lt + 1;
    const closing = src[j] === '/';
    if (closing) j++;
    if (j < offset && !/[A-Za-z]/.test(src[j])) {
      i = lt + 1;
      continue;
    }
    const nameFrom = j;
    while (j < offset && NAME.test(src[j])) j++;
    if (j >= offset) return at(closing ? 'close' : 'tag', nameFrom);
    const name = src.slice(nameFrom, j);
    if (closing) {
      const end = src.indexOf('>', j);
      for (let k = stack.length - 1; k >= 0; k--) {
        if (stack[k].name !== name) continue;
        stack.length = k;
        break;
      }
      if (end < 0 || end >= offset) return at('none', offset);
      i = end + 1;
      continue;
    }
    // Attributes, up to the `>`.
    const attrs: string[] = [];
    let selfClosed = false;
    let open = true;
    while (open) {
      while (j < offset && /\s/.test(src[j])) j++;
      if (j >= offset) return at('attr', offset, { tag: name, attrs });
      const c = src[j];
      if (c === '>') {
        j++;
        open = false;
      } else if (c === '/') {
        selfClosed = src[j + 1] === '>';
        j++;
      } else if (NAME.test(c) || c === '@') {
        const from = j;
        while (j < offset && (NAME.test(src[j]) || src[j] === '@')) j++;
        if (j >= offset) return at('attr', from, { tag: name, attrs });
        const attr = src.slice(from, j);
        attrs.push(attr);
        let k = j;
        while (k < offset && /\s/.test(src[k])) k++;
        if (src[k] !== '=' || k >= offset) continue;
        k++;
        while (k < offset && /\s/.test(src[k])) k++;
        const quote = src[k];
        if (k >= offset || (quote !== '"' && quote !== "'")) {
          while (k < offset && !/[\s>]/.test(src[k])) k++;
          if (k >= offset) return at('none', offset);
          j = k;
          continue;
        }
        const end = src.indexOf(quote, k + 1);
        if (end < 0 || end >= offset) return at('value', offset, { tag: name, attr, attrs, value: src.slice(k + 1, offset), valueFrom: k + 1 });
        j = end + 1;
      } else j++;
    }
    i = j;
    if (name === 'style' || name === 'raw' || name === 'script') {
      const end = src.indexOf(`</${name}`, i);
      if (end < 0 || end >= offset) {
        const line = src.slice(Math.max(i, src.lastIndexOf('\n', offset - 1) + 1, src.lastIndexOf('{', offset - 1) + 1, src.lastIndexOf(';', offset - 1) + 1), offset);
        const inRule = name === 'style' && src.lastIndexOf('{', offset - 1) > Math.max(src.lastIndexOf('}', offset - 1), i - 1);
        return inRule ? at('css', offset, { value: line, valueFrom: offset - line.length }) : at('none', offset);
      }
      i = end;
      continue;
    }
    if (!selfClosed && !VOID_TAGS.has(name)) stack.push({ name, attrs });
  }
  return at('text', offset);
}

const isColorProp = (prop: string) => !!CSS_PROPS[prop]?.color;

/** The list, named `into`, an `<item>` directly inside a component use fills. */
function itemProps(ctx: CompletionContext, stack: Open[]): ComponentPropSpec[] {
  const parent = stack[stack.length - 1];
  const comp = parent && ctx.components?.find((c) => c.name === parent.name);
  return comp ? comp.lists.flatMap((l) => l.props) : [];
}

const PROP_ATTR: Record<string, AttrKind> = { color: 'color', image: 'image', url: 'link' };
const propAttr = (p: ComponentPropSpec): AttrSpec => ({
  doc: p.default === undefined ? 'Required' : `Default: ${p.default || 'empty'}`,
  ...(PROP_ATTR[p.kind] ? { kind: PROP_ATTR[p.kind] } : {}),
  ...(p.kind === 'boolean' ? { values: ['true', 'false'] } : p.options ? { values: p.options } : {}),
});

/** The attributes of `tag`, its own first. */
function attrsFor(tag: string, ctx: CompletionContext, stack: Open[]): { own: Record<string, AttrSpec>; required: Set<string> } {
  const comp = ctx.components?.find((c) => c.name === tag);
  const props = tag === 'item' ? itemProps(ctx, stack) : comp?.props;
  if (props) return { own: Object.fromEntries(props.map((p) => [p.name, propAttr(p)])), required: new Set(props.filter((p) => p.default === undefined).map((p) => p.name)) };
  // `<a>` in a social row carries its icon.
  const own = { ...TAGS[tag]?.attrs };
  if (tag === 'a' && stack[stack.length - 1]?.name === 'social') own.icon = { doc: 'Icon picture', kind: 'image' };
  return { own, required: new Set() };
}

function tagItems(ctx: CompletionContext, stack: Open[]): CompletionItem[] {
  const parent = stack[stack.length - 1]?.name || '';
  const parentComp = ctx.components?.find((c) => c.name === parent);
  const items: CompletionItem[] = [];
  Object.entries(TAGS).forEach(([name, t]) => {
    if (name === 'item' && !parentComp?.lists.length) return;
    const fits = t.inside?.includes(parent) || (name === 'item' && !!parentComp);
    const snippet = t.snippet ?? (VOID_TAGS.has(name) || t.empty ? ' $0/>' : `>$0</${name}>`);
    items.push({ label: name, kind: 'tag', insert: `${name}${snippet}`, snippet: true, detail: t.doc, rank: fits ? 0 : t.inside ? 4 : 2 });
  });
  (ctx.components || []).forEach((c) => {
    let n = 0;
    const required = c.props.filter((p) => p.default === undefined).map((p) => ` ${p.name}="$${++n}"`);
    const list = c.lists[0];
    const body = list
      ? `>\n\t<item${list.name ? ` into="${list.name}"` : ''}${list.props.filter((p) => p.default === undefined).map((p) => ` ${p.name}="$${++n}"`).join('')} />$0\n</${c.name}>`
      : c.areas.length
        ? `>$0</${c.name}>`
        : ' />$0';
    items.push({
      label: c.name,
      kind: 'component',
      insert: `${c.name}${required.join('')}${body}`,
      snippet: true,
      detail: 'Component',
      doc: [...c.props, ...c.lists.flatMap((l) => l.props)].map((p) => `${p.name}${p.default === undefined ? ' (required)' : ` = ${p.default || 'empty'}`}`).join('\n'),
      rank: 1,
    });
  });
  return items;
}

const colorItems = (ctx: CompletionContext): CompletionItem[] =>
  (ctx.colors || []).map((c) => ({ label: c.name, kind: 'color', insert: c.value, detail: c.value, color: c.value, rank: 0 }));

/** Inside CSS (`style="…"`, `<style>`): a property, or the value of one. */
function cssAt(css: string, offset: number, ctx: CompletionContext): Completions {
  // The declaration being written: after the last `;` outside parentheses.
  let start = 0;
  let depth = 0;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '(') depth++;
    else if (css[i] === ')') depth--;
    else if (css[i] === ';' && depth <= 0) start = i + 1;
  }
  const decl = css.slice(start);
  const colon = decl.indexOf(':');
  if (colon < 0) {
    const typed = /[\w-]*$/.exec(decl)![0];
    return {
      from: offset - typed.length,
      to: offset,
      items: Object.entries(CSS_PROPS).map(([name, p]) => ({ label: name, kind: 'property', insert: `${name}:`, more: !!(p.values || p.color), rank: name.startsWith('mso-') ? 3 : 1 })),
    };
  }
  const prop = decl.slice(0, colon).trim();
  const written = decl.slice(colon + 1);
  const cid = /url\(\s*["']?([^"')]*)$/.exec(written);
  if (cid) return { from: offset - cid[1].length, to: offset, items: imageItems(ctx) };
  const typed = /[^\s,]*$/.exec(written)![0];
  const spec = CSS_PROPS[prop];
  const items: CompletionItem[] = [];
  if (isColorProp(prop) || /^border/.test(prop)) items.push(...colorItems(ctx));
  // A whole value ("Arial, sans-serif") only at its start.
  const first = !written.slice(0, written.length - typed.length).trim();
  spec?.values?.forEach((v) => (first || !/\s/.test(v)) && items.push({ label: v, kind: 'value', insert: v, rank: 1 }));
  return { from: offset - typed.length, to: offset, items };
}

const imageItems = (ctx: CompletionContext): CompletionItem[] => (ctx.images || []).map((p) => ({ label: p, kind: 'image', insert: p, rank: 1 }));

const variableItems = (ctx: CompletionContext): CompletionItem[] =>
  (ctx.variables || []).map((v, i) => ({ label: v.token, kind: 'variable', insert: v.token, detail: v.detail, rank: Math.min(9, Math.floor(i / 20)) }));

/** A variable or prop being typed right before `offset` (`$na`, `{{ti`). */
function variableStart(text: string): string | undefined {
  return /(?:\{\{[^{}\n]*|\$!?\{?[\w.]*)$/.exec(text)?.[0];
}

/** `#anchor`s of the source. */
const anchorsOf = (src: string) => Array.from(new Set(Array.from(src.matchAll(/\sid\s*=\s*"([^"$#{}\s]+)"/g), (m) => m[1])));

/** Is there anything to complete here at all? (Most of what's typed is text.) */
export function mayComplete(src: string, offset: number): boolean {
  const { kind } = spotAt(src, offset);
  return kind === 'text' ? variableStart(src.slice(Math.max(0, offset - 80), offset)) !== undefined : kind !== 'none';
}

export function completionsAt(src: string, offset: number, ctx: CompletionContext = {}): Completions | null {
  const spot = spotAt(src, offset);
  const { stack } = spot;
  if (spot.kind === 'none') return null;
  if (spot.kind === 'css') return cssAt(spot.value!, offset, ctx);
  if (spot.kind === 'close') {
    const names = stack.map((o) => o.name).reverse();
    return { from: spot.from, to: offset + (src[offset] === '>' ? 1 : 0), items: names.slice(0, 1).map((n) => ({ label: n, kind: 'tag', insert: `${n}>`, detail: 'Close', rank: 0 })) };
  }
  if (spot.kind === 'tag') return { from: spot.from, to: offset + (src[offset] === '>' ? 1 : 0), items: tagItems(ctx, stack) };
  if (spot.kind === 'text') {
    const typed = variableStart(src.slice(Math.max(0, offset - 80), offset));
    return typed === undefined ? null : { from: offset - typed.length, to: closeOf(src, offset), items: variableItems(ctx) };
  }
  if (spot.kind === 'attr') {
    const { own, required } = attrsFor(spot.tag!, ctx, stack);
    const isUse = !!ctx.components?.some((c) => c.name === spot.tag);
    const taken = new Set(spot.attrs);
    const inComponentUse = !!ctx.components?.some((c) => c.name === stack[stack.length - 1]?.name && (c.areas.some(Boolean) || c.lists.some((l) => l.name)));
    // A component's attributes are its props: `class` or `hide-on` do nothing there.
    const all = { ...(isUse || spot.tag === 'item' ? {} : GLOBAL_ATTRS), ...own };
    if (inComponentUse) all.into = GLOBAL_ATTRS.into;
    else delete all.into;
    // The rest of a name already written is replaced; its value is kept.
    let to = offset;
    while (to < src.length && NAME.test(src[to])) to++;
    const hasValue = src[to] === '=';
    return {
      from: spot.from,
      to,
      items: Object.entries(all)
        .filter(([name]) => !taken.has(name))
        .map(([name, a]) => ({
          label: name,
          kind: 'attribute',
          insert: a.kind === 'bool' || hasValue ? name : `${name}="$1"$0`,
          snippet: !(a.kind === 'bool' || hasValue),
          detail: a.doc,
          more: !hasValue && !!(a.values || (a.kind && a.kind !== 'bool')) ? true : name === 'into',
          rank: required.has(name) ? 0 : name in own ? 1 : 2,
        })),
    };
  }
  // In a value.
  const value = spot.value!;
  const typedVar = variableStart(value);
  if (typedVar !== undefined && typedVar !== '') return { from: offset - typedVar.length, to: closeOf(src, offset), items: variableItems(ctx) };
  const name = spot.attr!;
  if (name === 'style') return cssAt(value, offset, ctx);
  const { own } = attrsFor(spot.tag!, ctx, stack);
  const spec = own[name] || GLOBAL_ATTRS[name];
  if (name === 'class') {
    const typed = /\S*$/.exec(value)![0];
    const have = new Set(value.slice(0, value.length - typed.length).split(/\s+/));
    let to = offset;
    while (to < src.length && /[\w-]/.test(src[to])) to++;
    return { from: offset - typed.length, to, items: (ctx.classes || []).filter((c) => !have.has(c.name)).map((c) => ({ label: c.name, kind: 'class', insert: c.name, detail: c.summary, color: c.color, rank: 1 })) };
  }
  const quote = src[spot.valueFrom! - 1];
  const end = src.indexOf(quote, offset);
  // Up to the closing quote, unless it's on another line (it isn't this one's).
  const to = end >= 0 && !src.slice(offset, end).includes('\n') ? end : offset;
  const items: CompletionItem[] = (spec?.values || []).map((v, i) => ({ label: v, kind: 'value', insert: v, rank: Math.min(i, 9) }));
  if (spec?.kind === 'color') items.push(...colorItems(ctx));
  if (spec?.kind === 'image') items.push(...imageItems(ctx));
  if (spec?.kind === 'link') {
    (ctx.links || []).forEach((l) => items.push({ label: l.name, kind: 'link', insert: l.url, detail: l.url, rank: 0 }));
    anchorsOf(src).forEach((id) => items.push({ label: `#${id}`, kind: 'link', insert: `#${id}`, detail: 'In this email', rank: 1 }));
    ['https://', 'mailto:', 'tel:'].forEach((p) => items.push({ label: p, kind: 'link', insert: p, rank: 2 }));
  }
  if (name === 'into') {
    const comp = ctx.components?.find((c) => c.name === stack[stack.length - 1]?.name);
    const names = spot.tag === 'item' ? comp?.lists.map((l) => l.name) : comp?.areas;
    (names || []).filter(Boolean).forEach((n) => items.push({ label: n, kind: 'value', insert: n, rank: 0 }));
  }
  return items.length ? { from: spot.valueFrom!, to, items } : null;
}

/** The same for a plain HTML email: its tags and attributes are Monaco's own, what goes in them is ours. */
export function htmlCompletionsAt(src: string, offset: number, ctx: CompletionContext = {}): Completions | null {
  const spot = spotAt(src, offset);
  if (spot.kind === 'value' && /^(bgcolor|color)$/i.test(spot.attr!)) return { from: spot.valueFrom!, to: offset, items: colorItems(ctx) };
  if (spot.kind === 'value' && /^background$/i.test(spot.attr!)) return { from: spot.valueFrom!, to: offset, items: imageItems(ctx) };
  return spot.kind === 'css' || spot.kind === 'value' || spot.kind === 'text' ? completionsAt(src, offset, ctx) : null;
}

/** Past the `}` / `}}` the editor closed by itself. */
function closeOf(src: string, offset: number): number {
  let to = offset;
  while (to < offset + 2 && src[to] === '}') to++;
  return to;
}
