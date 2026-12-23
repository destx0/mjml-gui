/**
 * The .mah syntax tree, shared by the parser, formatter, include expander,
 * compiler and output printer. Attribute values are kept exactly as written
 * (entities undecoded), so source round-trips byte for byte.
 */

export interface MahAttr {
  name: string;
  /** Raw value as written, without quotes; `null` for a bare attribute (`no-stack`). */
  value: string | null;
}

export interface MahElement {
  type: 'element';
  name: string;
  attrs: MahAttr[];
  children: MahNode[];
  /** Written as `<tag />`. */
  selfClosing?: boolean;
  /** Source offset of `<`, for diagnostics. */
  start?: number;
  /** From a component file: `start` is an offset there, not in the document. */
  foreign?: boolean;
  origin?: MahOrigin;
}

/**
 * On the canvas: where a component's part comes from. `node` is it as written
 * in the component's file `path`, before the props were filled in.
 */
export interface MahOrigin {
  path: string;
  node: MahNode;
  /** Drawn from `node` as a whole (an `<each>`): not edited piece by piece. `rest`: all but its first piece. */
  whole?: 'first' | 'rest';
}

export interface MahText {
  type: 'text';
  value: string;
  origin?: MahOrigin;
}

/** `<!-- … -->`, including Outlook conditional comments; kept verbatim. */
export interface MahComment {
  type: 'comment';
  value: string;
  origin?: MahOrigin;
}

/**
 * A Velocity directive that starts a line: `#if(…)`, `#elseif(…)`, `#else`,
 * `#end`, `#foreach(…)`, `#set(…)`, `## comment`, `#* block *#`.
 */
export interface MahDirective {
  type: 'directive';
  value: string;
  origin?: MahOrigin;
}

/** `<!doctype …>` or other `<!…>` declarations; kept verbatim. */
export interface MahDeclaration {
  type: 'declaration';
  value: string;
  origin?: MahOrigin;
}

export type MahNode = MahElement | MahText | MahComment | MahDirective | MahDeclaration;

export interface MahDocument {
  type: 'document';
  children: MahNode[];
}

export type DiagnosticLevel = 'error' | 'warning';

export interface MahDiagnostic {
  level: DiagnosticLevel;
  code: string;
  message: string;
  file?: string;
  line?: number;
  column?: number;
}

/** HTML void elements (never have children or a closing tag). `col` is not one in .mah. */
export const VOID_TAGS = new Set(['area', 'base', 'br', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

/** Elements whose content is text, never parsed as markup. */
export const RAW_TEXT_TAGS = new Set(['style', 'script', 'raw', 'title', 'textarea', 'xmp']);

/** Inline (phrasing) elements: a parent holding one keeps its content as written. */
export const INLINE_TAGS = new Set([
  'a', 'abbr', 'b', 'bdi', 'bdo', 'br', 'cite', 'code', 'dfn', 'em', 'font', 'i', 'img', 'kbd', 'label', 'mark', 'q', 's',
  'samp', 'small', 'span', 'strike', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr', 'del', 'ins',
]);

/** The .mah layout and composition tags. */
export const MAH_TAGS = new Set(['box', 'row', 'col', 'btn', 'include', 'content', 'each', 'item', 'grid', 'menu', 'social']);

/**
 * Built-in blocks the compiler draws from their attributes and children
 * (`<grid>`, `<menu>`, `<social>`, `<video>`): the canvas shows what they
 * compile to.
 */
export const PRIMITIVE_TAGS = new Set(['grid', 'menu', 'social', 'video']);

/**
 * A component tag: a proper name (`<IconCard>`, `<IconStat>`), PascalCase
 * with at least one lower-case letter (so legacy upper-case HTML like `<TD>`
 * stays HTML). It names `components/<Name>.mah`.
 */
export const COMPONENT_TAG_RE = /^[A-Z](?=[A-Za-z0-9]*[a-z])[A-Za-z0-9]*$/;
export const isComponentTag = (name: string): boolean => COMPONENT_TAG_RE.test(name);
/** `<Name …>` or the older `<include src="…">`. */
export const isComponentUse = (n: MahElement): boolean => n.name === 'include' || isComponentTag(n.name);
/** The tag that uses component file `Name.mah`, or null when the name can't be a tag. */
export function componentTagFor(file: string): string | null {
  const name = file.replace(/^.*\//, '').replace(/\.mah$/i, '');
  return isComponentTag(name) ? name : null;
}

export const el = (name: string, attrs: MahAttr[] = [], children: MahNode[] = []): MahElement => ({ type: 'element', name, attrs, children });
export const text = (value: string): MahText => ({ type: 'text', value });

export function getAttr(node: MahElement, name: string): string | null | undefined {
  const a = node.attrs.find((x) => x.name === name);
  return a ? a.value : undefined;
}

export function hasAttr(node: MahElement, name: string): boolean {
  return node.attrs.some((x) => x.name === name);
}

export function setAttr(node: MahElement, name: string, value: string | null): void {
  const a = node.attrs.find((x) => x.name === name);
  if (a) a.value = value;
  else node.attrs.push({ name, value });
}

export function removeAttr(node: MahElement, name: string): void {
  node.attrs = node.attrs.filter((x) => x.name !== name);
}

export const isElement = (n: MahNode | undefined): n is MahElement => !!n && n.type === 'element';
export const isBlankText = (n: MahNode): boolean => n.type === 'text' && !n.value.trim();

/** Deep copy (includes expand a component's tree once per use). */
export function cloneNode<T extends MahNode>(node: T): T {
  if (node.type === 'element') {
    return { ...node, attrs: node.attrs.map((a) => ({ ...a })), children: node.children.map(cloneNode) } as T;
  }
  return { ...node };
}

/** Line and column (1-based) of a source offset. */
export function lineCol(src: string, offset: number): { line: number; column: number } {
  let line = 1;
  let last = -1;
  for (let i = 0; i < offset && i < src.length; i++) {
    if (src.charCodeAt(i) === 10) {
      line++;
      last = i;
    }
  }
  return { line, column: offset - last };
}
