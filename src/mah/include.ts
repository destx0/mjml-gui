/**
 * Components: `<IconCard prop="…">children</IconCard>`, a proper-name tag that
 * resolves to `IconCard.mah` in the nearest `components/` folder (walking up
 * from the file, so emails and components both find it). The older
 * `<include src="…" prop="…">` form still works.
 *
 * - The component file is parsed and its `{{name}}` / `{{name | default}}`
 *   placeholders take the include's attribute values (in text, attributes
 *   and Velocity directives). A missing prop with no default is empty and
 *   reported.
 * - Children with `into="x"` fill `<content name="x" />`; the others fill
 *   the default `<content />`. A `<content>` with nothing provided keeps its
 *   own children as the fallback.
 * - `<each>…</each>` in the component repeats once per `<item …>` child of the
 *   use; inside it `{{name}}` takes the item's attributes first, and
 *   `<content />` the item's own children. Several lists: `<each name="x">`
 *   takes `<item into="x">`.
 * - Includes nest (a component may include others), up to a depth limit.
 */
import { MahDiagnostic, MahElement, MahNode, MahOrigin, cloneNode, getAttr, isBlankText, isComponentTag, isComponentUse, lineCol } from './ast';
import { parseMah } from './parse';

export interface MahHost {
  /** File contents, or undefined when missing. Paths are POSIX, as resolved by `resolvePath`. */
  readFile(path: string): string | undefined;
}

export interface IncludeContext {
  host: MahHost;
  /** The file the nodes come from (relative includes resolve from it). */
  file: string;
  diagnostics: MahDiagnostic[];
  /** Files being expanded (cycle detection). */
  chain?: string[];
}

const MAX_DEPTH = 12;
/**
 * `{{name}}`, `{{name|default}}`, and with a type for the Design panel:
 * `{{name:boolean|true}}`, `{{size:select(small,large)|small}}`,
 * `{{count:number}}`, `{{note:textarea}}` (also color, image, url, text).
 */
export const PROP_RE = /\{\{\s*([A-Za-z_][\w-]*)\s*(?::\s*([a-z]+(?:\([^)}]*\))?)\s*)?(?:\|([^}]*))?\}\}/g;

/** POSIX dirname + join with `.`/`..` handling. */
export function resolvePath(from: string, rel: string): string {
  if (rel.startsWith('/')) return normalize(rel);
  const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/')) : '';
  return normalize(dir ? `${dir}/${rel}` : rel);
}

function normalize(p: string): string {
  const abs = p.startsWith('/');
  const out: string[] = [];
  for (const seg of p.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg !== '..') out.push(seg);
    else if (out.length && out[out.length - 1] !== '..') out.pop();
    else if (!abs) out.push('..');
  }
  return (abs ? '/' : '') + out.join('/');
}

/** Where `<Name>` may live, nearest first: `<dir>/components/Name.mah` up to the root. */
export function componentCandidates(from: string, name: string): string[] {
  const out: string[] = [];
  let dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/')) : '';
  for (;;) {
    out.push(normalize(dir ? `${dir}/components/${name}.mah` : `components/${name}.mah`));
    if (!dir || dir === '/') break;
    dir = dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) || (dir.startsWith('/') ? '/' : '') : '';
  }
  return Array.from(new Set(out));
}

export interface ComponentTarget {
  /** How the use names it, for messages: `<IconCard>` or the include's src. */
  label: string;
  /** Resolved file, or undefined when not found (or an include has no src). */
  path?: string;
  /** Paths looked at (for "not found" messages). */
  tried: string[];
}

/** The file a component use (`<Name>` or `<include src>`) refers to, from `file`. */
export function componentTarget(node: MahElement, file: string, host: MahHost): ComponentTarget {
  if (isComponentTag(node.name)) {
    const tried = componentCandidates(file, node.name);
    return { label: `<${node.name}>`, path: tried.find((p) => host.readFile(p) !== undefined), tried };
  }
  const ref = getAttr(node, 'src');
  if (!ref) return { label: '<include>', tried: [] };
  const path = resolvePath(file, ref);
  return { label: ref, path: host.readFile(path) !== undefined ? path : undefined, tried: [path] };
}

/** A component use's props: every attribute (but an include's `src`). */
export function propsOf(node: MahElement): Record<string, string> {
  const props: Record<string, string> = {};
  const skipSrc = node.name === 'include';
  node.attrs.forEach((a) => !(skipSrc && a.name === 'src') && (props[a.name] = a.value ?? ''));
  return props;
}

/** Replace `{{prop}}` placeholders in a string. */
export function substituteProps(value: string, props: Record<string, string>, missing: (name: string) => void): string {
  return value.replace(PROP_RE, (_m, name: string, _type: string | undefined, def: string | undefined) => {
    if (Object.prototype.hasOwnProperty.call(props, name)) return props[name];
    if (def !== undefined) return def.trim();
    missing(name);
    return '';
  });
}

export type PropKind = 'color' | 'image' | 'url' | 'text' | 'boolean' | 'number' | 'textarea' | 'select';
const PROP_KINDS = new Set<PropKind>(['color', 'image', 'url', 'text', 'boolean', 'number', 'textarea', 'select']);

export interface ComponentPropSpec {
  name: string;
  default?: string;
  kind: PropKind;
  /** A `select(a,b,c)` prop's choices. */
  options?: string[];
}

export interface ContentAreaSpec {
  /** Empty string for the default `<content />`, or the `name` attribute. */
  name: string;
  hasFallback: boolean;
}

const EACH_RE = /<each\b([^>]*)>([\s\S]*?)<\/each\s*>/g;

export interface ComponentListSpec {
  /** Empty for the plain `<each>`, or its `name`. */
  name: string;
  /** What each `<item>` sets. */
  props: ComponentPropSpec[];
}

/** The lists a component repeats (`<each>`), with the props of their items (a prop also used outside `<each>` is the component's). */
export function componentLists(src: string): ComponentListSpec[] {
  const own = new Set(componentProps(src).map((p) => p.name));
  const lists = new Map<string, string>();
  src.replace(EACH_RE, (_m, attrs: string, body: string) => {
    const name = /\bname\s*=\s*["']([^"']*)["']/.exec(attrs)?.[1] || '';
    lists.set(name, (lists.get(name) || '') + body);
    return '';
  });
  return Array.from(lists).map(([name, body]) => ({ name, props: propSpecs(body).filter((p) => !own.has(p.name)) }));
}

/** Every prop a component reads, with its default (the inspector builds fields from these). What only its `<each>` lists read is the items'. */
export function componentProps(src: string): { name: string; default?: string; type?: string }[] {
  return propsIn(src.replace(EACH_RE, ''));
}

function propsIn(src: string): { name: string; default?: string; type?: string }[] {
  const seen = new Map<string, string | undefined>();
  const types = new Map<string, string>();
  src.replace(PROP_RE, (_m, name: string, type: string | undefined, def: string | undefined) => {
    if (!seen.has(name) || (seen.get(name) === undefined && def !== undefined)) seen.set(name, def?.trim());
    if (type && !types.has(name)) types.set(name, type);
    return '';
  });
  return Array.from(seen).map(([name, d]) => ({ name, ...(d === undefined ? {} : { default: d }), ...(types.has(name) ? { type: types.get(name) } : {}) }));
}

/** Infer the kind of each prop from how `{{name}}` is used in the component source. */
export function componentPropSpecs(src: string): ComponentPropSpec[] {
  return propSpecs(src.replace(EACH_RE, ''));
}

function propSpecs(src: string): ComponentPropSpec[] {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return propsIn(src).map(({ type, ...p }) => {
    const declared = /^([a-z]+)(?:\(([^)]*)\))?$/.exec(type || '');
    if (declared && PROP_KINDS.has(declared[1] as PropKind)) {
      const kind = declared[1] as PropKind;
      const options = kind === 'select' ? (declared[2] || '').split(',').map((o) => o.trim()).filter(Boolean) : undefined;
      return { ...p, kind, ...(options ? { options } : {}) };
    }
    const n = esc(p.name);
    const placeholder = `\\{\\{\\s*${n}\\s*(?::[^|}]*)?(?:\\|[^}]*)?\\}\\}`;
    let kind: PropKind = 'text';
    if (
      new RegExp(`<img\\b[^>]*\\bsrc\\s*=\\s*["']?${placeholder}`, 'i').test(src) ||
      /^(icon|img|image|photo|logo|avatar|banner|src)$/i.test(p.name)
    ) {
      kind = 'image';
    } else if (
      new RegExp(`(?:background-color|border-color|color)\\s*:\\s*${placeholder}`, 'i').test(src) ||
      /(?:^|[-_])(color|bg|background|fill|tint)$/i.test(p.name)
    ) {
      kind = 'color';
    } else if (
      new RegExp(`\\bhref\\s*=\\s*["']?${placeholder}`, 'i').test(src) ||
      /^(href|url|link)$/i.test(p.name)
    ) {
      kind = 'url';
    }
    return { ...p, kind };
  });
}

/** Every `<content>` area a component declares, in document order. */
export function componentContentAreas(src: string): ContentAreaSpec[] {
  const parsed = parseMah(src);
  const seen = new Map<string, ContentAreaSpec>();
  const walk = (nodes: MahNode[]) => {
    for (const n of nodes) {
      // What's inside an <each> is filled by its items.
      if (n.type !== 'element' || n.name === 'each') continue;
      if (n.name === 'content') {
        const name = String(getAttr(n, 'name') || '');
        const hasFallback = n.children.some((c) => !isBlankText(c));
        if (!seen.has(name)) seen.set(name, { name, hasFallback });
      } else {
        walk(n.children);
      }
    }
  };
  walk(parsed.doc.children);
  return Array.from(seen.values());
}

/** Sentinel element marking a live `<content>` slot in canvas expansion. */
export const SLOT_SENTINEL = 'mah-canvas-slot';

/**
 * Expand one `<include>` for the canvas, keeping its `<content>` boundaries
 * as `<mah-canvas-slot name="…">` elements so the editor can mount live,
 * droppable children inside frozen component chrome.
 */
export function expandIncludeForCanvas(
  node: MahElement,
  ctx: IncludeContext,
): { nodes: MahNode[]; unused: MahNode[]; hasSlots: boolean } {
  const chain = ctx.chain || [ctx.file];
  const { path } = componentTarget(node, ctx.file, ctx.host);
  if (!path || chain.includes(path) || chain.length > MAX_DEPTH) {
    return { nodes: [], unused: node.children.map(cloneNode), hasSlots: false };
  }
  const text = ctx.host.readFile(path)!;
  const props = propsOf(node);

  const areas = new Map<string, MahNode[]>();
  const area = (name: string) => areas.get(name) || (areas.set(name, []), areas.get(name)!);
  const { items, rest } = splitItems(node.children.map(cloneNode));
  for (const c of rest) {
    const into = c.type === 'element' ? getAttr(c, 'into') : undefined;
    if (c.type === 'element' && into) {
      c.attrs = c.attrs.filter((a) => a.name !== 'into');
      area(into).push(c);
    } else {
      area('').push(c);
    }
  }

  const tree = eachForCanvas(fileNodes(path, text).map((n) => withOrigin(n, path)), items, props);
  applyProps(tree, props, () => {});

  const used = new Set<string>();
  let hasSlots = false;
  const wrapSlots = (nodes: MahNode[]): MahNode[] => {
    const out: MahNode[] = [];
    for (const n of nodes) {
      if (n.type === 'element' && n.name === 'content') {
        hasSlots = true;
        const name = String(getAttr(n, 'name') || '');
        const given = areas.get(name);
        const hasGiven = !!(given && given.some((c) => !isBlankText(c)));
        if (hasGiven) used.add(name);
        const slotEl: MahElement = {
          type: 'element',
          name: SLOT_SENTINEL,
          attrs: [
            { name: 'name', value: name },
            ...(hasGiven ? [] : [{ name: 'data-fallback', value: '1' }]),
          ],
          children: hasGiven ? given! : wrapSlots(n.children),
          origin: n.origin,
        };
        out.push(slotEl);
        continue;
      }
      if (n.type === 'element' && isComponentUse(n)) {
        // A component in it: one part, with parts of its own.
        if (isComponentTag(n.name) && !holdsContent(n.children)) {
          out.push(n);
          continue;
        }
        const inner: IncludeContext = { ...ctx, file: path, chain: [...chain, path] };
        const own = n.origin!;
        out.push(...asWhole(expandOne(n, inner, text), own));
        continue;
      }
      if (n.type === 'element') n.children = wrapSlots(n.children);
      out.push(n);
    }
    return out;
  };

  const nodes = trimEdges(wrapSlots(tree));
  const unused: MahNode[] = [];
  areas.forEach((list, name) => {
    if (!used.has(name) && list.some((c) => !isBlankText(c))) {
      list.forEach((c) => {
        if (c.type === 'element' && name) c.attrs.push({ name: 'into', value: name });
        unused.push(c);
      });
    }
  });
  return { nodes, unused, hasSlots };
}

const parsed = new Map<string, { text: string; nodes: MahNode[] }>();

/** A component's file as nodes: the same ones until it changes. */
function fileNodes(path: string, text: string): MahNode[] {
  const had = parsed.get(path);
  if (had?.text === text) return had.nodes;
  const nodes = parseMah(text, { file: path }).doc.children;
  parsed.set(path, { text, nodes });
  return nodes;
}

/** A copy that knows what each node was in the component's file. */
function withOrigin<N extends MahNode>(node: N, path: string): N {
  const copy = { ...node, origin: { path, node } } as N;
  if (copy.type === 'element') {
    copy.attrs = copy.attrs.map((a) => ({ ...a }));
    copy.children = copy.children.map((c) => withOrigin(c, path));
  }
  return copy;
}

const holdsContent = (nodes: MahNode[]): boolean => nodes.some((n) => n.type === 'element' && (n.name === 'content' || holdsContent(n.children)));

/** What one node of the file is drawn as, for saving it back as that node. */
function asWhole(nodes: MahNode[], origin: MahOrigin): MahNode[] {
  const list: MahNode[] = nodes.some((n) => !isBlankText(n)) ? nodes.filter((n) => !isBlankText(n)) : [{ type: 'comment', value: '<!-- -->' }];
  return list.map((n, i) => ({ ...cloneNode(n), origin: { ...origin, whole: i ? 'rest' : 'first' } }));
}

/** The component's lists drawn, each as a whole (its items are edited in the Design panel). */
function eachForCanvas(nodes: MahNode[], items: Map<string, MahElement[]>, props: Record<string, string>): MahNode[] {
  return nodes.flatMap((n): MahNode[] => {
    if (n.type !== 'element') return [n];
    if (n.name === 'each') return asWhole(expandEach([n], items, props, () => {}, new Set()), n.origin!);
    n.children = eachForCanvas(n.children, items, props);
    return [n];
  });
}

/** A use's `<item>` children by list, and its other children. */
function splitItems(children: MahNode[]): { items: Map<string, MahElement[]>; rest: MahNode[] } {
  const items = new Map<string, MahElement[]>();
  const rest: MahNode[] = [];
  for (const c of children) {
    if (c.type === 'element' && c.name === 'item') {
      const list = getAttr(c, 'into') || '';
      items.has(list) || items.set(list, []);
      items.get(list)!.push(c);
    } else rest.push(c);
  }
  return { items, rest };
}

/**
 * Each `<each>` of a component tree, once per item: the item's attributes
 * fill the props (the component's own where it sets none), its children the
 * `<content />` inside. `used` collects the lists that were drawn.
 */
function expandEach(nodes: MahNode[], items: Map<string, MahElement[]>, props: Record<string, string>, missing: (name: string, item: MahElement) => void, used: Set<string>): MahNode[] {
  return nodes.flatMap((n): MahNode[] => {
    if (n.type !== 'element') return [n];
    if (n.name !== 'each') {
      n.children = expandEach(n.children, items, props, missing, used);
      return [n];
    }
    const list = getAttr(n, 'name') || '';
    used.add(list);
    return (items.get(list) || []).flatMap((item) => {
      const body = n.children.map(cloneNode);
      const own = propsOf(item);
      delete own.into;
      // Props first: the item's own children are the author's text, not placeholders.
      applyProps(body, { ...props, ...own }, (name) => missing(name, item));
      return fillContent(body, new Map([['', item.children.map(cloneNode)]]), new Set());
    });
  });
}

/** Nodes of a component file report problems where the document uses it. */
function rebase(nodes: MahNode[], at: number | undefined): void {
  for (const n of nodes) {
    if (n.type !== 'element') continue;
    if (n.foreign) {
      n.start = at;
      delete n.foreign;
    }
    rebase(n.children, n.start ?? at);
  }
}

function markForeign(nodes: MahNode[]): void {
  for (const n of nodes) {
    if (n.type !== 'element') continue;
    n.foreign = true;
    markForeign(n.children);
  }
}

function applyProps(nodes: MahNode[], props: Record<string, string>, missing: (name: string) => void): void {
  for (const n of nodes) {
    if (n.type === 'element') {
      n.attrs.forEach((a) => a.value !== null && (a.value = substituteProps(a.value, props, missing)));
      applyProps(n.children, props, missing);
    } else if (n.type === 'text' || n.type === 'directive') {
      n.value = substituteProps(n.value, props, missing);
    }
  }
}

/** Fill `<content>` elements of a component tree with the provided areas. */
function fillContent(nodes: MahNode[], areas: Map<string, MahNode[]>, used: Set<string>): MahNode[] {
  const out: MahNode[] = [];
  for (const n of nodes) {
    if (n.type === 'element' && n.name === 'content') {
      const name = getAttr(n, 'name') || '';
      const given = areas.get(name);
      if (given && given.some((c) => !isBlankText(c))) {
        used.add(name);
        out.push(...given);
      } else {
        out.push(...fillContent(n.children, areas, used));
      }
      continue;
    }
    if (n.type === 'element') n.children = fillContent(n.children, areas, used);
    out.push(n);
  }
  return out;
}

function report(ctx: IncludeContext, level: MahDiagnostic['level'], code: string, message: string, src?: string, offset?: number) {
  ctx.diagnostics.push({ level, code, message, file: ctx.file, ...(src !== undefined && offset !== undefined ? lineCol(src, offset) : {}) });
}

/** Expand every component use (`<Name>`, `<include>`) in `nodes` (in place); returns the new list. */
export function expandIncludes(nodes: MahNode[], ctx: IncludeContext, src?: string): MahNode[] {
  const out: MahNode[] = [];
  for (const n of nodes) {
    if (n.type !== 'element') {
      out.push(n);
      continue;
    }
    if (!isComponentUse(n)) {
      n.children = expandIncludes(n.children, ctx, src);
      out.push(n);
      continue;
    }
    out.push(...expandOne(n, ctx, src));
  }
  return out;
}

/**
 * One component use replaced by the component's own content (props filled
 * in, `<content>` areas filled from the use's children): what Detach puts
 * in the document. Components it uses stay component uses.
 */
export function expandComponentUse(node: MahElement, ctx: IncludeContext): MahNode[] {
  return expandOne(node, ctx, undefined, false);
}

function expandOne(node: MahElement, ctx: IncludeContext, src?: string, deep = true): MahNode[] {
  const chain = ctx.chain || [ctx.file];
  const target = componentTarget(node, ctx.file, ctx.host);
  const ref = target.label;
  if (node.name === 'include' && !getAttr(node, 'src')) {
    report(ctx, 'error', 'mah/include-src', '<include> needs a src attribute.', src, node.start);
    return [];
  }
  const path = target.path;
  if (!path) {
    report(ctx, 'error', 'mah/include-missing', `Component not found: ${ref} (looked for ${target.tried.join(', ')}).`, src, node.start);
    return [];
  }
  if (chain.includes(path) || chain.length > MAX_DEPTH) {
    report(ctx, 'error', 'mah/include-cycle', `Using ${ref} here would loop (${[...chain, path].join(' → ')}).`, src, node.start);
    return [];
  }
  const text = ctx.host.readFile(path)!;
  const props = propsOf(node);

  // Areas from the include's children: into="x" goes to <content name="x">.
  const areas = new Map<string, MahNode[]>();
  const area = (name: string) => areas.get(name) || (areas.set(name, []), areas.get(name)!);
  const { items, rest } = splitItems(node.children);
  for (const c of rest) {
    const into = c.type === 'element' ? getAttr(c, 'into') : undefined;
    if (c.type === 'element' && into) {
      c.attrs = c.attrs.filter((a) => a.name !== 'into');
      area(into).push(c);
    } else {
      area('').push(c);
    }
  }

  const parsed = parseMah(text, { file: path });
  parsed.diagnostics.forEach((d) => ctx.diagnostics.push(d));
  let tree = parsed.doc.children.map(cloneNode);
  markForeign(tree);
  const missing = new Set<string>();
  const lists = new Set<string>();
  const lacking = new Map<string, MahElement>();
  tree = expandEach(tree, items, props, (name, item) => lacking.has(name) || lacking.set(name, item), lists);
  lacking.forEach((item, name) =>
    report(ctx, 'warning', 'mah/missing-prop', `${ref} uses {{${name}}} for each item, but this <item> doesn't set ${name} and it has no default.`, src, item.start),
  );
  items.forEach((list, name) => {
    if (!lists.has(name)) report(ctx, 'warning', 'mah/unused-item', `${ref} has no <each${name ? ` name="${name}"` : ''}>; ${list.length === 1 ? 'this item is' : 'these items are'} dropped.`, src, list[0].start);
  });
  applyProps(tree, props, (name) => missing.add(name));
  missing.forEach((name) =>
    report(ctx, 'warning', 'mah/missing-prop', `${ref} uses {{${name}}} but this use doesn't set ${name} and it has no default.`, src, node.start),
  );

  const used = new Set<string>();
  const filled = fillContent(tree, areas, used);
  areas.forEach((list, name) => {
    if (!used.has(name) && list.some((c) => !isBlankText(c)))
      report(ctx, 'warning', 'mah/unused-content', `${ref} has no <content${name ? ` name="${name}"` : ''} />; that content is dropped.`, src, node.start);
  });

  // The component's own includes resolve relative to the component file.
  const inner: IncludeContext = { ...ctx, file: path, chain: [...chain, path] };
  const out = trimEdges(deep ? expandIncludes(filled, inner, text) : filled);
  if (!ctx.chain) rebase(out, node.start);
  return out;
}

/** Drop leading/trailing whitespace-only text of an expanded component. */
function trimEdges(nodes: MahNode[]): MahNode[] {
  let a = 0;
  let b = nodes.length;
  while (a < b && isBlankText(nodes[a])) a++;
  while (b > a && isBlankText(nodes[b - 1])) b--;
  return nodes.slice(a, b);
}
