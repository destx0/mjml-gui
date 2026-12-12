/**
 * Components: `<include src="…" prop="…">children</include>`.
 *
 * - The component file is parsed and its `{{name}}` / `{{name | default}}`
 *   placeholders take the include's attribute values (in text, attributes
 *   and Velocity directives). A missing prop with no default is empty and
 *   reported.
 * - Children with `into="x"` fill `<content name="x" />`; the others fill
 *   the default `<content />`. A `<content>` with nothing provided keeps its
 *   own children as the fallback.
 * - Includes nest (a component may include others), up to a depth limit.
 */
import { MahDiagnostic, MahElement, MahNode, cloneNode, getAttr, isBlankText, lineCol } from './ast';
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
const PROP_RE = /\{\{\s*([A-Za-z_][\w-]*)\s*(?:\|([^}]*))?\}\}/g;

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

/** Replace `{{prop}}` placeholders in a string. */
export function substituteProps(value: string, props: Record<string, string>, missing: (name: string) => void): string {
  return value.replace(PROP_RE, (_m, name: string, def: string | undefined) => {
    if (Object.prototype.hasOwnProperty.call(props, name)) return props[name];
    if (def !== undefined) return def.trim();
    missing(name);
    return '';
  });
}

/** Every prop a component reads, with its default (the inspector will build fields from these). */
export function componentProps(src: string): { name: string; default?: string }[] {
  const seen = new Map<string, string | undefined>();
  src.replace(PROP_RE, (_m, name: string, def: string | undefined) => {
    if (!seen.has(name) || (seen.get(name) === undefined && def !== undefined)) seen.set(name, def?.trim());
    return '';
  });
  return Array.from(seen).map(([name, d]) => (d === undefined ? { name } : { name, default: d }));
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

/** Expand every `<include>` in `nodes` (in place); returns the new list. */
export function expandIncludes(nodes: MahNode[], ctx: IncludeContext, src?: string): MahNode[] {
  const out: MahNode[] = [];
  for (const n of nodes) {
    if (n.type !== 'element') {
      out.push(n);
      continue;
    }
    if (n.name !== 'include') {
      n.children = expandIncludes(n.children, ctx, src);
      out.push(n);
      continue;
    }
    out.push(...expandOne(n, ctx, src));
  }
  return out;
}

function expandOne(node: MahElement, ctx: IncludeContext, src?: string): MahNode[] {
  const chain = ctx.chain || [ctx.file];
  const ref = getAttr(node, 'src');
  if (!ref) {
    report(ctx, 'error', 'mah/include-src', '<include> needs a src attribute.', src, node.start);
    return [];
  }
  const path = resolvePath(ctx.file, ref);
  if (chain.includes(path) || chain.length > MAX_DEPTH) {
    report(ctx, 'error', 'mah/include-cycle', `Including ${ref} would loop (${[...chain, path].join(' → ')}).`, src, node.start);
    return [];
  }
  const text = ctx.host.readFile(path);
  if (text === undefined) {
    report(ctx, 'error', 'mah/include-missing', `Component not found: ${ref} (${path}).`, src, node.start);
    return [];
  }

  const props: Record<string, string> = {};
  node.attrs.forEach((a) => a.name !== 'src' && (props[a.name] = a.value ?? ''));

  // Areas from the include's children: into="x" goes to <content name="x">.
  const areas = new Map<string, MahNode[]>();
  const area = (name: string) => areas.get(name) || (areas.set(name, []), areas.get(name)!);
  for (const c of node.children) {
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
  const tree = parsed.doc.children.map(cloneNode);
  const missing = new Set<string>();
  applyProps(tree, props, (name) => missing.add(name));
  missing.forEach((name) =>
    report(ctx, 'warning', 'mah/missing-prop', `${ref} uses {{${name}}} but the include doesn't set ${name} and it has no default.`, src, node.start),
  );

  const used = new Set<string>();
  const filled = fillContent(tree, areas, used);
  areas.forEach((list, name) => {
    if (!used.has(name) && list.some((c) => !isBlankText(c)))
      report(ctx, 'warning', 'mah/unused-content', `${ref} has no <content${name ? ` name="${name}"` : ''} />; that content is dropped.`, src, node.start);
  });

  // The component's own includes resolve relative to the component file.
  const inner: IncludeContext = { ...ctx, file: path, chain: [...chain, path] };
  return trimEdges(expandIncludes(filled, inner, text));
}

/** Drop leading/trailing whitespace-only text of an expanded component. */
function trimEdges(nodes: MahNode[]): MahNode[] {
  let a = 0;
  let b = nodes.length;
  while (a < b && isBlankText(nodes[a])) a++;
  while (b > a && isBlankText(nodes[b - 1])) b--;
  return nodes.slice(a, b);
}
