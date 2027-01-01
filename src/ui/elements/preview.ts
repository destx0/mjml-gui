/**
 * Components as they look in an email, for the Elements panel: compiled with
 * the open email's styles at a phone's width (its text stays readable when
 * scaled down), columns kept side by side. Text comes from where the project
 * uses the component, when it does.
 *
 * Made one at a time while the browser is idle, and kept until the project's
 * components or styles change.
 */
import type { Editor } from 'grapesjs';
import { resolveAssets } from '../../library/context';
import { MahAttr, MahElement, MahNode, el, isBlankText, isComponentUse, text } from '../../mah/ast';
import { compileMahSource } from '../../mah/compile';
import { CssItem, parseCss, printCss } from '../../mah/css';
import { printMah } from '../../mah/format';
import { componentLists, componentPropSpecs, componentTarget } from '../../mah/include';
import { ensureSassFor } from '../../mah/editor';
import { ensureSass } from '../../mah/sass';
import { documentCss } from '../../mah/editor/canvas';
import { componentUse } from '../../mah/editor/extract';
import { starterItems } from '../../mah/editor/propFields';
import { getMahState, hostOf } from '../../mah/editor/state';
import type { MahDocState } from '../../mah/editor/state';
import { parseMah } from '../../mah/parse';
import { compileStylesheet, hasSass, stylesheetCached } from '../../mah/styles';
import { isPlaceholderImage, pastelFor } from '../../placeholder';
import { projectSettings } from '../../library/projectSettings';
import { projectStyleClasses } from '../../mah/editor/tokens';
import { ElementItem, readableName } from './catalog';
import { EXAMPLES } from './examples';

/** The width components are drawn at. */
export const PAPER = 340;
/** A use longer than this is a whole email's worth: the component's own example shows instead. */
const MAX_USE = 700;

/** `(max-width: 480px) and …` at `width`; anything but widths (dark mode, print) doesn't hold. */
export function mediaHolds(prelude: string, width: number): boolean {
  return prelude.split(',').some((query) => {
    const parts = query.trim().split(/\s+and\s+/i);
    return parts.every((part) => {
      const m = /^\(\s*(max|min)-width\s*:\s*(\d+(?:\.\d+)?)px\s*\)$/i.exec(part.trim());
      if (m) return m[1].toLowerCase() === 'max' ? width <= Number(m[2]) : width >= Number(m[2]);
      return /^(only\s+)?(screen|all)$/i.test(part.trim());
    });
  });
}

/** The rules that hold at `width`, without their `@media`: drawn in the page, whose own width says nothing. */
export function flattenMedia(items: CssItem[], width: number): CssItem[] {
  return items.flatMap((item): CssItem[] => {
    if (item.type !== 'at' || item.name !== 'media') return [item];
    return mediaHolds(item.prelude, width) ? flattenMedia(item.rules || [], width) : [];
  });
}

const parsed = new Map<string, MahNode[]>();
const nodesOf = (src: string): MahNode[] => {
  let nodes = parsed.get(src);
  if (!nodes) {
    if (parsed.size > 40) parsed.clear();
    parsed.set(src, (nodes = parseMah(src).doc.children));
  }
  return nodes;
};
const hasLogic = (n: MahElement): boolean => n.attrs.some((a) => /[$#]\w|\$[!{]/.test(a.value || '')) || n.children.some((c) => c.type === 'directive' || (c.type === 'element' && hasLogic(c)));

/** Where the project uses the component: its settings and content, plain ones first. */
function useIn(state: Pick<MahDocState, 'path'>, files: Record<string, string>, path: string): MahElement | undefined {
  const host = { readFile: (p: string) => files[p] };
  const found: MahElement[] = [];
  const emails = Object.keys(files).filter((p) => p.startsWith('emails/') && p !== state.path);
  [state.path, ...emails.slice(0, 12)].forEach((file) => {
    if (found.length > 12 || file === path) return;
    const walk = (list: MahNode[]) =>
      list.forEach((n) => {
        if (n.type !== 'element') return;
        if (isComponentUse(n) && componentTarget(n, file, host).path === path) found.push(n);
        walk(n.children);
      });
    walk(nodesOf(files[file] || ''));
  });
  const short = found.filter((n) => printMah([n]).length <= MAX_USE);
  return short.find((n) => !hasLogic(n)) || short.find((n) => n.attrs.length);
}

/** The component written out for its picture. `bare`: with only what it can't do without. */
export function exampleOf(state: Pick<MahDocState, 'path'>, files: Record<string, string>, path: string, bare = false): MahNode {
  const src = files[path] || '';
  const file = path.slice('components/'.length);
  const use = useIn(state, files, path);
  const given = new Map((use?.attrs || []).filter((a) => a.name !== 'src').map((a) => [a.name, a]));
  const attrs: MahAttr[] = componentPropSpecs(src).flatMap((p): MahAttr[] => {
    if (bare && p.default !== undefined) return [];
    if (given.has(p.name)) return [{ ...given.get(p.name)! }];
    if (p.default !== undefined) return [];
    const value = { color: '#8aa9b8', image: `cid:${p.name}`, url: '#', number: '24', boolean: 'true', select: p.options?.[0] || '', text: '', textarea: '' }[p.kind];
    return [{ name: p.name, value: value || readableName(p.name) }];
  });
  const { mahTag, mahAttrs } = componentUse(state.path, file, attrs);
  const inside = (bare ? [] : use?.children || []).filter((n) => n.type !== 'directive');
  return el(mahTag, mahAttrs, inside.some((n) => !isBlankText(n)) ? inside : starterItems(componentLists(src)));
}

/** A built-in element's example, with the look the project gives new ones. */
function inUse(editor: Editor, mah: string): MahNode[] {
  const { defaults } = projectSettings(editor);
  const classes = new Set(projectStyleClasses(editor).map((c) => c.name));
  const nodes = parseMah(mah).doc.children;
  const visit = (n: MahNode) => {
    if (n.type !== 'element') return;
    const cls = n.name === 'btn' ? ['btn', 'button'].find((c) => classes.has(c)) : undefined;
    const look = defaults[n.name] || (cls ? { class: cls } : {});
    Object.entries(look).forEach(([name, value]) => n.attrs.some((a) => a.name === name) || n.attrs.push({ name, value }));
    n.children.forEach(visit);
  };
  nodes.forEach(visit);
  return nodes;
}

/** A picture there isn't one of: its colour, and a hill, whatever its size. */
function picture(name: string, width: number, height: number): string {
  const { bg, fg } = pastelFor(name);
  const s = Math.min(width, height);
  const [x, y] = [width / 2, height / 2];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${bg}"/><g fill="${fg}" fill-opacity=".5"><circle cx="${x - s * 0.14}" cy="${y - s * 0.14}" r="${s * 0.07}"/><path d="M${x - s * 0.3} ${y + s * 0.22}l${s * 0.2}-${s * 0.22} ${s * 0.12} ${s * 0.12} ${s * 0.1}-${s * 0.1} ${s * 0.18} ${s * 0.2}z"/></g></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** `${lead.firstName}` as a reader would see it named: "first name". */
const plainRefs = (s: string) =>
  s
    .replace(/^\s*#(?:if|elseif|else|end|foreach|set)\b.*$/gm, '')
    .replace(/\$!?\{?([\w.]+)(?:\([^)]*\))?\}?/g, (_m, ref: string) => readableName(ref.split('.').pop()!).toLowerCase());

/** The project's own image for a `cid:` or `assets/` reference, when it has one. */
function projectImage(ref: string, editor: Editor): string | undefined {
  const out = /src="([^"]*)"/.exec(resolveAssets(`<img src="${ref}">`, editor))?.[1];
  return out && out !== ref && !isPlaceholderImage(out) ? out : undefined;
}

/** Email HTML as nodes to draw: its body, with its styles, and nothing that runs. */
function draw(html: string, editor: Editor, box: boolean): DocumentFragment {
  const imageFor = (src: string, width: number, height: number) =>
    /^(https?:|blob:|data:image\/)/i.test(src) && !/\$/.test(src) ? src : projectImage(src, editor) || picture(src.replace(/^cid:/i, '') || 'image', width, height);
  const urls = (css: string) => css.replace(/url\((['"]?)([^'")]+)\1\)/g, (_m, _q, src: string) => `url("${imageFor(src.trim(), 600, 300)}")`);
  const doc = document.createElement('template');
  doc.innerHTML = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] || '';
  const root = doc.content;
  root.querySelectorAll('script, iframe, object, embed, link, meta, style').forEach((n) => n.remove());
  root.querySelectorAll<HTMLElement>('*').forEach((n) => {
    Array.from(n.attributes).forEach((a) => /^on/i.test(a.name) && n.removeAttribute(a.name));
    n.removeAttribute('id');
    if (n.tagName === 'A') n.removeAttribute('href');
    const style = n.getAttribute('style');
    if (style?.includes('url(')) n.setAttribute('style', urls(style));
    if (n.tagName !== 'IMG') return;
    const side = (name: string) => parseInt(n.getAttribute(name) || '', 10);
    const width = side('width') || PAPER;
    n.setAttribute('src', imageFor(n.getAttribute('src') || '', width, side('height') || Math.round(width * 0.6)));
    n.removeAttribute('alt');
  });
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (/[$#]/.test(node.data)) node.data = plainRefs(node.data);
  }
  const style = document.createElement('style');
  const css = /<style[^>]*>([\s\S]*?)<\/style>/i.exec(html)?.[1] || '';
  // A coloured band goes from edge to edge; anything else gets some air around it.
  const fill = box && root.querySelector('[role="article"] [style*="background-color"]')?.getAttribute('style');
  const band = !!fill && !/(^|;)\s*border(-radius|-width|-style)?\s*:\s*(?!0|none)/.test(fill);
  // Nothing of the app's own look comes in; the email's side margins make way.
  style.textContent = `:host { all: initial; display: block; width: ${PAPER}px; }\n${urls(printCss(flattenMedia(parseCss(css), PAPER)))}\n[role="article"][role="article"] { padding: ${band ? 0 : 14}px !important; min-width: 0 !important; }`;
  root.prepend(style);
  return root;
}

/** Changes when a component or a stylesheet does. */
function signature(state: MahDocState): string {
  let hash = 0;
  Object.keys(state.files)
    .filter((p) => /^(components|styles)\//.test(p))
    .sort()
    .forEach((p) => {
      const s = `${p}\0${state.files[p]}`;
      for (let i = 0; i < s.length; i++) hash = (Math.imul(hash, 31) + s.charCodeAt(i)) | 0;
    });
  return `${state.path}|${hash}|${(state.body || []).map((a) => `${a.name}=${a.value}`).join('|')}`;
}

export interface Previews {
  /** Forget the pictures if the project changed since. Returns whether it did. */
  refresh(): boolean;
  /** The component's picture; null when it can't be drawn. */
  get(item: ElementItem): Promise<DocumentFragment | null>;
  destroy(): void;
}

export function createPreviews(editor: Editor): Previews {
  let made = new Map<string, Promise<DocumentFragment | null>>();
  let sig = '';
  let queue: (() => void)[] = [];
  let running = false;
  const idle = (fn: () => void) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 300 }) : setTimeout(fn));
  const pump = () => {
    if (running || !queue.length) return;
    running = true;
    idle(() => {
      running = false;
      queue.shift()?.();
      pump();
    });
  };

  async function make(item: ElementItem): Promise<DocumentFragment | null> {
    const state = getMahState(editor);
    const { component } = item;
    const example = component ? undefined : EXAMPLES[item.key]?.mah;
    if (!state || (!component && !example)) return null;
    await ensureSassFor(state);
    const files = { ...component?.files, ...state.files };
    const host = { readFile: (p: string) => files[p] };
    // A ready-made one brings its stylesheets; the email's own styles win over them.
    const own = Object.keys(component?.files || {}).filter((p) => /^styles\/[^_/]+\.(s[ac]ss|css)$/.test(p));
    if (!hasSass() && own.some((p) => !stylesheetCached(p, host))) await ensureSass();
    await new Promise<void>((done) => {
      queue.push(done);
      pump();
    });
    if (getMahState(editor) !== state) return null;
    const css = [...own.map((p) => compileStylesheet(p, host, [])), documentCss(state)].join('\n');
    const body = (state.body || []).filter((a) => ['class', 'style', 'link-color', 'link-underline'].includes(a.name));
    const source = printMah([
      el('head', [], [el('style', [], [text(css)])]),
      el('body', [...body, { name: 'width', value: String(PAPER) }, { name: 'stack-at', value: '1' }], component ? [exampleOf(state, files, component.path)] : inUse(editor, example!)),
    ]);
    const { html } = compileMahSource(source, { path: state.path, host: hostOf({ ...state, files }) });
    return draw(html, editor, component ? component.kind === 'cards' : /^<box/.test(example!));
  }

  return {
    refresh() {
      const state = getMahState(editor);
      const now = state ? signature(state) : '';
      if (now === sig) return false;
      sig = now;
      made = new Map();
      return true;
    },
    get(item) {
      const known = made.get(item.id);
      if (known) return known;
      const next = make(item).catch(() => null);
      made.set(item.id, next);
      return next;
    },
    destroy() {
      queue = [];
      made.clear();
    },
  };
}
