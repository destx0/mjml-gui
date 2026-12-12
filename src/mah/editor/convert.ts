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
import { MahAttr, MahElement, MahNode, RAW_TEXT_TAGS, VOID_TAGS, cloneNode, el, isBlankText, text } from '../ast';
import { isBlockContent, printInline } from '../format';
import { expandIncludes } from '../include';
import { parseMah } from '../parse';
import { getTemplateLanguage } from '../../templating';
import { restoreTemplates } from '../../templating/transform';
import { MahDocState, hostOf } from './state';

export const T = {
  box: 'mahl-box',
  row: 'mahl-row',
  col: 'mahl-col',
  btn: 'mahl-btn',
  include: 'mahl-include',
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
const VIEW_TAG: Record<string, string> = { box: 'div', section: 'div', row: 'table', col: 'td', btn: 'a', include: 'div' };

const hasContent = (n: MahElement) => n.children.some((c) => !isBlankText(c)) || (RAW_TEXT_TAGS.has(n.name) && n.children.length > 0);

/** Locked, invisible-to-layers copies (an include's expanded content). */
function frozen(def: any): any {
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
    ...(def.components ? { components: def.components.map(frozen) } : {}),
  };
}

export interface FromAstContext {
  state: MahDocState;
  /** File the nodes come from (includes resolve relative to it). */
  file: string;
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

const textDef = (raw: string) => ({ type: 'textnode', content: decodeEntities(raw), mahText: raw });

/**
 * AST nodes → component definitions. `inline`: the nodes are inline content
 * (whitespace is significant and kept); otherwise whitespace only records
 * blank lines.
 */
export function componentDefs(nodes: MahNode[], ctx: FromAstContext, inline = false): any[] {
  const out: any[] = [];
  let blank = false;
  for (const n of nodes) {
    if (n.type === 'text' && inline) {
      out.push(textDef(n.value));
      continue;
    }
    if (n.type === 'text' && !n.value.trim()) {
      if (out.length && (n.value.match(/\n/g) || []).length >= 2) blank = true;
      continue;
    }
    let def: any;
    if (n.type === 'text') def = textDef(n.value.trim());
    else if (n.type === 'directive') def = { type: T.directive, mahValue: n.value };
    else if (n.type === 'comment' || n.type === 'declaration') def = { type: T.comment, mahValue: n.value, mahDecl: n.type === 'declaration' };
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
  };
  const inline = hasContent(n) && !isBlockContent(n) ? printInline(n.children) : undefined;
  switch (n.name) {
    case 'box':
    case 'section':
    case 'row':
    case 'col': {
      const type = n.name === 'section' ? T.box : (T as any)[n.name];
      return { ...base, type, tagName: VIEW_TAG[n.name], components: componentDefs(n.children, ctx, inline !== undefined) };
    }
    case 'btn':
      return { ...base, type: T.btn, tagName: 'a', content: inline ?? printInline(n.children) };
    case 'include':
      return { ...base, type: T.include, tagName: 'div', mahInner: n.children.map(cloneNode), components: includeDefs(n, ctx) };
    default:
      if (RAW_TEXT_TAGS.has(n.name)) return { ...base, type: T.el, tagName: n.name, content: printInline(n.children), mahInline: true };
      if (VOID_TAGS.has(n.name) || !hasContent(n)) return { ...base, type: T.el, tagName: n.name };
      if (inline === undefined) return { ...base, type: T.el, tagName: n.name, components: componentDefs(n.children, ctx) };
      // Only elements (an image in a div): children stay selectable.
      if (!n.children.some((c) => c.type === 'text' && c.value.trim())) return { ...base, type: T.el, tagName: n.name, components: componentDefs(n.children, ctx, true) };
      // Text with inline markup: edited as rich text.
      return { ...base, type: T.text, tagName: n.name, content: inline };
  }
}

/** An include's expanded content, locked (shown, not edited, on the canvas). */
function includeDefs(n: MahElement, ctx: FromAstContext): any[] {
  const diagnostics: any[] = [];
  const expanded = expandIncludes([cloneNode({ ...n, children: n.children.map(cloneNode) })], { host: hostOf(ctx.state), file: ctx.file, diagnostics });
  return componentDefs(expanded, ctx).map(frozen);
}

/** Re-expand an include after its props (or the component file) changed. */
export function refreshInclude(c: Component, state: MahDocState): void {
  const node = el('include', attrsOf(c), ((c.get('mahInner') as MahNode[]) || []).map(cloneNode));
  c.components().reset(includeDefs(node, { state, file: state.path }) as any);
}

/** Components → AST nodes (blank-line markers as whitespace text). */
export function astOf(components: Component[], editor: Editor): MahNode[] {
  const out: MahNode[] = [];
  components.forEach((c) => {
    if (c.get('mahFrozen')) return;
    if (c.get('mahBlank') && out.length) out.push(text('\n\n'));
    out.push(...nodeOf(c, editor));
  });
  return out;
}

const attrsOf = (c: Component): MahAttr[] => ((c.get('mahAttrs') as MahAttr[]) || []).map((a) => ({ ...a }));

/** Inner source of an inline element: its own content, or (after rich-text edits) its children's HTML. */
function inlineSource(c: Component, editor: Editor): string {
  const children = c.components();
  if (!children.length) return String(c.get('content') ?? '');
  const html = children.map((x: Component) => x.toHTML()).join('');
  return restoreImageSources(restoreTemplates(html, getTemplateLanguage(editor)));
}

function nodeOf(c: Component, editor: Editor): MahNode[] {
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
    if (type === T.include) node.children = ((c.get('mahInner') as MahNode[]) || []).map(cloneNode);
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
