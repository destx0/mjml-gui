/**
 * A component as it stands on the canvas, back as the source of its file.
 *
 * Each part knows what it was in the file (`mahOrigin`). What wasn't changed
 * is written back as it was, `{{props}}` included. A new value for something
 * that is a prop goes to this use of the component, not into the file.
 */
import type { Component, Editor } from 'grapesjs';
import { MahAttr, MahElement, MahNode, MahOrigin, cloneNode, el, text } from '../ast';
import { parseDecls } from '../css';
import { printInline, printMah } from '../format';
import { PROP_RE, propsOf, substituteProps } from '../include';
import { MAH_TYPES, T, attrsOf, includeSlotsOf, inlineSource, nodeOf, showsExample } from './convert';

const originOf = (c: Component) => c.get('mahOrigin') as MahOrigin | undefined;

interface Context {
  editor: Editor;
  path: string;
  /** What this use sets now. */
  props: Record<string, string>;
  /** Props that can't take a new value: other parts show them too. */
  shared: Set<string>;
  /** New values found, and the props that still show what they did. */
  found: Map<string, Set<string>>;
  /** What each prop showed before. */
  was: Map<string, string>;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** What the file has to say for `now` to be shown, where `raw` said it before. */
function written(raw: string, now: string, ctx: Context): string {
  const shown = (s: string) => substituteProps(s, ctx.props, () => undefined);
  const note = (name: string, value: string) => (ctx.found.get(name) || ctx.found.set(name, new Set()).get(name)!).add(value);
  const slots = Array.from(raw.matchAll(PROP_RE)).map((m) => ({ code: m[0], name: m[1], at: m.index!, was: shown(m[0]) }));
  slots.forEach((s) => ctx.was.set(s.name, s.was));
  if (now === shown(raw)) {
    slots.forEach((s) => note(s.name, s.was));
    return raw;
  }
  if (!slots.length) return now;
  let from = 0;
  let pattern = '^';
  slots.forEach((s, i) => {
    pattern += `${escapeRe(raw.slice(from, s.at))}([\\s\\S]*${i < slots.length - 1 ? '?' : ''})`;
    from = s.at + s.code.length;
  });
  const m = new RegExp(`${pattern}${escapeRe(raw.slice(from))}$`).exec(now);
  if (m && slots.every((s, i) => m[i + 1] === s.was || !ctx.shared.has(s.name))) {
    slots.forEach((s, i) => note(s.name, m[i + 1]));
    return raw;
  }
  // Written anew around it: the props that can still be told apart stay props.
  let out = now;
  slots.forEach((s) => {
    if (s.was.length < 3 || out.split(s.was).length !== 2) return;
    out = out.replace(s.was, () => s.code);
    note(s.name, s.was);
  });
  return out;
}

/** A style, line by line: a colour that is a prop stays one when the padding changes. */
function writtenStyle(raw: string, now: string, ctx: Context): string {
  if (now === substituteProps(raw, ctx.props, () => undefined) || !raw.includes('{{')) return written(raw, now, ctx);
  const lines = raw.split(';').filter((l) => l.trim());
  const old = new Map(lines.map((l) => [l.slice(0, l.indexOf(':')).trim().toLowerCase(), l.slice(l.indexOf(':') + 1).trim()]));
  return parseDecls(now)
    .map((d) => {
      if (d.velocity) return d.value;
      const value = `${d.value}${d.important ? ' !important' : ''}`;
      const had = old.get(d.prop);
      return `${d.prop}: ${had === undefined ? value : written(had, value, ctx)}`;
    })
    .join('; ');
}

function writtenAttrs(raw: MahAttr[], now: MahAttr[], ctx: Context): MahAttr[] {
  return now.map((a) => {
    const had = raw.find((r) => r.name === a.name);
    if (!had || had.value === null || a.value === null) return a;
    return { name: a.name, value: a.name === 'style' ? writtenStyle(had.value, a.value, ctx) : written(had.value, a.value, ctx) };
  });
}

/** Nodes of the file as they were there. */
const asWritten = (nodes: MahNode[]): MahNode[] => nodes.map((n) => cloneNode('origin' in n && n.origin ? n.origin.node : n));

const withProps = (nodes: MahNode[], ctx: Context): string => substituteProps(printInline(nodes), ctx.props, () => undefined);

function partsOf(list: Component[], ctx: Context): MahNode[] {
  const out: MahNode[] = [];
  list.forEach((c) => {
    const origin = originOf(c);
    const own = origin?.path === ctx.path ? origin : undefined;
    if (own?.whole === 'rest') return;
    if (c.get('mahBlank') && out.length) out.push(text('\n\n'));
    out.push(...(own?.whole ? [cloneNode(own.node)] : partOf(c, own?.node, ctx)));
  });
  return out;
}

function partOf(c: Component, was: MahNode | undefined, ctx: Context): MahNode[] {
  const { editor } = ctx;
  const type = String(c.get('type') || '');
  const tag = c.get('mahTag') as string | undefined;
  if (type === 'textnode' || type === T.directive || type === T.comment) {
    const [now] = nodeOf(c, editor);
    if (!now || !was || was.type === 'element' || now.type === 'element') return now ? [now] : [];
    return [{ ...now, value: written(type === 'textnode' && !now.value.startsWith(' ') ? was.value.trim() || was.value : was.value, now.value, ctx) } as MahNode];
  }
  const old = was?.type === 'element' ? was : undefined;
  if (type === T.slot) {
    const node = old ? cloneNode(old) : el('content');
    // Its example text taken out: gone for good.
    if (c.get('mahExample') && !c.components().length) node.children = [];
    return [node];
  }
  if (!tag || !MAH_TYPES.has(type)) return nodeOf(c, editor);
  const node: MahElement = el(tag, writtenAttrs(old?.attrs || [], attrsOf(c), ctx));
  if (c.get('mahSelfClosing')) node.selfClosing = true;
  if (type === T.include) {
    const slots = includeSlotsOf(c).filter((s) => !showsExample(s, editor));
    const inner = (c.get('mahInner') as MahNode[]) || [];
    if (!slots.length) node.children = asWritten(inner);
    else {
      slots.forEach((slot) => {
        const name = String(slot.get('mahSlot') || '');
        const given = partsOf(slot.components().models, ctx);
        name && given.forEach((n) => n.type === 'element' && !n.attrs.some((a) => a.name === 'into') && n.attrs.unshift({ name: 'into', value: name }));
        node.children.push(...given);
      });
      node.children.unshift(...asWritten(inner.filter((n) => n.type === 'element' && n.name === 'item')));
    }
  } else if (type === T.prim) {
    const inner = (c.get('mahInner') as MahNode[]) || [];
    node.children = old && printInline(inner) === withProps(old.children, ctx) ? old.children.map(cloneNode) : asWritten(inner);
  } else if (type === T.text || type === T.btn || c.get('mahInline')) {
    const now = inlineSource(c, editor);
    const value = old ? written(printInline(old.children), now, ctx) : now;
    node.children = value ? [text(value)] : [];
  } else node.children = partsOf(c.components().models, ctx);
  if (node.children.length) node.selfClosing = false;
  return [node];
}

export interface ComponentSource {
  /** What the component's file should be. */
  src: string;
  /** New values for this use's props: only what changed. */
  props: Record<string, string>;
}

/** The component of this use, as drawn and edited on the canvas. */
export function componentSourceOf(use: Component, path: string, editor: Editor): ComponentSource {
  const props = propsOf(el(String(use.get('mahTag') || 'include'), attrsOf(use)));
  const shared = new Set<string>();
  const run = () => {
    const ctx: Context = { editor, path, props, shared, found: new Map(), was: new Map() };
    return { was: ctx.was, src: printMah(partsOf(use.components().models, ctx), { source: true }), found: ctx.found };
  };
  let res = run();
  const before = shared.size;
  // Shown in two places that say different things now: the changed one is text of its own.
  res.found.forEach((values, name) => values.size > 1 && shared.add(name));
  if (shared.size > before) res = run();
  const next: Record<string, string> = {};
  res.found.forEach((values, name) => {
    const [value] = Array.from(values);
    if (values.size === 1 && !shared.has(name) && value !== res.was.get(name)) next[name] = value.includes('"') && value.includes("'") ? value.replace(/"/g, '&quot;') : value;
  });
  return { src: res.src, props: next };
}
