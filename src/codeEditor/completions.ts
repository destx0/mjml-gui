/**
 * Code completion for `.mah`, without Monaco: what can go at an offset of a
 * source. Tags and their attributes come from `mah/schema.ts`; components,
 * classes, colours, images, links and variables from the open project
 * (`CompletionContext`).
 */
import type { KnownNames } from './knownNames';
import { INLINE_TAGS, VOID_TAGS } from '../mah/ast';
import { CSS_PROPS } from '../mah/cssProps';
import type { ComponentPropSpec } from '../mah/include';
import { AttrKind, AttrSpec, GLOBAL_ATTRS, TAGS, TagSpec, useful } from '../mah/schema';

export type CompletionKind = 'tag' | 'component' | 'attribute' | 'value' | 'class' | 'color' | 'property' | 'variable' | 'image' | 'link' | 'directive';

export interface CompletionItem {
  label: string;
  kind: CompletionKind;
  /** Text (or snippet) that goes in. */
  insert: string;
  snippet?: boolean;
  /** Short note beside the label. */
  detail?: string;
  /** Markdown, shown beside the list. */
  doc?: string;
  /** Goes on to the snippet's next stop (the first is back in the tag, for its attributes). */
  skip?: boolean;
  /** Lower comes first. */
  rank?: number;
  /** Ask again right after (a value follows the attribute). */
  more?: boolean;
  /** Spaces its line starts with too many: `#end` goes under its `#if`. */
  outdent?: number;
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
  /** The note its file starts with. */
  about?: string;
  props: ComponentPropSpec[];
  lists: { name: string; props: ComponentPropSpec[] }[];
  /** Named content areas ('' = the default one). */
  areas: string[];
}

export interface CompletionContext {
  /** What tells a name nothing has from one that is right. */
  names?: KnownNames;
  components?: ComponentInfo[];
  classes?: { name: string; summary?: string; color?: string }[];
  colors?: { name: string; value: string }[];
  /** `$name`, a component's own `{{prop}}`. */
  variables?: { token: string; detail?: string }[];
  /** `cid:logo`, `assets/photo.jpg`. */
  images?: string[];
  links?: { name: string; url: string }[];
  /** Values the project already gives this attribute, most used first. */
  used?: (tag: string, attr: string) => string[];
  /** What inboxes make of a CSS property: `ok`, or who doesn't take it. */
  cssSupport?: (prop: string) => { ok: boolean; text: string; missing: boolean } | undefined;
  /** What the test data in use has for `lead.city`. */
  testValue?: (path: string) => { value: unknown; from: string } | undefined;
  /** The address a picture of the project shows from; '' when there is no such picture. */
  imageUrl?: (src: string) => string;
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
const PROP_DOC: Record<string, string> = { color: 'Color', image: 'Picture', url: 'Address', boolean: 'On or off', number: 'Number', textarea: 'Text, several lines', select: 'One of a list', text: 'Text' };
const propAttr = (p: ComponentPropSpec): AttrSpec => ({
  doc: PROP_DOC[p.kind],
  ...(p.default === undefined ? {} : { default: p.default || 'empty' }),
  ...(PROP_ATTR[p.kind] ? { kind: PROP_ATTR[p.kind] } : {}),
  ...(p.kind === 'boolean' ? { values: ['true', 'false'] } : p.options ? { values: p.options } : {}),
});

/** The attributes of `tag`, its own first. */
export function attrsFor(tag: string, ctx: CompletionContext, stack: Open[]): { own: Record<string, AttrSpec>; required: Set<string> } {
  const comp = ctx.components?.find((c) => c.name === tag);
  const props = tag === 'item' ? itemProps(ctx, stack) : comp?.props;
  if (props) return { own: Object.fromEntries(props.map((p) => [p.name, propAttr(p)])), required: new Set(props.filter((p) => p.default === undefined).map((p) => p.name)) };
  // `<a>` in a social row carries its icon.
  const own = { ...TAGS[tag]?.attrs };
  if (tag === 'a' && stack[stack.length - 1]?.name === 'social') own.icon = { doc: 'Icon picture', kind: 'image' };
  return { own, required: new Set() };
}

const IN_LABEL = new Set(['btn', 'a', 'p', 'h1', 'h2', 'h3', 'h4', 'span', 'strong', 'b', 'em', 'i']);

/** An attribute, for the pane beside the list. */
function attrDoc(name: string, a: AttrSpec, required: boolean): string {
  const lines = [`**${name}**${required ? ' · required' : ''}`, a.doc];
  if (a.values?.length) lines.push(a.values.map((v) => `\`${v}\``).join(' · '));
  if (a.default) lines.push(`Not set: ${a.default}`);
  if (a.note) lines.push(a.note);
  return lines.join('\n\n');
}

function tagDoc(name: string, t: TagSpec, about = t.doc): string {
  const lines = [`\`<${name}>\``, about];
  if (t.writes) lines.push(`Writes: ${t.writes}`);
  if (t.example) lines.push(`\`\`\`html\n${t.example}\n\`\`\``);
  const attrs = Object.entries(t.attrs || {});
  if (attrs.length) lines.push(attrs.map(([n, a]) => `- \`${n}\` ${a.doc}`).join('\n'));
  if (t.note) lines.push(t.note);
  return lines.join('\n\n');
}

function tagItems(ctx: CompletionContext, stack: Open[]): CompletionItem[] {
  const parent = stack[stack.length - 1]?.name || '';
  const parentComp = ctx.components?.find((c) => c.name === parent);
  const items: CompletionItem[] = [];
  Object.entries(TAGS).forEach(([name, t]) => {
    if (name === 'item' && !parentComp?.lists.length) return;
    const fits = t.inside?.includes(parent) || (name === 'item' && !!parentComp);
    // Text goes in a button or a link, not blocks.
    const rank = fits ? 0 : t.inside || (IN_LABEL.has(parent) && !INLINE_TAGS.has(name)) ? 4 : 2;
    const snippet = t.snippet ?? (VOID_TAGS.has(name) || t.empty ? ' $0/>' : `>$0</${name}>`);
    items.push({ label: name, kind: 'tag', insert: `${name}${snippet}`, snippet: true, detail: t.doc, doc: tagDoc(name, t), rank, skip: snippet.startsWith('$1>') });
    t.variants?.forEach((v) => items.push({ label: v.label, kind: 'tag', insert: `${name}${v.snippet}`, snippet: true, detail: v.doc, doc: tagDoc(name, t, v.doc), rank, skip: v.snippet.includes('$1>') }));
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
      doc: [
        `\`<${c.name}>\``,
        ...(c.about ? [c.about] : []),
        [...c.props, ...c.lists.flatMap((l) => l.props)].map((p) => `- \`${p.name}\` ${PROP_DOC[p.kind].toLowerCase()}, ${p.default === undefined ? '**required**' : `\`${p.default || 'empty'}\` when not set`}`).join('\n'),
      ].filter(Boolean).join('\n\n'),
      rank: 1,
    });
  });
  return items;
}

const colorItems = (ctx: CompletionContext): CompletionItem[] =>
  (ctx.colors || []).map((c) => ({ label: c.name, kind: 'color', insert: c.value, detail: c.value, color: c.value, rank: 0 }));

/** CSS that takes a length in px. */
const SIZED = /^(?:font-size|letter-spacing|(?:min-|max-)?(?:width|height)|(?:padding|margin)(?:-\w+)?|border-(?:radius|width|spacing)|top|left|right|bottom)$/;

/** `16` typed → `16px`. */
const unitItems = (typed: string, units: string[]): CompletionItem[] =>
  /^\d*[1-9]\d*$/.test(typed) ? units.filter((u) => u !== '%' || Number(typed) <= 100).map((u, i) => ({ label: `${typed}${u}`, kind: 'value', insert: `${typed}${u}`, rank: i })) : [];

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
      items: Object.entries(CSS_PROPS).map(([name, p]) => {
        const support = ctx.cssSupport?.(name);
        return {
          label: name,
          kind: 'property',
          insert: `${name}:`,
          more: !!(p.values || p.color),
          rank: name.startsWith('mso-') ? 4 : support?.missing ? 3 : support && !support.ok ? 2 : 1,
          ...(support && !support.ok ? { detail: support.text } : {}),
        };
      }),
    };
  }
  const prop = decl.slice(0, colon).trim();
  const written = decl.slice(colon + 1);
  const cid = /url\(\s*["']?([^"')]*)$/.exec(written);
  if (cid) return { from: offset - cid[1].length, to: offset, items: imageItems(ctx) };
  const typed = /[^\s,]*$/.exec(written)![0];
  const spec = CSS_PROPS[prop];
  const items: CompletionItem[] = SIZED.test(prop) ? unitItems(typed, ['px']) : [];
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

/** `#`, `#fo`: a directive being typed. In the middle of a line only from its first letter ("Order #"). */
const directiveStart = (before: string): string | undefined => {
  const m = /(^|[\s>"';}])(#[a-z]*)$/.exec(before);
  return m && (m[2].length > 1 || /(?:^|\n)[ \t]*#$/.test(before)) ? m[2] : undefined;
};
/** `#if(`, `#if($a && `: where a variable goes. */
const wantsVariable = (before: string) => /#\{?(?:if|elseif)\}?\s*\((?:[^()\n]*[\s(!&|=<>])?$/.test(before);

/** The blocks still open at the end of `before`: `if`, `foreach`, and how far in their lines are. */
function openDirectives(before: string): { word: string; pad: number }[] {
  const open: { word: string; pad: number }[] = [];
  for (const line of before.replace(/##.*$/gm, '').split('\n')) {
    const pad = /^[ \t]*/.exec(line)![0].length;
    for (const [, word, block] of line.matchAll(/#(?:\{?(if|foreach|define|macro|end)\b|@([A-Za-z][\w-]*))/g)) word === 'end' ? open.pop() : open.push({ word: word || `@${block}`, pad });
  }
  return open;
}

/** How far in its line what is being typed starts. */
const typedAt = (before: string, typed: string) => before.length - typed.length - (before.lastIndexOf('\n') + 1);

/** Velocity: a block on lines of its own, or all on one inside a line or value. */
function directiveItems(before: string, typed: string): CompletionItem[] {
  const inside = openDirectives(before.slice(0, before.length - typed.length));
  const own = /(?:^|\n)[ \t]*$/.test(before.slice(0, before.length - typed.length));
  const body = own ? '\n\t$0\n' : '$0';
  const top = inside[inside.length - 1]?.word;
  // A closing line goes under the one that opened the block.
  const outdent = own && top ? Math.max(0, typedAt(before, typed) - inside[inside.length - 1].pad) : 0;
  const item = (label: string, insert: string, detail: string, rank: number, more = false): CompletionItem => ({ label, kind: 'directive', insert, snippet: true, detail, rank, more });
  return [
    ...(top ? [{ ...item('#end', '#end', `Closes the #${top}`, 0), outdent }] : []),
    ...(top === 'if' ? [item('#else', own ? '#else\n\t$0' : '#else$0', 'When no condition above is true', 1), item('#elseif', `#elseif($1)${own ? '\n\t$0' : '$0'}`, 'Another condition', 1, true)].map((it) => ({ ...it, outdent })) : []),
    item('#if', `#if($1)${body}#end`, 'Shown only when a condition is true', 2, true),
    item('#if … #else', own ? '#if($1)\n\t$2\n#else\n\t$0\n#end' : '#if($1)$2#else$0#end', 'One or the other', 2, true),
    item('#foreach', `#foreach(\\$\${1:item} in \\$\${2:items})${body}#end`, 'Repeats for every item of a list', 3),
    item('#set', '#set(\\$${1:name} = ${2:"value"})$0', 'Sets a variable; prints nothing', 4),
  ];
}

/** `#anchor`s of the source. */
const anchorsOf = (src: string) => Array.from(new Set(Array.from(src.matchAll(/\sid\s*=\s*"([^"$#{}\s]+)"/g), (m) => m[1])));

/** Is there anything to complete here at all? (Most of what's typed is text.) */
export function mayComplete(src: string, offset: number): boolean {
  const { kind } = spotAt(src, offset);
  if (kind !== 'text') return kind !== 'none';
  const before = src.slice(Math.max(0, offset - 160), offset);
  return variableStart(before) !== undefined || directiveStart(before) !== undefined || wantsVariable(before);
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
    const directive = directiveStart(src.slice(0, offset));
    if (directive !== undefined) return { from: offset - directive.length, to: offset, items: directiveItems(src.slice(0, offset), directive) };
    const typed = variableStart(src.slice(Math.max(0, offset - 80), offset)) ?? (wantsVariable(src.slice(Math.max(0, offset - 160), offset)) ? '' : undefined);
    return typed === undefined ? null : { from: offset - typed.length, to: closeOf(src, offset), items: variableItems(ctx) };
  }
  if (spot.kind === 'attr') {
    const { own, required } = attrsFor(spot.tag!, ctx, stack);
    const isUse = !!ctx.components?.some((c) => c.name === spot.tag);
    const taken = new Set(spot.attrs);
    const inComponentUse = !!ctx.components?.some((c) => c.name === stack[stack.length - 1]?.name && (c.areas.some(Boolean) || c.lists.some((l) => l.name)));
    // A component's attributes are its props: `class` or `hide-on` do nothing there.
    const all = { ...own, ...(isUse || spot.tag === 'item' ? {} : GLOBAL_ATTRS), ...own };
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
        .filter(([name, a]) => !taken.has(name) && useful(a, spot.attrs || []))
        .map(([name, a]) => ({
          label: name,
          kind: 'attribute',
          insert: a.kind === 'bool' || hasValue ? name : `${name}="$1"$0`,
          snippet: !(a.kind === 'bool' || hasValue),
          detail: required.has(name) ? `Required · ${a.doc.toLowerCase()}` : a.doc,
          doc: attrDoc(name, a, required.has(name)),
          more: !hasValue && !!(a.values || (a.kind && a.kind !== 'bool')) ? true : name === 'into',
          rank: required.has(name) ? 0 : name in own ? 1 : 2,
        })),
    };
  }
  // In a value.
  const value = spot.value!;
  const typedVar = variableStart(value);
  if (typedVar !== undefined && typedVar !== '') return { from: offset - typedVar.length, to: closeOf(src, offset), items: variableItems(ctx) };
  if (wantsVariable(value)) return { from: offset, to: offset, items: variableItems(ctx) };
  const name = spot.attr!;
  const { own } = attrsFor(spot.tag!, ctx, stack);
  const spec = own[name] || GLOBAL_ATTRS[name];
  const directive = spec?.kind && spec.kind !== 'class' ? undefined : directiveStart(value);
  // A `#` alone in a value is as likely a colour or an anchor.
  if (directive && directive.length > 1) return { from: offset - directive.length, to: offset, items: directiveItems(`"${value}`, directive) };
  if (name === 'style') return cssAt(value, offset, ctx);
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
  const items: CompletionItem[] = spec?.units ? unitItems(value, spec.units) : [];
  // What the project uses first, then the usual ones.
  const used = spec && !spec.kind && (spec.units || spec.values) ? (ctx.used?.(spot.tag!, name) || []).filter((v) => v !== value).slice(0, 4) : [];
  used.forEach((v, i) => items.some((x) => x.label === v) || items.push({ label: v, kind: 'value', insert: v, detail: 'Used in this project', rank: 1 + i }));
  (spec?.values || []).forEach((v, i) => items.some((x) => x.label === v) || items.push({ label: v, kind: 'value', insert: v, rank: Math.min(i + 1 + used.length, 9) }));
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
