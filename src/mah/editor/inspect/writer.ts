/**
 * Edits made in the Inspector, written into the canvas's components: a style
 * or an attribute into the element's own, text into its text. Undo, the code
 * view and components' own files follow as after any other edit.
 */
import type { Component, Editor } from 'grapesjs';
import type { EditWriter } from '../../../htmlTools/devtools/cdpBridge';
import { applyDeclChanges, escapeAttr } from '../../../htmlTools/devtools/sourcePatch';
import type { MahAttr } from '../../ast';
import { getAttrs, readAttr } from '../attrs';
import { MAH_TYPES, ORIGINAL_SRC, T, decodeEntities } from '../convert';

type Drawn = Node & { __gjsv?: { model?: Component } };
type View = { el: Node; renderAttributes?: () => void; syncContent?: (opts: object) => unknown };

const viewOf = (c: Component) => (c as unknown as { view?: View }).view;
export const modelOf = (node: Node | null): Component | null => (node as Drawn | null)?.__gjsv?.model || null;
const isOwn = (c: Component): boolean => MAH_TYPES.has(String(c.get('type')));

/** The block `node` belongs to: words, links and pictures inside a text are the text's. */
export function blockOf(node: Node | null): Component | null {
  for (let n = node; n; n = n.parentNode) {
    const c = modelOf(n);
    if (c && isOwn(c)) return c;
  }
  return null;
}

const LAYOUT = 'Not written: the layout makes this element. Pick the block around it';
const BODY = 'Not written: this is the email itself. Its settings are in Design, with nothing selected';
const isBody = (c: Component | null) => !!c && c.get('type') === 'wrapper';

/** Why a block can't be edited here. */
function locked(c: Component): string | undefined {
  if (c.get('type') === T.prim || c.closestType(T.prim)) return 'Not written: a built-in block draws this. Change the block in Design';
  if (c.get('mahFrozen')) return 'Not written: this is part of a component. Select it on the canvas first';
  return undefined;
}

/** The same, for a panel that only says it. */
export const lockedWhy = (c: Component): string | undefined => locked(c)?.replace('Not written: ', '').replace(/^\w/, (x) => x.toUpperCase());

/** Selects a block on the canvas; a part of a component is free once the component is selected. */
export function chooseBlock(editor: Editor, c: Component): void {
  if (c === editor.getSelected()) return;
  if (c.get('mahFrozen')) editor.select(c, { useValid: true } as never);
  if (!c.get('mahFrozen') && c.get('selectable') !== false) editor.select(c);
}

/** Drawn by the canvas around what they hold: the email has no element for them. */
const FRAMES = new Set<unknown>([T.include, T.slot, T.directive, T.comment]);
const FRAME = 'Not written: the email has no element here. Pick one inside it';

const isText = (c: Component) => c.get('type') === T.text || c.get('type') === T.btn;
const classes = (value: string | null) => (value || '').split(/\s+/).filter(Boolean);
/** The editor's own classes. */
const OWN_CLASS = /^(gjs-|mahl-)/;
const OWN_ATTR = /^(data-(gjs|mah|mj)|draggable$|contenteditable$)/;

export function createCanvasWriter(editor: Editor): EditWriter {
  /** What an attribute's text is on a block now (null: taken off). */
  const put = (c: Component, name: string, value: string | null) => {
    const attrs: MahAttr[] = getAttrs(c);
    const at = attrs.findIndex((a) => a.name === name);
    if (value === null) at >= 0 && attrs.splice(at, 1);
    else {
      const next = { name, value: escapeAttr(value, '"') };
      at >= 0 ? (attrs[at] = next) : attrs.push(next);
    }
    c.set('mahAttrs', attrs);
    // DevTools changed the element itself: back to how the canvas draws it.
    viewOf(c)?.renderAttributes?.();
  };

  const syncText = (parent: Element): string | void => {
    const c = blockOf(parent);
    if (!c) return isBody(modelOf(parent)) ? BODY : LAYOUT;
    const why = locked(c);
    if (why) return why;
    if (isText(c)) return void viewOf(c)?.syncContent?.({ force: true });
    // Words between blocks are components of their own.
    let wrote = false;
    c.components().forEach((k: Component) => {
      const now = viewOf(k)?.el?.textContent;
      if (k.get('type') !== 'textnode' || typeof now !== 'string' || now === k.get('content')) return;
      k.set('content', now);
      wrote = true;
    });
    return wrote ? undefined : LAYOUT;
  };

  /** The block itself; a tag inside a text goes with the text's words. */
  const onBlock = (el: Element, write: (c: Component) => string | void): string | void => {
    const c = modelOf(el);
    if (c && isOwn(c)) return locked(c) || (FRAMES.has(c.get('type')) ? FRAME : write(c));
    if (isBody(c)) return BODY;
    const around = blockOf(el);
    return around && isText(around) ? syncText(el) : LAYOUT;
  };

  return {
    style: (el, changes) =>
      onBlock(el, (c) => {
        const { text, skipped } = applyDeclChanges(decodeEntities(readAttr(c, 'style') || ''), changes);
        if (skipped.length) return `Not written: ${skipped[0]}`;
        put(c, 'style', text.trim() ? text : null);
        return undefined;
      }),
    attribute: (el, name, after, before) => {
      if (OWN_ATTR.test(name)) return undefined;
      if (name !== 'class') return onBlock(el, (c) => put(c, name, after));
      const [was, now] = [classes(before), classes(after)];
      const added = now.filter((x) => !was.includes(x) && !OWN_CLASS.test(x));
      const gone = was.filter((x) => !now.includes(x) && !OWN_CLASS.test(x));
      // Only the canvas's own marks (what is under the pointer, what is selected).
      if (!added.length && !gone.length) return undefined;
      return onBlock(el, (c) => {
        const own = classes(readAttr(c, 'class') || '').filter((x) => !gone.includes(x));
        const next = [...own, ...added.filter((x) => !own.includes(x))].join(' ');
        put(c, 'class', next || null);
      });
    },
    text: syncText,
    remove: (el) => {
      const c = modelOf(el);
      if (c && isOwn(c)) {
        const why = locked(c);
        if (why || c.get('removable') === false) return why || 'This can’t be removed';
        editor.select(c);
        editor.runCommand('core:component-delete');
        return undefined;
      }
      if (isBody(c)) return BODY;
      const around = blockOf(el);
      if (!around || !isText(around) || locked(around)) return (around && locked(around)) || LAYOUT;
      const parent = el.parentElement!;
      el.remove();
      return syncText(parent);
    },
    shown: (node, name, value) => {
      if (OWN_ATTR.test(name)) return null;
      const c = modelOf(node);
      if (name === 'class') return classes(value).filter((x) => !OWN_CLASS.test(x)).join(' ') || null;
      // A picture inside a text or a built-in block.
      const ref = name === 'src' && !(c && isOwn(c)) ? (node as Element | null)?.getAttribute?.(ORIGINAL_SRC) : null;
      if (ref !== null && ref !== undefined) return ref;
      if (!c || !isOwn(c)) return name === 'id' && c && value === c.getId() ? null : value;
      const own = readAttr(c, name);
      // The canvas gives every block an id, and pictures an address it can load.
      if (name === 'id' && own === undefined) return null;
      if (name === 'src' && typeof own === 'string') return decodeEntities(own);
      return value;
    },
    ownRule: (selector) => selector.split(',').every((s) => /\.gjs-|\.mahl-|\[data-(gjs|mah|mj)|:root/.test(s)),
  };
}
