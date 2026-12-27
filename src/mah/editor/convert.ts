/**
 * .mah AST ⇄ GrapesJS components.
 *
 * Every component made from .mah carries its tag (`mahTag`), its attributes
 * in source order (`mahAttrs`, raw values) and whether a blank line preceded
 * it (`mahBlank`). Elements with inline content (`<p>`, `<a>`, `<btn>`…) keep
 * their inner source verbatim in `content`, so entities, Velocity references
 * and spacing survive a round trip. Components that come from elsewhere
 * (rich-text edits, blocks) are serialized through their HTML.
 */
import type { Component, Editor } from 'grapesjs';
import { MahAttr, MahElement, MahNode, MahOrigin, PRIMITIVE_TAGS, RAW_TEXT_TAGS, VOID_TAGS, cloneNode, el, isBlankText, isComponentTag, text } from '../ast';
import { primitivePreview, px } from '../lower';
import { isBlockSource, isPicture, printInline, printMah } from '../format';
import { SLOT_SENTINEL, componentTarget, expandIncludeForCanvas } from '../include';
import { parseMah } from '../parse';
import { getTemplateLanguage } from '../../templating';
import { restoreTemplates } from '../../templating/transform';
import { isInertTag } from './safeCanvas';
import { MahDocState, hostOf } from './state';

export const T = {
  box: 'mahl-box',
  row: 'mahl-row',
  col: 'mahl-col',
  btn: 'mahl-btn',
  include: 'mahl-include',
  /** A built-in block (`<grid>`, `<menu>`, `<social>`, `<video>`): shows what it compiles to. */
  prim: 'mahl-prim',
  slot: 'mahl-slot',
  directive: 'mahl-directive',
  comment: 'mahl-comment',
  el: 'mahl-el',
  text: 'mahl-text',
} as const;

export const MAH_TYPES = new Set<string>(Object.values(T));

/** On canvas-only image swaps (placeholders): the src the source has. */
export const ORIGINAL_SRC = 'data-mah-src';

/** Put back image sources the canvas replaced (after rich-text edits re-read the canvas HTML). */
export function restoreImageSources(html: string): string {
  return html.replace(/<img\b[^>]*>/gi, (tag) => {
    const original = new RegExp(`\\s${ORIGINAL_SRC}="([^"]*)"`).exec(tag);
    if (!original) return tag;
    return tag.replace(original[0], '').replace(/\ssrc="[^"]*"/, ` src="${original[1]}"`);
  });
}

/** Canvas tag for each layout tag. */
const VIEW_TAG: Record<string, string> = { box: 'div', row: 'table', col: 'td', btn: 'a', include: 'div' };

const hasContent = (n: MahElement) => n.children.some((c) => !isBlankText(c)) || (RAW_TEXT_TAGS.has(n.name) && n.children.length > 0);

/** Locked, invisible-to-layers copies (an include's chrome), leaving live `<content>` slots editable. */
function frozen(def: any, inUse = false): any {
  if (def.type === T.slot) return inUse ? { ...def, selectable: false, droppable: false, mahFrozen: true, components: (def.components || []).map((d: any) => frozen(d, true)) } : def;
  return {
    ...def,
    selectable: false,
    hoverable: false,
    draggable: false,
    droppable: false,
    editable: false,
    copyable: false,
    removable: false,
    layerable: false,
    highlightable: false,
    mahFrozen: true,
    // What a component in a component is given is part of the outer one.
    ...(def.components ? { components: def.components.map((d: any) => frozen(d, inUse || def.type === T.include)) } : {}),
  };
}

export interface FromAstContext {
  state: MahDocState;
  /** File the nodes come from (includes resolve relative to it). */
  file: string;
  /** Component files being drawn (one that uses itself stops there). */
  chain?: string[];
}

let decoder: HTMLTextAreaElement | null = null;

/** Entities → characters (text nodes show decoded text). */
export function decodeEntities(raw: string): string {
  if (!/&/.test(raw)) return raw;
  if (typeof document === 'undefined') return raw;
  decoder = decoder || document.createElement('textarea');
  decoder.innerHTML = raw;
  return decoder.value;
}

const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;');

const textDef = (raw: string, n?: MahNode) => ({ type: 'textnode', content: decodeEntities(raw), mahText: raw, ...originOf(n) });

const originOf = (n?: MahNode) => (n && 'origin' in n && n.origin ? { mahOrigin: n.origin } : {});

/**
 * AST nodes → component definitions. `inline`: the nodes are inline content
 * (whitespace is significant and kept); otherwise whitespace only records
 * blank lines.
 */
export function componentDefs(nodes: MahNode[], ctx: FromAstContext, inline = false): any[] {
  const out: any[] = [];
  let blank = false;
  for (const [i, n] of nodes.entries()) {
    if (n.type === 'text' && inline) {
      out.push(textDef(n.value, n));
      continue;
    }
    if (n.type === 'text' && !n.value.trim()) {
      if (out.length && (n.value.match(/\n/g) || []).length >= 2) blank = true;
      // Two pictures: the space between them shows.
      if (i && nodes[i + 1] && isPicture(nodes[i - 1]) && isPicture(nodes[i + 1])) out.push(textDef('\n'));
      continue;
    }
    let def: any;
    if (n.type === 'text') def = textDef(n.value.trim(), n);
    else if (n.type === 'directive') def = { type: T.directive, mahValue: n.value, ...originOf(n) };
    else if (n.type === 'comment' || n.type === 'declaration') def = { type: T.comment, mahValue: n.value, mahDecl: n.type === 'declaration', ...originOf(n) };
    else def = elementDef(n, ctx);
    if (blank) def.mahBlank = true;
    blank = false;
    out.push(def);
  }
  return out;
}

function elementDef(n: MahElement, ctx: FromAstContext): any {
  const base = {
    mahTag: n.name,
    mahAttrs: n.attrs.map((a) => ({ ...a })),
    ...(n.selfClosing ? { mahSelfClosing: true } : {}),
    ...originOf(n),
  };
  if (PRIMITIVE_TAGS.has(n.name)) {
    return { ...base, type: T.prim, tagName: 'div', mahInner: n.children.map(cloneNode), components: primitiveDefs(n, ctx) };
  }
  const inline = hasContent(n) && !isBlockSource(n) ? printInline(n.children) : undefined;
  // `<IconCard>` and `<include src>` are both component uses.
  switch (isComponentTag(n.name) ? 'include' : n.name) {
    case 'box':
    case 'row':
    case 'col': {
      const type = (T as any)[n.name];
      return { ...base, type, tagName: VIEW_TAG[n.name], components: componentDefs(n.children, ctx, inline !== undefined) };
    }
    case 'btn':
      return { ...base, type: T.btn, tagName: 'a', content: inline ?? printInline(n.children) };
    case 'include': {
      const exp = includeExpansion(n, ctx);
      return {
        ...base,
        type: T.include,
        tagName: 'div',
        mahInner: n.children.map(cloneNode),
        mahUnused: exp.unused,
        mahHasSlots: exp.hasSlots,
        components: exp.components,
      };
    }
    case SLOT_SENTINEL: {
      const slotName = String(n.attrs.find((a) => a.name === 'name')?.value || '');
      const isFallback = n.attrs.some((a) => a.name === 'data-fallback');
      // Content with an inline element (an image beside paragraphs) keeps its whitespace, as a <box> does,
      // so the include saves back exactly as written.
      const kids = componentDefs(n.children, ctx, hasContent(n) && !isBlockSource(n));
      return {
        type: T.slot,
        tagName: 'div',
        mahTag: 'content',
        mahSlot: slotName,
        mahAttrs: [],
        ...originOf(n),
        // Example text, until something else is there.
        ...(isFallback ? { mahExample: printMah(n.children, { source: true }) } : {}),
        components: isFallback ? kids.map((d: any) => frozen(d)) : kids,
      };
    }
    default:
      // Code and pages of their own (`<script>`, `<iframe>`): a stand-in is drawn, and what is written stays.
      if (isInertTag(n.name)) return { ...base, type: T.el, tagName: 'div', content: printInline(n.children), mahInline: true, mahInert: true, mahInner: n.children.map(cloneNode) };
      if (RAW_TEXT_TAGS.has(n.name)) return { ...base, type: T.el, tagName: n.name, content: printInline(n.children), mahInline: true };
      // A text whose prop is empty is still one, to write in.
      if (!VOID_TAGS.has(n.name) && !hasContent(n) && n.origin?.node.type === 'element' && n.origin.node.children.some((c) => c.type === 'text' && c.value.trim())) return { ...base, type: T.text, tagName: n.name, content: '' };
      if (VOID_TAGS.has(n.name) || !hasContent(n)) return { ...base, type: T.el, tagName: n.name };
      if (inline === undefined) return { ...base, type: T.el, tagName: n.name, components: componentDefs(n.children, ctx) };
      // Only elements (an image in a div): children stay selectable.
      if (!n.children.some((c) => c.type === 'text' && c.value.trim())) return { ...base, type: T.el, tagName: n.name, components: componentDefs(n.children, ctx, true) };
      // Text with inline markup: edited as rich text.
      return { ...base, type: T.text, tagName: n.name, content: inline };
  }
}

/** An include's expanded chrome (frozen) with live drop-target slots for `<content>`. */
function includeExpansion(n: MahElement, ctx: FromAstContext): { components: any[]; unused: MahNode[]; hasSlots: boolean } {
  const res = expandIncludeForCanvas(cloneNode({ ...n, children: n.children.map(cloneNode) }), {
    host: hostOf(ctx.state),
    file: ctx.file,
    diagnostics: [],
    chain: ctx.chain,
  });
  const { path } = componentTarget(n, ctx.file, hostOf(ctx.state));
  const inner = { ...ctx, chain: [...(ctx.chain || [ctx.file]), ...(path ? [path] : [])] };
  return {
    components: componentDefs(res.nodes, inner).map((d: any) => frozen(d)),
    unused: res.unused,
    hasSlots: res.hasSlots,
  };
}

/** A built-in block's canvas: what it compiles to, frozen (its source is edited in the code view and its attributes). */
export function primitiveDefs(n: MahElement, ctx: FromAstContext): any[] {
  const body = ctx.state.body || [];
  const width = px(body.find((a) => a.name === 'width')?.value) ?? 600;
  const stackAt = px(body.find((a) => a.name === 'stack-at')?.value) ?? 600;
  return componentDefs(primitivePreview(n, { width, stackAt, file: ctx.file }), ctx).map((d: any) => frozen(d));
}

/** Re-draw a built-in block after its attributes changed. */
export function refreshPrimitive(c: Component, state: MahDocState, editor?: Editor): void {
  const run = () => {
    const node = el(String(c.get('mahTag') || 'grid'), attrsOf(c), ((c.get('mahInner') as MahNode[]) || []).map(cloneNode));
    c.components().reset(primitiveDefs(node, { state, file: state.path }) as any, { avoidStore: true } as any);
  };
  const um: any = editor?.UndoManager;
  if (um?.skip) um.skip(run);
  else run();
}

/** All live `<content>` slot components owned by an `<include>` (never crossing into nested includes). */
export function includeSlotsOf(c: Component): Component[] {
  const out: Component[] = [];
  const walk = (list: Component[]) => {
    list.forEach((child) => {
      const t = child.get('type');
      if (t === T.slot) {
        out.push(child);
        return;
      }
      if (t === T.include) return;
      walk(child.components().models);
    });
  };
  walk(c.components().models);
  return out;
}

/** A `<content>` area with only its example text in it. */
export function showsExample(slot: Component, editor: Editor): boolean {
  const example = slot.get('mahExample') as string | undefined;
  if (example === undefined) return false;
  const kids = slot.components().models as Component[];
  return kids.every((c) => c.get('mahFrozen')) || printMah(astOf(kids, editor), { source: true }) === example;
}

/** Serialize an `<include>`'s live slot children back to AST nodes (re-attaching `into` on named slots). */
export function includeChildrenOf(c: Component, editor: Editor): MahNode[] {
  const slots = includeSlotsOf(c);
  if (!slots.length) return ((c.get('mahInner') as MahNode[]) || []).map(cloneNode);
  const out: MahNode[] = [];
  slots.forEach((slot) => {
    const slotName = String(slot.get('mahSlot') || '');
    if (showsExample(slot, editor)) return;
    const nodes = astOf(slot.components().models, editor);
    if (slotName) {
      nodes.forEach((n) => {
        if (n.type === 'element' && !n.attrs.some((a) => a.name === 'into')) {
          n.attrs.unshift({ name: 'into', value: slotName });
        }
      });
    }
    out.push(...nodes);
  });
  // The items of its lists aren't live on the canvas: they stay as written, before or after the content.
  const inner = ((c.get('mahInner') as MahNode[]) || []).filter((n) => !isBlankText(n));
  const items = inner.filter((n) => n.type === 'element' && n.name === 'item').map(cloneNode);
  if (items.length) inner[0].type === 'element' && inner[0].name === 'item' ? out.unshift(...items) : out.push(...items);
  const unused = (c.get('mahUnused') as MahNode[]) || [];
  if (unused.length) out.push(...unused.map(cloneNode));
  return out;
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const sameOrigin = (a?: MahOrigin, b?: MahOrigin) => a?.node === b?.node && a?.path === b?.path && a?.whole === b?.whole;

/**
 * Bring what is drawn up to date. Blocks that are still there stay the same
 * ones, so they keep the selection and what was done to them can be undone.
 */
function patch(parent: Component, defs: any[], editor?: Editor): void {
  const kids = parent.components().models as Component[];
  const fits =
    !!editor &&
    kids.length === defs.length &&
    kids.every((k, i) => k.get('type') === defs[i].type && (defs[i].type === T.include || (k.get('mahTag') || '') === (defs[i].mahTag || '')) && !!k.get('mahDecl') === !!defs[i].mahDecl);
  if (!fits) return void parent.components().reset(defs as any, { avoidStore: true } as any);
  kids.forEach((k, i) => {
    const def = defs[i];
    const next: Record<string, unknown> = {};
    const take = (key: string) => same(k.get(key), def[key]) || (next[key] = def[key]);
    ['mahAttrs', 'mahValue', 'mahTag'].forEach((key) => key in def && take(key));
    sameOrigin(k.get('mahOrigin'), def.mahOrigin) || (next.mahOrigin = def.mahOrigin);
    if (!!k.get('mahBlank') !== !!def.mahBlank) next.mahBlank = def.mahBlank;
    if (def.type === 'textnode') {
      take('content');
      take('mahText');
    } else if ('content' in def && inlineSource(k, editor!) !== def.content) {
      k.components().length && k.components().reset([] as any, { avoidStore: true } as any);
      next.content = def.content;
    }
    if (def.type === T.include || def.type === T.prim) {
      take('mahInner');
      Object.keys(next).length && k.set(next as any, { avoidStore: true } as any);
      return;
    }
    if (def.mahInert) take('mahInner');
    if (def.type === T.slot && !same(k.get('mahExample'), def.mahExample)) next.mahExample = def.mahExample;
    Object.keys(next).length && k.set(next as any, { avoidStore: true } as any);
    // Its content is the email's own, already there.
    if (def.type === T.slot && def.mahExample === undefined && !k.get('mahFrozen')) return;
    if (def.components) patch(k, def.components, editor);
  });
}

/** Re-expand an include after its props (or the component file) changed, keeping live slot content. */
export function refreshInclude(c: Component, state: MahDocState, editor?: Editor): void {
  const inner =
    editor && includeSlotsOf(c).length
      ? includeChildrenOf(c, editor)
      : ((c.get('mahInner') as MahNode[]) || []).map(cloneNode);
  const run = () => {
    c.set('mahInner', inner.map(cloneNode), { silent: true });
    const node = el(String(c.get('mahTag') || 'include'), attrsOf(c), inner);
    const exp = includeExpansion(node, { state, file: state.path });
    c.set('mahUnused', exp.unused, { silent: true });
    c.set('mahHasSlots', exp.hasSlots, { silent: true });
    patch(c, exp.components, editor);
  };
  const um: any = editor?.UndoManager;
  if (um?.skip) um.skip(run);
  else run();
}

/** Drawn, but not in the source: a component's own parts. What is around the variants side by side is locked, yet written. */
export const isUnwritten = (c: Component): boolean => !!c.get('mahFrozen') && !c.get('mahBoard');

/** Components → AST nodes (blank-line markers as whitespace text). */
export function astOf(components: Component[], editor: Editor): MahNode[] {
  const out: MahNode[] = [];
  components.forEach((c) => {
    if (isUnwritten(c)) return;
    if (c.get('mahBlank') && out.length) out.push(text('\n\n'));
    out.push(...nodeOf(c, editor));
  });
  return out;
}

export const attrsOf = (c: Component): MahAttr[] => ((c.get('mahAttrs') as MahAttr[]) || []).map((a) => ({ ...a }));

/** Browsers write inline colors back as `rgb(…)`: hex, as people write them. */
const hexColors = (html: string) =>
  html.replace(/\sstyle="[^"]*"/g, (attr) => attr.replace(/\brgb\((\d+), ?(\d+), ?(\d+)\)/g, (_m, ...rgb) => `#${rgb.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`));

/** Inner source of an inline element: its own content, or (after rich-text edits) its children's HTML. */
export function inlineSource(c: Component, editor: Editor): string {
  const children = c.components();
  if (!children.length) return String(c.get('content') ?? '');
  const html = children.map((x: Component) => x.toHTML()).join('');
  return restoreImageSources(restoreTemplates(hexColors(html), getTemplateLanguage(editor)));
}

export function nodeOf(c: Component, editor: Editor): MahNode[] {
  const type = String(c.get('type') || '');
  if (type === T.directive) return [{ type: 'directive', value: String(c.get('mahValue')) }];
  if (type === T.comment) return [{ type: c.get('mahDecl') ? 'declaration' : 'comment', value: String(c.get('mahValue')) }];
  if (type === 'textnode') {
    const content = String(c.get('content') ?? '');
    const raw = c.get('mahText') as string | undefined;
    const value = raw !== undefined && decodeEntities(raw) === content ? raw : escapeText(content);
    return value ? [text(value)] : [];
  }
  const tag = c.get('mahTag') as string | undefined;
  if (tag && MAH_TYPES.has(type)) {
    const node = el(tag, attrsOf(c));
    if (c.get('mahSelfClosing')) node.selfClosing = true;
    if (type === T.include) node.children = includeChildrenOf(c, editor);
    else if (type === T.prim || c.get('mahInert')) node.children = ((c.get('mahInner') as MahNode[]) || []).map(cloneNode);
    else if (type === T.slot) return astOf(c.components().models, editor);
    else if (type === T.text || type === T.btn || c.get('mahInline')) {
      const inner = inlineSource(c, editor);
      node.children = inner ? [text(inner)] : [];
    } else node.children = astOf(c.components().models, editor);
    if (node.children.length) node.selfClosing = false;
    return [node];
  }
  // Not made from .mah (a block, a rich-text edit): through its HTML.
  const html = restoreImageSources(restoreTemplates(c.toHTML(), getTemplateLanguage(editor)));
  return parseMah(html).doc.children.filter((n) => !isBlankText(n));
}
