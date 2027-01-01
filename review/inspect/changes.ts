/** How an email tried out in the Inspector differs from the one it began as, said element by element. */
import { readDecls } from '../../src/inspect/sheets';
import { refOf } from '../../src/inspect/sourceTree';
import { attrOf, labelOf } from '../../src/inspect/tree';
import type { IDecl, INode, InspectDoc } from '../../src/inspect/types';
import type { Edit } from '../types';

/** `td.cta "Review plan"` */
const nameOf = (n: INode) => {
  const said = n.text || attrOf(n, 'alt') || attrOf(n, 'src') || '';
  return `${labelOf(n)}${said ? ` "${said.slice(0, 60)}"` : ''}`;
};

/** The elements of both, by their place in the first: those taken out are `gone`. */
export function pairs(base: InspectDoc, now: InspectDoc, gone: ReadonlySet<string>): [INode, INode][] | null {
  const kept = base.nodes.filter((n) => n.kind === 'element' && !gone.has(n.key));
  const all = now.nodes.filter((n) => n.kind === 'element');
  return kept.length === all.length ? kept.map((n, i) => [n, all[i]]) : null;
}

/** What is taken out with `n`, by its key in `base`. */
export function without(base: InspectDoc, now: InspectDoc, gone: ReadonlySet<string>, n: INode): ReadonlySet<string> {
  const first = new Map(pairs(base, now, gone)?.map(([a, b]) => [b.key, a.key]));
  const out = new Set(gone);
  const walk = (x: INode) => {
    const key = first.get(x.key);
    if (key) out.add(key);
    x.children.forEach(walk);
  };
  walk(n);
  return out;
}

const said = (list: IDecl[]) => {
  const out = new Map<string, string>();
  list.forEach((d) => !d.off && out.set(d.name, `${d.value}${d.important ? ' !important' : ''}`));
  return out;
};
function between(a: Map<string, string>, b: Map<string, string>, about: Omit<Edit, 'from' | 'to'>): Edit[] {
  return [...new Set([...a.keys(), ...b.keys()])].flatMap((property) => {
    const [from, to] = [a.get(property) ?? null, b.get(property) ?? null];
    return from === to ? [] : [{ ...about, property, from, to }];
  });
}
const wordsOf = (n: INode, code: string) => {
  const { rec } = refOf(n);
  if (rec?.closeStart === undefined || n.children.length) return null;
  const words = code.slice(rec.openEnd, rec.closeStart).trim();
  // Tags that the tree doesn't have as its children (Outlook's own, in comments): no text.
  return /<[a-z!/]/i.test(words) ? null : words;
};
/** The lines that are different, when no element can be named. */
function lines(was: string, is: string): Edit[] {
  if (was === is) return [];
  const [a, b] = [was.split('\n'), is.split('\n')];
  let top = 0;
  while (top < Math.min(a.length, b.length) && a[top] === b[top]) top++;
  let end = 0;
  while (end < Math.min(a.length, b.length) - top && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const part = (list: string[]) => list.slice(top, list.length - end).join('\n').trim().slice(0, 2000) || null;
  return [{ what: 'code', element: 'the email', line: top + 1, from: part(a), to: part(b) }];
}

export function diff(base: InspectDoc, now: InspectDoc, gone: ReadonlySet<string>): Edit[] {
  const [was, is] = [base.file(''), now.file('')];
  const out: Edit[] = [];
  base.nodes.forEach((n) => {
    if (gone.has(n.key) && !(n.parent && inside(n.parent, gone))) out.push({ what: 'removed', element: nameOf(n), line: n.line, from: null, to: null });
  });
  const same = pairs(base, now, gone);
  // Tags typed into a text: then only the code says what is different.
  if (!same) return [...out, ...lines(was, is)];
  for (const [a, b] of same) {
    const about = { element: nameOf(a), line: a.line };
    const [x, y] = [attrOf(a, 'style') ?? '', attrOf(b, 'style') ?? ''];
    if (x !== y) out.push(...between(said(readDecls(x)), said(readDecls(y)), { what: 'style', ...about }));
    const attrs = (n: INode) => new Map(n.attrs.filter((q) => q.name.toLowerCase() !== 'style').map((q) => [q.name, q.value ?? '']));
    out.push(...between(attrs(a), attrs(b), { what: 'attribute', ...about }));
    const [s, t] = [wordsOf(a, was), wordsOf(b, is)];
    if (s !== null && t !== null && s !== t) out.push({ what: 'text', ...about, from: s, to: t });
  }
  base.rules.forEach((r, i) => {
    const q = now.rules[i];
    if (q?.selector === r.selector) out.push(...between(said(r.decls), said(q.decls), { what: 'class', element: r.selector, ...(r.media.length ? { media: r.media.join(' ') } : {}), line: r.place?.line }));
  });
  return out.length ? out : lines(was, is);
}
const inside = (n: INode, gone: ReadonlySet<string>): boolean => gone.has(n.key) || (!!n.parent && inside(n.parent, gone));
