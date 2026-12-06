/**
 * Project library context: what an email may reference besides itself.
 *
 * - Presets: `<mj-class>` definitions, injected into every compile's
 *   `<mj-attributes>` so `mj-class="…"` works on the canvas and in exports.
 * - Components: linked fragments, `<mj-component ref="name"/>` expands to the
 *   component's MJML at compile time (like Figma instances).
 * - Assets: project-relative image paths (`assets/logo.png`) resolve to
 *   browser URLs on the canvas.
 *
 * The workspace sets this when a project opens; the plugin works without it.
 */
import type { Editor } from 'grapesjs';
import { MjmlNode, scanMjml } from '../mjmlScan';

export const COMPONENT_TAG = 'mj-component';
/** Marks a component file whose content goes inside a column (not sections). */
export const CONTENT_MARKER = 'mjcmp-content';

export type ComponentLevel = 'section' | 'content';

export interface LibraryComponent {
  /** Display name (also the reference). */
  name: string;
  level: ComponentLevel;
  /** The MJML that replaces a reference. */
  body: string;
}

export interface LibraryContext {
  /** `<mj-class …/>` elements (inner of `<mj-attributes>`). */
  presets?: string;
  components?: Record<string, LibraryComponent>;
  /** Resolve a project-relative asset path to a URL the canvas can load. */
  assetUrl?: (path: string) => string | undefined;
}

interface EditorLibraryState {
  context?: LibraryContext;
  listeners: Set<(ctx: LibraryContext) => void>;
  documentAttributes: string;
  actions?: LibraryActions | null;
}

const defaultState: Required<EditorLibraryState> = {
  context: {},
  listeners: new Set(),
  documentAttributes: '',
  actions: null,
};

const editorStates = new WeakMap<Editor, EditorLibraryState>();
const stateOf = (editor: Editor): EditorLibraryState => {
  let st = editorStates.get(editor);
  if (!st) {
    st = { listeners: new Set(), documentAttributes: '' };
    editorStates.set(editor, st);
  }
  return st;
};

export const getLibraryContext = (editor?: Editor): LibraryContext => {
  if (editor) {
    const st = editorStates.get(editor);
    if (st?.context !== undefined) return st.context;
  }
  return defaultState.context;
};

export function setLibraryContext(next: LibraryContext, editor?: Editor) {
  const copy = { ...next };
  if (editor) {
    const st = stateOf(editor);
    st.context = copy;
    st.listeners.forEach((fn) => fn(copy));
    return;
  }
  defaultState.context = copy;
  defaultState.listeners.forEach((fn) => fn(copy));
}

export function onLibraryContext(fn: (ctx: LibraryContext) => void, editor?: Editor) {
  if (!editor) {
    defaultState.listeners.add(fn);
    return () => defaultState.listeners.delete(fn);
  }
  const st = stateOf(editor);
  st.listeners.add(fn);
  // If this editor hasn't set an isolated context yet, also follow default updates.
  const onDefault = (ctx: LibraryContext) => {
    if (st.context === undefined) fn(ctx);
  };
  defaultState.listeners.add(onDefault);
  const off = () => {
    st.listeners.delete(fn);
    defaultState.listeners.delete(onDefault);
  };
  editor.on?.('destroy', off);
  return off;
}

const innerOf = (src: string, node: MjmlNode) => (node.selfClosing || node.closeStart < 0 ? '' : src.slice(node.openEnd, node.closeStart));
const find = (nodes: MjmlNode[], tag: string): MjmlNode | undefined => {
  for (const node of nodes) {
    if (node.tag === tag) return node;
    const hit = find(node.children, tag);
    if (hit) return hit;
  }
  return undefined;
};

/** Read a component file (a full MJML document) into a library entry. */
export function parseComponentFile(name: string, src: string): LibraryComponent {
  const nodes = scanMjml(src);
  const body = find(nodes, 'mj-body');
  if (!body) return { name, level: 'content', body: '' };
  const first = body.children[0];
  if (first && body.children.length === 1 && first.tag === 'mj-section' && (first.attrs['css-class'] || '').split(/\s+/).includes(CONTENT_MARKER)) {
    const column = first.children.find((c) => c.tag === 'mj-column');
    return { name, level: 'content', body: column ? innerOf(src, column).trim() : '' };
  }
  return { name, level: 'section', body: innerOf(src, body).trim() };
}

/** Wrap a fragment as a component file. */
export function componentFile(name: string, level: ComponentLevel, fragment: string) {
  const content =
    level === 'content'
      ? `<mj-section css-class="${CONTENT_MARKER}" padding="0">\n      <mj-column>\n        ${fragment}\n      </mj-column>\n    </mj-section>`
      : fragment;
  return `<mjml>\n  <mj-head>\n    <mj-title>${name.replace(/[<>&]/g, '')}</mj-title>\n  </mj-head>\n  <mj-body>\n    ${content}\n  </mj-body>\n</mjml>\n`;
}

/** The `<mj-class>` elements of a presets file. */
export function parsePresetsFile(src: string): string {
  const nodes = scanMjml(src);
  const attrs = find(nodes, 'mj-attributes');
  return attrs ? innerOf(src, attrs).trim() : '';
}

/** A presets file from `<mj-class>` definitions. */
export function presetsFile(classes: string) {
  return `<mjml>\n  <mj-head>\n    <mj-attributes>\n${classes
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => `      ${l.trim()}`)
    .join('\n')}\n    </mj-attributes>\n  </mj-head>\n  <mj-body></mj-body>\n</mjml>\n`;
}

export interface Preset {
  name: string;
  attrs: Record<string, string>;
}

export function listPresets(classes?: string, editor?: Editor): Preset[] {
  const src = classes ?? getLibraryContext(editor).presets ?? '';
  return scanMjml(`<mj-attributes>${src}</mj-attributes>`)[0]
    .children.filter((n) => n.tag === 'mj-class' && n.attrs.name)
    .map((n) => {
      // Values come back as written (escaped): decode, or every save would
      // escape them again (`&quot;` → `&amp;quot;`).
      const decoded = Object.fromEntries(Object.entries(n.attrs).map(([k, v]) => [k, decodeAttrValue(String(v))]));
      const { name, ...attrs } = decoded;
      return { name, attrs };
    });
}

const decodeAttrValue = (v: string) =>
  v.replace(/&(quot|lt|gt|#39|apos|amp);/g, (_m, e: string) => ({ quot: '"', lt: '<', gt: '>', '#39': "'", apos: "'", amp: '&' })[e]!);
const escAttr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function presetsToClasses(presets: Preset[]) {
  return presets
    .map(({ name, attrs }) => `<mj-class name="${escAttr(name)}"${Object.keys(attrs).map((k) => ` ${k}="${escAttr(attrs[k])}"`).join('')} />`)
    .join('\n');
}

const REF_RE = new RegExp(`<${COMPONENT_TAG}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${COMPONENT_TAG}>)`, 'g');
const refOf = (attrs: string) => /\bref\s*=\s*"([^"]*)"/.exec(attrs)?.[1] ?? /\bref\s*=\s*'([^']*)'/.exec(attrs)?.[1] ?? '';

/** Replace component references with their MJML (nested up to 5 levels). */
export function expandComponents(src: string, components?: Record<string, LibraryComponent>, depth = 0, editor?: Editor): string {
  const map = components ?? getLibraryContext(editor).components ?? {};
  if (depth > 5 || src.indexOf(`<${COMPONENT_TAG}`) < 0) return src;
  return src.replace(REF_RE, (_m, attrs: string) => {
    const ref = refOf(attrs);
    // Own keys only: ref="toString" isn't a component.
    const cmp = Object.prototype.hasOwnProperty.call(map, ref) ? map[ref] : undefined;
    if (!cmp?.body) return `<mj-raw><!-- missing component: ${ref.replace(/--/g, '')} --></mj-raw>`;
    return expandComponents(cmp.body, map, depth + 1);
  });
}

/** Put the presets in the document's `<mj-attributes>` (first, so the email's own win). */
export function injectPresets(src: string, presets?: string, editor?: Editor): string {
  const classes = presets ?? getLibraryContext(editor).presets ?? '';
  if (!classes.trim() || !/<mjml\b/.test(src)) return src;
  const block = `<mj-attributes>${classes}</mj-attributes>`;
  const head = /<mj-head\b[^>]*>/.exec(src);
  if (head) return src.slice(0, head.index + head[0].length) + block + src.slice(head.index + head[0].length);
  const root = /<mjml\b[^>]*>/.exec(src)!;
  return src.slice(0, root.index + root[0].length) + `<mj-head>${block}</mj-head>` + src.slice(root.index + root[0].length);
}

/**
 * The open email's own `<mj-attributes>` content (mj-all, mj-class, per-tag
 * defaults). The canvas compiles one element at a time without the head, so
 * these are added to every compile that has no head of its own; a full
 * document (export, preview) already carries them.
 */
export const getDocumentAttributes = (editor?: Editor) =>
  editor ? editorStates.get(editor)?.documentAttributes ?? '' : defaultState.documentAttributes;
export function setDocumentAttributes(next: string, editor?: Editor) {
  const val = next || '';
  if (editor) stateOf(editor).documentAttributes = val;
  else defaultState.documentAttributes = val;
}

function injectDocumentAttributes(src: string, docAttrs: string): string {
  if (!docAttrs.trim() || /<mj-head\b/.test(src)) return src;
  const root = /<mjml\b[^>]*>/.exec(src);
  if (!root) return src;
  const at = root.index + root[0].length;
  return `${src.slice(0, at)}<mj-head><mj-attributes>${docAttrs}</mj-attributes></mj-head>${src.slice(at)}`;
}

/** Everything the library adds before MJML compiles. */
export function expandLibrary(src: string, editor?: Editor): string {
  // Presets go first in <mj-attributes>, so the email's own attributes win.
  const ctx = getLibraryContext(editor);
  const docAttrs = getDocumentAttributes(editor);
  return injectPresets(injectDocumentAttributes(expandComponents(src, ctx.components || {}), docAttrs), ctx.presets || '');
}

/** Project-relative image paths → canvas URLs (exports keep the paths). */
export function resolveAssets(html: string, editor?: Editor): string {
  const { assetUrl } = getLibraryContext(editor);
  if (!assetUrl) return html;
  return html.replace(/(\s(?:src|background|href)=["'])(\.?\/?assets\/[^"']+)(["'])/g, (m, a, path, z) => {
    const url = assetUrl(path.replace(/^\.?\//, ''));
    return url ? `${a}${url}${z}` : m;
  }).replace(/url\((['"]?)(\.?\/?assets\/[^'")]+)\1\)/g, (m, q, path) => {
    const url = assetUrl(path.replace(/^\.?\//, ''));
    return url ? `url(${q}${url}${q})` : m;
  });
}

/**
 * What the app can do with the library (set by the workspace). The Design
 * panel shows preset controls only when actions are available.
 */
export interface LibraryActions {
  savePreset(preset: Preset): Promise<void>;
  deletePreset(name: string): Promise<void>;
  /** Presets of the shared library (not yet in the project). */
  globalPresets(): Promise<Preset[]>;
  /** A preset is applied: copy it into the project if it came from the library. */
  usePreset(preset: Preset): Promise<void>;
  /** Make a component from MJML (the selection); resolves with its name. */
  createComponent?(name: string, level: ComponentLevel, fragment: string): Promise<string>;
}

export const getLibraryActions = (editor?: Editor): LibraryActions | null => {
  if (editor) {
    const st = editorStates.get(editor);
    if (st && st.actions !== undefined) return st.actions;
  }
  return defaultState.actions;
};
export function setLibraryActions(next: LibraryActions | null, editor?: Editor) {
  if (editor) stateOf(editor).actions = next;
  else defaultState.actions = next;
}
