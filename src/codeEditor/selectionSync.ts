/**
 * Canvas ↔ code selection sync.
 *
 * Components and the MJML source are matched structurally: walking down from
 * `<mjml>`, each component's MJML children are paired with the source
 * element's children of the same tag, in order (skipping extras on either
 * side, e.g. the `<mj-style>` the export adds to the head). This survives the
 * formatter and works on unsaved edits as long as the structure is close.
 */
import type { Component, Editor } from 'grapesjs';
import { MjmlNode, nodeAtOffset, scanMjml } from '../mjmlScan';
import type { CodeDockHandle } from './dock';
import { isMahActive } from '../mah/editor/state';
import { componentAtOffset, rangeOfComponent } from '../mah/editor/sourceMap';

/** The MJML tag a component stands for (`''` for non-MJML nodes). */
export const mjTag = (cmp: Component): string => {
  const tag = String(cmp.get('tagName') || '');
  return /^mj(ml|-)/.test(tag) ? tag : '';
};

const mjChildren = (cmp: Component) => cmp.components().filter((c) => !!mjTag(c));

/** Pair components with source nodes of the same tag, in order. */
export function alignChildren(cmps: Component[], nodes: MjmlNode[]): [Component, MjmlNode][] {
  const pairs: [Component, MjmlNode][] = [];
  let at = 0;
  cmps.forEach((cmp) => {
    const tag = mjTag(cmp);
    for (let j = at; j < nodes.length; j++) {
      if (nodes[j].tag === tag) {
        pairs.push([cmp, nodes[j]]);
        at = j + 1;
        return;
      }
    }
  });
  return pairs;
}

const mjmlRootCmp = (cmp?: Component) => {
  for (let node = cmp; node; node = node.parent()) if (mjTag(node) === 'mjml') return node;
  return undefined;
};

const rootNode = (nodes: MjmlNode[]) => nodes.find((n) => n.tag === 'mjml');

/** The source element of `target` (null when it can't be matched). */
export function nodeForComponent(nodes: MjmlNode[], target: Component): MjmlNode | null {
  const rootCmp = mjmlRootCmp(target);
  const node = rootNode(nodes);
  if (!rootCmp || !node) return null;
  // Ancestor chain below <mjml>, outermost first.
  const chain: Component[] = [];
  for (let c: Component | undefined = target; c && c !== rootCmp; c = c.parent()) mjTag(c) && chain.unshift(c);
  let cmp: Component = rootCmp;
  let at: MjmlNode = node;
  for (const next of chain) {
    const pair: [Component, MjmlNode] | undefined = alignChildren(mjChildren(cmp), at.children).find(([c]) => c === next);
    if (!pair) return null;
    [cmp, at] = pair;
  }
  return at;
}

/** The component for a source element (closest matched ancestor otherwise). */
export function componentForNode(rootCmp: Component, nodes: MjmlNode[], target: MjmlNode): Component | null {
  const root = rootNode(nodes);
  if (!root) return null;
  const chain: MjmlNode[] = [];
  for (let n: MjmlNode | null = target; n && n !== root; n = n.parent) chain.unshift(n);
  let cmp: Component = rootCmp;
  let node: MjmlNode = root;
  for (const next of chain) {
    const pair: [Component, MjmlNode] | undefined = alignChildren(mjChildren(cmp), node.children).find(([, n]) => n === next);
    if (!pair) break;
    [cmp, node] = pair;
  }
  return cmp === rootCmp ? null : cmp;
}

/** Wire a code dock to the editor selection. Returns an unsubscribe. */
export function syncSelection(editor: Editor, dock: CodeDockHandle) {
  let fromCode = false;
  let cache: { src: string; nodes: MjmlNode[] } | null = null;
  const scan = () => {
    const src = dock.getMjml();
    if (cache?.src !== src) cache = { src, nodes: scanMjml(src) };
    return cache.nodes;
  };

  const paint = (reveal: boolean) => {
    if (!dock.isOpen()) return;
    const sel = editor.getSelected() as Component | undefined;
    if (isMahActive(editor)) {
      let range = null;
      try {
        range = sel ? rangeOfComponent(editor, dock.getMjml(), sel) : null;
      } catch {
        // code mid-edit and not parseable: no highlight
      }
      return dock.highlightRange(range, { reveal });
    }
    const node = sel ? nodeForComponent(scan(), sel) : null;
    dock.highlightRange(node ? { start: node.start, end: node.end, openEnd: node.openEnd } : null, { reveal });
  };

  const onToggled = () => {
    const reveal = !fromCode;
    // Let the selection settle (multi-select toggles fire per component).
    setTimeout(() => paint(reveal));
  };
  editor.on('component:toggled', onToggled);

  let cursorTimer: ReturnType<typeof setTimeout> | null = null;
  const onCursor = (offset: number) => {
    cursorTimer && clearTimeout(cursorTimer);
    cursorTimer = setTimeout(() => {
      cursorTimer = null;
      if (isMahActive(editor)) {
        let found: Component | null = null;
        try {
          found = componentAtOffset(editor, dock.getMjml(), offset);
        } catch {
          return;
        }
        return found && pick(found);
      }
      const nodes = scan();
      const node = nodeAtOffset(nodes, offset);
      const root = mjmlRootCmp(editor.getWrapper()?.components().find((c) => mjTag(c) === 'mjml'));
      if (!node || !root) return;
      const cmp = componentForNode(root, nodes, node);
      cmp ? pick(cmp) : paint(false);
    }, 120);
  };

  const pick = (cmp: Component) => {
    if (cmp === editor.getSelected()) return paint(false);
    fromCode = true;
    editor.select(cmp);
    // Scroll the canvas to it, like clicking a layer.
    try {
      (editor.Canvas as any).scrollTo?.(cmp, { behavior: 'smooth', block: 'nearest' });
    } catch {
      // older core
    }
    setTimeout(() => (fromCode = false));
  };

  return {
    onCursor,
    /** Text reloaded: re-apply without scrolling. */
    refresh: () => paint(false),
    /** Dock opened: show the selection. */
    reveal: () => paint(true),
    destroy() {
      editor.off('component:toggled', onToggled);
      cursorTimer && clearTimeout(cursorTimer);
    },
  };
}
