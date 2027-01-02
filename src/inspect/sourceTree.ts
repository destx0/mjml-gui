/**
 * Studio's email as a tree: its tags as they are written, with the Velocity
 * and the Outlook conditions around them as branches. Offsets are the
 * index's, so an element on screen (`data-el-path`) finds its tag here.
 */
import { compile } from 'css-select';
import { blockLabel, scanVm } from '../codeEditor/vmBlocks';
import type { SourceIndex, SourceTagRecord } from '../htmlTools/devtools/sourceTag';
import { decodeEntities } from '../core/htmlText';
import type { INode, INodeAttr } from './types';

/** Of a node: its tag, or what its code spans. */
export interface SourceRef {
  rec?: SourceTagRecord;
  start: number;
  end: number;
}
export const refOf = (n: INode) => n.ref as SourceRef;

const INLINE = /^(a|b|strong|em|i|u|s|span|font|br|sup|sub|small|big|code|abbr|del|ins|wbr)$/;
const TEXT_MAX = 90;

const wordsIn = (html: string) =>
  decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<[^>]*>/g, ' ')
      .replace(/#(?:if|elseif|foreach|set)\s*\((?:[^()]|\([^()]*\))*\)|#\{?(?:else|end)\}?/g, ' '),
  )
    .replace(/(?:\s|\u00a0|\u200b|\u200c|\u034f)+/g, ' ')
    .trim();

const attrsOf = (rec: SourceTagRecord): INodeAttr[] => rec.attrList.map((a) => ({ name: a.name, value: a.bare ? null : decodeEntities(a.rawValue) }));

interface Part {
  start: number;
  end: number;
  node: INode;
  /** Holds what comes until `end`. */
  holds: boolean;
  /** Nobody closes it. */
  open?: boolean;
}

/** What may be left open, and the tags that end it. */
const LEFT_OPEN = /^(li|p|td|th|tr|tbody|thead|tfoot|dt|dd|body|html|option)$/;
const ENDS: [tag: RegExp, by: RegExp][] = [
  [/^li$/, /^li$/],
  [/^d[td]$/, /^d[td]$/],
  [/^t[dh]$/, /^(t[dh]|tr|tbody|tfoot)$/],
  [/^tr$/, /^(tr|tbody|tfoot)$/],
  [/^t(body|head)$/, /^t(body|foot)$/],
  [/^p$/, /^(address|article|aside|blockquote|center|div|dl|fieldset|footer|form|h[1-6]|header|hr|main|menu|nav|ol|p|pre|section|table|ul)$/],
  [/^option$/, /^option$/],
];

export function sourceTree(index: SourceIndex): { roots: INode[]; nodes: INode[] } {
  const src = index.source;
  const parts: Part[] = [];
  const node = (kind: INode['kind'], key: string, tag: string, ref: SourceRef, attrs: INodeAttr[] = [], line?: number): INode => ({ key, kind, tag, attrs, text: '', parent: null, children: [], line, ref });

  index.tags.forEach((rec) => {
    const end = rec.closeEnd ?? rec.openEnd;
    parts.push({ start: rec.openStart, end, holds: !rec.selfClosing && rec.closeEnd !== undefined, node: node('element', rec.id, rec.tagName, { rec, start: rec.openStart, end }, attrsOf(rec), rec.line) });
  });

  // Not what is inside a tag, or a stylesheet.
  const inTag = (at: number) => {
    let [lo, hi] = [0, index.tags.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      index.tags[mid].openStart <= at ? (lo = mid + 1) : (hi = mid);
    }
    return (lo > 0 && at < index.tags[lo - 1].openEnd) || index.styles.some((s) => at >= s.start && at < s.end);
  };
  const body = index.tags[0]?.openStart ?? 0;
  const vm = scanVm(src);
  vm.blocks.forEach((b) => {
    if (b.close === null) return;
    const all = [b.open, ...b.mids, b.close].map((i) => vm.directives[i]);
    if (all[0].start < body || all.some((d) => inTag(d.start))) return;
    all.slice(0, -1).forEach((d, i) => parts.push({ start: d.start, end: all[i + 1].start, holds: true, node: node('code', `v${b.open}.${i}`, blockLabel(d.code, 80), { start: d.start, end: all[i + 1].start }) }));
  });
  let nth = 0;
  for (const m of src.matchAll(/<!--\[if([^\]]*)\]>(<!-->|-->)?/gi)) {
    if (m.index < body) continue;
    const close = src.slice(m.index + m[0].length).search(/<!\[endif\]\s*-->/i);
    if (close < 0) continue;
    const end = m.index + m[0].length + close;
    parts.push({ start: m.index, end, holds: true, node: node('code', `m${nth++}`, `[if${m[1]}]`, { start: m.index, end }) });
  }
  parts.sort((a, b) => a.start - b.start || b.end - a.end);

  const roots: INode[] = [];
  const nodes: INode[] = [];
  const stack: Part[] = [];
  parts.forEach((p) => {
    while (stack.length && stack[stack.length - 1].end <= p.start) stack.pop();
    // One left open ends where a browser closes it.
    const ends = p.node.kind === 'element' ? ENDS.filter(([, by]) => by.test(p.node.tag)) : [];
    for (let i = stack.length - 1; ends.length && i >= 0; i--) {
      const { node: at, open } = stack[i];
      // What only Outlook reads closes nothing around it.
      if (at.kind === 'code' && /^\[if (?!!)/.test(at.tag)) break;
      if (open && ends.some(([tag]) => tag.test(at.tag))) stack.length = i;
      else if (at.kind === 'element' && !open && !INLINE.test(at.tag)) break;
    }
    const top = stack[stack.length - 1];
    // One that begins in a branch and ends after it (`#if … <td> #else <td> #end`) holds nothing here.
    const crosses = !!top && p.end > top.end;
    p.node.parent = top?.node ?? null;
    (top ? top.node.children : roots).push(p.node);
    nodes.push(p.node);
    if (p.holds && !crosses) stack.push(p);
    else if (LEFT_OPEN.test(p.node.tag) && p.node.kind === 'element' && refOf(p.node).rec?.closeEnd === undefined) stack.push({ ...p, end: top?.end ?? src.length, open: true });
  });
  nodes.forEach((n) => {
    const { rec } = refOf(n);
    if (!rec || rec.closeStart === undefined || !n.children.every((c) => c.kind === 'code' || INLINE.test(c.tag))) return;
    const words = wordsIn(src.slice(rec.openEnd, Math.min(rec.closeStart, rec.openEnd + 600)));
    n.text = words.length > TEXT_MAX ? `${words.slice(0, TEXT_MAX)}…` : words;
  });
  return { roots, nodes };
}

const elementParent = (n: INode) => {
  let p = n.parent;
  while (p && p.kind === 'code') p = p.parent;
  return n.tag === 'tr' && p?.tag === 'table' ? bodyOf(p) : p;
};
/** `<tr>`s straight in a `<table>`: browsers put a `<tbody>` around them. */
const bodies = new WeakMap<INode, INode>();
function bodyOf(table: INode): INode {
  let made = bodies.get(table);
  if (!made) bodies.set(table, (made = { key: `${table.key}|tbody`, kind: 'element', tag: 'tbody', attrs: [], text: '', parent: table, children: [], ref: null }));
  return made;
}
const elementChildren = (list: INode[]): INode[] => list.flatMap((n) => (n.kind === 'element' ? [n] : /^\[if (?!!)/.test(n.tag) ? [] : elementChildren(n.children)));

/** Selectors for the tree. `asTag`: what a node is called in them. */
export function treeTest(roots: INode[]): (selector: string) => (n: INode) => boolean {
  const kids = new Map<INode | null, INode[]>();
  const childrenOf = (n: INode | null) => {
    let out = kids.get(n);
    if (!out) {
      out = elementChildren(n ? n.children : roots);
      if (n?.tag === 'table' && out.some((x) => x.tag === 'tr')) {
        const made = bodyOf(n);
        kids.set(made, out.filter((x) => x.tag === 'tr'));
        out = [...out.filter((x) => x.tag !== 'tr'), made];
      }
      kids.set(n, out);
    }
    return out;
  };
  const find = (test: (n: INode) => boolean, list: INode[]): INode[] => list.flatMap((n) => [...(test(n) ? [n] : []), ...find(test, childrenOf(n))]);
  const attr = (n: INode, name: string) => {
    const a = n.attrs.find((x) => x.name.toLowerCase() === name.toLowerCase());
    return a ? (a.value ?? '') : undefined;
  };
  const adapter: any = {
    isTag: (n: INode) => n.kind === 'element',
    existsOne: (test: (n: INode) => boolean, list: INode[]) => find(test, list).length > 0,
    getAttributeValue: attr,
    getChildren: childrenOf,
    getName: (n: INode) => n.tag,
    getParent: elementParent,
    getSiblings: (n: INode) => childrenOf(elementParent(n)),
    getText: (n: INode) => n.text,
    hasAttrib: (n: INode, name: string) => attr(n, name) !== undefined,
    removeSubsets: (list: INode[]) => list,
    findAll: find,
    findOne: (test: (n: INode) => boolean, list: INode[]) => find(test, list)[0] || null,
  };
  const never = () => false;
  return (selector) => {
    try {
      return compile<INode, INode>(selector, { adapter, xmlMode: false } as any) as (n: INode) => boolean;
    } catch {
      return never;
    }
  };
}
