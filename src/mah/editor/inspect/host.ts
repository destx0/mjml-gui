/**
 * The Inspector on the canvas: the email's blocks as its elements, their
 * styles and attributes as they are in the source, and the project's
 * stylesheets, changed in their files. Every change is a step to undo.
 */
import type { Component, Editor } from 'grapesjs';
import { getCodeDock } from '../../../codeEditor/codeMode';
import { cmdCompatGuide } from '../../../core/contracts';
import { plainSheet, readRules, sassSheet, type Sheet } from '../../../inspect/sheets';
import type { INode, INodeAttr, InspectDoc, InspectHost, SourceEdit } from '../../../inspect/types';
import { getShell } from '../../../ui/shellRef';
import { fontStack, getWebFonts } from '../../../webFonts';
import { toast } from '../../../workspace/ui/kit';
import { styleOrigins } from '../../compiler';
import type { CssOrigins } from '../../styles';
import { getAttrs, readAttr, setAttrs } from '../attrs';
import { documentSheets } from '../canvas';
import { changeFiles, projectFiles } from '../changeFiles';
import { MAH_TYPES, T, decodeEntities } from '../convert';
import { directiveKind } from '../directives';
import { readMah } from '../source';
import { rangeOfComponent } from '../sourceMap';
import { type MahDocState, getMahState } from '../state';
import { mahTokens } from '../tokens';
import { blockOf, createCanvasWriter, lockedWhy, modelOf } from './writer';

interface CanvasRef {
  c: Component;
  /** A tag in a text: the way to it from the text's element. */
  way?: number[];
}
const refOf = (n: INode) => n.ref as CanvasRef;
/** The way to a node from the top: what it is found by when the canvas was made anew. */
interface CanvasDoc extends InspectDoc {
  ways: Map<string, string>;
}

const TEXT_MAX = 90;
const words = (el: Element | undefined | null) => {
  const t = (el?.textContent || '').replace(/\s+/g, ' ').trim();
  return t.length > TEXT_MAX ? `${t.slice(0, TEXT_MAX)}…` : t;
};
const BODY = 'This is the email itself. Its settings are in Design, with nothing selected';
const isText = (c: Component) => c.get('type') === T.text || c.get('type') === T.btn;

/** The tags in a text, as branches of it. */
function inText(c: Component, at: Element, way: number[], parent: INode, locked: string | undefined): INode[] {
  return [...at.children].flatMap((el, i) => {
    if (el.tagName === 'BR' || el.hasAttribute('data-mah-chip')) return [];
    const here = [...way, i];
    const node: INode = { key: `${parent.key}/${i}`, kind: 'element', tag: el.localName, attrs: ownAttrs(el), text: '', parent, children: [], locked, ref: { c, way: here } satisfies CanvasRef };
    node.children = inText(c, el, here, node, locked);
    node.text = words(el);
    return [node];
  });
}
/** Of a tag in a text, without the canvas's own marks. */
function ownAttrs(el: Element): INodeAttr[] {
  return [...el.attributes].flatMap((a) => {
    if (/^(data-(gjs|mah|mj)|draggable$|contenteditable$|spellcheck$)/.test(a.name) || (a.name === 'id' && /^i[a-z0-9]{2,}$/.test(a.value) && modelOf(el))) return [];
    const value = a.name === 'class' ? a.value.split(/\s+/).filter((x) => x && !/^(gjs-|mahl-)/.test(x)).join(' ') : a.name === 'src' ? (el.getAttribute('data-mah-src') ?? a.value) : a.value;
    return a.name === 'class' && !value ? [] : [{ name: a.name, value }];
  });
}

export function canvasTree(editor: Editor): Pick<CanvasDoc, 'roots' | 'nodes' | 'ways'> {
  const wrapper = editor.getWrapper();
  const nodes: INode[] = [];
  const ways = new Map<string, string>();
  if (!wrapper) return { roots: [], nodes, ways };
  const attrs = (c: Component): INodeAttr[] => getAttrs(c).map((a) => ({ name: a.name, value: a.value === null ? null : (readAttr(c, a.name) ?? null) }));
  const list = (items: Component[], parent: INode): INode[] => {
    const out: INode[] = [];
    /** The branch being filled, inside its `#if`. */
    const open: { node: INode; into: INode[] }[] = [];
    const into = () => open[open.length - 1]?.into ?? out;
    items.forEach((c) => {
      const type = c.get('type');
      const up = open[open.length - 1]?.node ?? parent;
      if (type === 'textnode' || type === T.comment) return;
      if (type === T.slot) return void into().push(...list(c.components().models, up));
      if (type === T.directive) {
        const code = String(c.get('mahValue') || '').trim();
        const kind = directiveKind(code);
        if (kind === 'comment') return;
        if (kind === 'end') return void open.pop();
        if (kind === 'elseif' || kind === 'else') open.pop();
        const node: INode = { key: c.cid, kind: 'code', tag: code.split('\n')[0], attrs: [], text: '', parent: open[open.length - 1]?.node ?? parent, children: [], ref: { c } satisfies CanvasRef };
        into().push(node);
        if (['if', 'foreach', 'elseif', 'else'].includes(kind)) open.push({ node, into: node.children });
        return;
      }
      if (!MAH_TYPES.has(String(type))) return;
      const tag = String(c.get('mahTag') || c.get('tagName') || 'div');
      const locked = lockedWhy(c);
      const node: INode = { key: c.cid, kind: 'element', tag: type === T.include ? useName(c) : tag, attrs: attrs(c), text: '', parent: up, children: [], locked, ref: { c } satisfies CanvasRef };
      if (type === T.include) node.bare = true;
      const el = c.getEl();
      if (isText(c)) {
        if (el) node.children = inText(c, el, [], node, locked);
        node.text = words(el);
      } else node.children = list(c.components().models, node);
      into().push(node);
    });
    return out;
  };
  const state = getMahState(editor);
  const root: INode = { key: 'body', kind: 'element', tag: 'body', attrs: (state?.body || []).map((a) => ({ name: a.name, value: a.value === null ? null : decodeEntities(a.value) })), text: '', parent: null, children: [], locked: BODY, ref: { c: wrapper } satisfies CanvasRef };
  root.children = list(wrapper.components().models, root);
  const walk = (n: INode, way: string) => {
    nodes.push(n);
    ways.set(n.key, `${way}${n.tag}`);
    n.children.forEach((k, i) => walk(k, `${way}${i}.`));
  };
  walk(root, '');
  return { roots: [root], nodes, ways };
}

function useName(c: Component): string {
  const tag = String(c.get('mahTag') || 'include');
  if (tag !== 'include') return tag;
  const src = readAttr(c, 'src');
  return src ? src.replace(/^.*\//, '').replace(/\.mah$/, '') : tag;
}

/** The project's stylesheets as rules. `origins`: a Sass one compiled (`null`: it doesn't). */
function sheetsOf(state: MahDocState, src: string, origins: (path: string) => CssOrigins | null): Sheet[] {
  return documentSheets(state).flatMap(({ path, css }): Sheet[] => {
    if (css !== undefined) {
      const at = src.indexOf(css);
      return at < 0 ? [] : [plainSheet(state.path, css, at)];
    }
    const text = path && state.files[path];
    if (!path || text === undefined || text === '') return [];
    if (/\.css$/i.test(path)) return [plainSheet(path, text)];
    const made = origins(path);
    return made ? [sassSheet(path, made, (p) => state.files[p])] : [];
  });
}

/** The project's style files, as one value to compare. */
const stylesKey = (files: Record<string, string>) => JSON.stringify(Object.keys(files).filter((p) => /\.(s[ac]ss|css)$/i.test(p)).map((p) => [p, files[p]]));
const sassPaths = (state: MahDocState, files = state.files) => documentSheets(state).flatMap(({ path }) => (path && files[path] && /\.s[ac]ss$/i.test(path) ? [path] : []));

const FONTS = ['Arial, Helvetica, sans-serif', 'Georgia, serif', 'Verdana, Geneva, sans-serif', "'Trebuchet MS', sans-serif"];

export function canvasHost(editor: Editor, on: { again(): void; choose(c: Component | null): void }): InspectHost {
  const writer = createCanvasWriter(editor);
  /** `old`: the style files changed, and what they compile to isn't there yet. */
  let rules: { key: string; path: string; rules: InspectDoc['rules']; old?: boolean } | null = null;
  let doc: CanvasDoc | null = null;
  let src = '';
  /** Where the Sass stylesheets' rules are written, for the style files as they are (`key`). */
  let made: { key: string; origins: Map<string, CssOrigins | null> } = { key: '', origins: new Map() };
  let asked = '';
  const compileSheets = async (state: MahDocState, files = state.files) => {
    const key = stylesKey(files);
    if (key === made.key) return;
    const all = { ...files };
    const origins = await Promise.all(sassPaths(state, files).map(async (path): Promise<[string, CssOrigins | null]> => [path, await styleOrigins(path, all).catch(() => null)]));
    made = { key, origins: new Map(origins) };
  };
  const later = (state: MahDocState, key: string) => {
    if (asked === key) return;
    asked = key;
    void compileSheets(state).then(() => {
      if (asked !== key) return;
      asked = '';
      on.again();
    });
  };
  const elOf = (n: INode): Element | null => {
    const { c, way } = refOf(n);
    let el: Element | undefined | null = c.getEl();
    for (const i of way ?? []) el = el?.children[i];
    return el ?? null;
  };
  const fileOf = (path: string) => {
    const state = getMahState(editor);
    return path === state?.path ? src : (state?.files[path] ?? '');
  };
  const attribute = (n: INode, name: string, value: string | null): string | void => {
    const { c, way } = refOf(n);
    const el = elOf(n);
    if (!el) return 'Not written: it isn’t on the canvas';
    // A component's own settings, and what the canvas draws a block from.
    if (!way && (n.bare || (name !== 'style' && name !== 'class'))) {
      if (n.locked) return n.locked;
      setAttrs(c, { [name]: value === null ? undefined : value === '' ? null : value });
      return undefined;
    }
    const before = way ? el.getAttribute(name) : (readAttr(c, name) ?? null);
    const css = name === 'style' && value !== null ? value.replace(/"/g, "'") : value;
    if (way) css === null ? el.removeAttribute(name) : el.setAttribute(name, css);
    return writer.attribute(el, name, css, before);
  };
  return {
    mah: true,
    read() {
      const state = getMahState(editor);
      if (!state) return (doc = null);
      src = readMah(editor);
      const styles = stylesKey(state.files);
      const key = JSON.stringify([state.path, documentSheets(state), styles]);
      const compiled = made.key === styles || !sassPaths(state).length;
      if (!compiled) later(state, styles);
      // The rules from before stay meanwhile, to look at.
      if (!compiled && rules?.path === state.path) rules.old = true;
      else if (rules?.key !== key || documentSheets(state).some((s) => s.css !== undefined))
        rules = { key: compiled ? key : '', path: state.path, rules: readRules(sheetsOf(state, src, (path) => (compiled ? made.origins.get(path) : null) ?? null), fileOf) };
      const tree = canvasTree(editor);
      doc = {
        ...tree,
        byKey: new Map(tree.nodes.map((n) => [n.key, n])),
        rules: rules.rules,
        mediaWins: true,
        test: (selector) => (n) => {
          try {
            return !!elOf(n)?.matches(selector) && !n.bare;
          } catch {
            return false;
          }
        },
        file: fileOf,
        carry(old) {
          const at = new Map([...tree.ways].map(([k, way]) => [way, k]));
          return (k) => (tree.ways.has(k) ? k : at.get((old as CanvasDoc).ways.get(k) ?? ''));
        },
      };
      return doc;
    },
    els(n) {
      const el = elOf(n);
      return el?.isConnected ? [el] : [];
    },
    nodeOf(el) {
      const c = blockOf(el);
      if (!c || !el) return el && modelOf(el)?.get('type') === 'wrapper' ? (doc?.byKey.get('body') ?? null) : null;
      let node = doc?.byKey.get(c.cid);
      const top = c.getEl();
      if (!node || !top || !isText(c)) return node ?? null;
      const way: number[] = [];
      for (let at: Element | null = el; at && at !== top; at = at.parentElement) way.unshift([...(at.parentElement?.children ?? [])].indexOf(at));
      for (const i of way) node = node.children.find((k) => k.key === `${node!.key}/${i}`) ?? node;
      return node;
    },
    win: () => (editor.Canvas.getWindow() as (Window & typeof globalThis) | undefined) ?? null,
    styleOf(n) {
      const { c, way } = refOf(n);
      return way || n.key === 'body' ? (n.attrs.find((a) => a.name === 'style')?.value ?? '') : decodeEntities(readAttr(c, 'style') || '');
    },
    async writeStyle(n, css) {
      return n.bare ? 'Not written: the email has no element here. Pick one inside it' : attribute(n, 'style', css || null);
    },
    async writeAttr(n, name, value) {
      return attribute(n, name, value);
    },
    async writeFile(path, edits: SourceEdit[]) {
      const files = projectFiles(editor);
      const was = files[path];
      if (was === undefined) return 'Not written: this stylesheet is shared by several projects. Change it in the code';
      if (was !== fileOf(path) || rules?.old) return 'Not written: the file changed meanwhile';
      const now = [...edits].sort((a, b) => b.start - a.start).reduce((t, e) => t.slice(0, e.start) + e.text + t.slice(e.end), was);
      // Ready when the change is read: the rule stays under the pointer.
      const state = getMahState(editor);
      if (state) await compileSheets(state, { ...state.files, [path]: now });
      return changeFiles(editor, files, { [path]: now });
    },
    textOf(n) {
      const { c, way } = refOf(n);
      return way || isText(c) ? (elOf(n)?.textContent || '').replace(/\s+/g, ' ').trim() || undefined : undefined;
    },
    async writeText(n, text) {
      const el = elOf(n);
      if (!el || n.locked) return n.locked;
      const before = el.innerHTML;
      el.textContent = text;
      const why = writer.text(el);
      if (why) el.innerHTML = before;
      return why;
    },
    async remove(n) {
      const el = elOf(n);
      return el ? writer.remove(el) : undefined;
    },
    undo: () => void editor.runCommand('core:undo'),
    redo: () => void editor.runCommand('core:redo'),
    openNode(n) {
      getShell(editor)?.setCodeOpen(true);
      const dock = getCodeDock(editor);
      if (!dock) return;
      dock.showTab('source');
      const range = rangeOfComponent(editor, dock.getSource(), refOf(n).c);
      if (!range) return;
      dock.code.selectOffsets(range.start, range.start);
      dock.code.revealOffset(range.start, range.end);
    },
    openPlace(p) {
      getShell(editor)?.setCodeOpen(true);
      getCodeDock(editor)?.openPlace(p.path, p.start, p.end);
    },
    picked: (n) => on.choose(n && n.key !== 'body' ? refOf(n).c : null),
    inbox: () => '',
    colors(path) {
      const all = mahTokens(editor).colors;
      const text = path ? fileOf(path) : '';
      const use = /@use\s+['"](?:[^'"]*\/)?_?([\w-]*tokens[\w-]*)(?:\.\w+)?['"](?:\s+as\s+([\w*-]+))?/i.exec(text);
      const here = path && /\.s[ac]ss$/i.test(path) && (use || /tokens[^/]*$/i.test(path) || /@import\s+['"][^'"]*tokens/i.test(text));
      const space = use && use[2] !== '*' ? `${use[2] || use[1]}.` : '';
      // What the file itself gives a name.
      const own = path && /\.s[ac]ss$/i.test(path) ? [...text.matchAll(/^\s*(\$[\w-]+)\s*:\s*(#[0-9a-f]{3,8}|rgba?\([^)]*\))\s*(?:!default\s*)?;/gim)].map((m) => ({ name: m[1], value: m[2] })) : [];
      const known = all.map(({ name, value }) => (here ? { name: `${space}${name}`, value } : { value }));
      return [...own, ...known.filter((k) => !own.some((o) => (k as { name?: string }).name === o.name || o.value.toLowerCase() === k.value.toLowerCase()))];
    },
    fonts: () => [...new Set([...getWebFonts(editor).map(fontStack), ...FONTS])],
    guide: (slug) => void editor.runCommand(cmdCompatGuide, { slug }),
    say: (text) => void toast(text),
  };
}
