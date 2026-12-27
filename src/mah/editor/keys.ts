/**
 * Keyboard and quick-insert for .mah documents:
 *
 * - Moving the selected block up or down (⌥ + arrows: see drag/).
 * - Clicking an element in Elements inserts it after the selection, or at
 *   the end of the selected box or column.
 * - `/` at the start of an empty paragraph: a searchable menu of the
 *   elements; the pick replaces the paragraph.
 * - `$` while typing: the variables menu, filtered as you
 *   type; the pick replaces what was typed.
 */
import type { Component, Editor } from 'grapesjs';
import { CaretItem, CaretMenu, caretMenu } from '../../ui/caretMenu';
import { insertVariable, variableMenuItems } from '../../templating/tokens';
import { T } from './convert';
import { applyBlockDefaults } from './blockDefaults';
import { isOuter } from './container';
import { completeImages } from './newImages';
import { fitInto } from './drag/fit';
import { takeColorAround } from './colors';
import { roomIn } from './drag/files';
import { firstAndNext, lineUp, newIn } from './lineUp';
import { blockWords } from './blockWords';
import { MAH_BLOCK_PREFIX } from './blocks';
import { isMahActive } from './state';
import { readAttr, setAttrs } from './attrs';
import { projectStyleClasses } from './tokens';
import { projectSettings } from '../../library/projectSettings';

const live = (list: Component[]) => list.filter((c) => !c.get('mahFrozen'));

/** Where a click-inserted element goes: into a selected box/column/slot (a box: into one right in the email that has something in it, else after it), else after the selection. */
function insertionPoint(editor: Editor, blockId: string): { parent: Component; at: number } | undefined {
  const wrapper = editor.getWrapper();
  if (!wrapper) return undefined;
  const sel = editor.getSelected();
  if (!sel || sel === wrapper) return { parent: wrapper, at: wrapper.components().length };
  const type = sel.get('type');
  // What the element is made of: a Cover (`bg-box`) is a box too.
  const parts = ([] as any[]).concat((editor.Blocks as any).get(blockId)?.get('content') ?? []).map((d) => d?.mahTag);
  const cover = blockId === `${MAH_BLOCK_PREFIX}bg-box`;
  const takes = !parts.includes('box') || (!cover && isOuter(sel) && live(sel.components().models).length > 0);
  if (type === T.col || type === T.slot || (type === T.box && takes)) return { parent: sel, at: sel.components().length };
  let target: Component = sel;
  // A column's or a row's own content: after the row.
  while (target.parent() && target.parent()!.get('type') === T.row) target = target.parent()!;
  // A Cover is a band: after the one this is in.
  if (cover) for (let p: Component | undefined = target; p; p = p.parent()) if (p.get('type') === T.box && isOuter(p)) target = p;
  const parent = target.parent();
  return parent ? { parent, at: target.index() + 1 } : { parent: wrapper, at: wrapper.components().length };
}

/** Insert a block's content as a drop would; returns the first component added. */
export function insertBlock(editor: Editor, blockId: string, place = insertionPoint(editor, blockId)): Component | undefined {
  const block = (editor.Blocks as any).get(blockId);
  if (!block || !place) return undefined;
  const content = block.get('content');
  const added = place.parent.components().add(JSON.parse(JSON.stringify(content)), { at: place.at }) as unknown as Component | Component[];
  const list = Array.isArray(added) ? added : [added];
  const first = list[0];
  if (first) {
    const room = roomIn(editor, place.parent);
    room && list.forEach((c) => fitInto(c, room));
    editor.trigger('block:drag:stop', (list.length > 1 ? list : first) as Component, block);
    editor.select(first);
    (first.getEl?.() as HTMLElement | undefined)?.scrollIntoView?.({ block: 'nearest' });
  }
  return first;
}

/** The caret's position on screen (the frame's coordinates turned into the app's). */
function caretPoint(editor: Editor, doc: Document): { x: number; y: number } | undefined {
  const sel = doc.getSelection();
  if (!sel || !sel.rangeCount) return undefined;
  const range = sel.getRangeAt(0).cloneRange();
  let r = range.getBoundingClientRect();
  if (!r.width && !r.height) {
    const node = range.startContainer.nodeType === 1 ? (range.startContainer as HTMLElement) : range.startContainer.parentElement;
    r = node?.getBoundingClientRect() || r;
  }
  const frame = editor.Canvas.getFrameEl();
  const fr = frame.getBoundingClientRect();
  const scale = frame.offsetWidth ? fr.width / frame.offsetWidth : 1;
  return { x: fr.left + r.left * scale, y: fr.top + r.bottom * scale };
}

/** Class names the project stylesheet might give a freshly dropped element, in order of preference. */
const SMART_CLASSES: Record<string, string[]> = {
  btn: ['btn', 'button'],
  box: ['box', 'card'],
  hr: ['divider', 'hr'],
  quote: ['quote', 'blockquote'],
};

/** A dropped element without a class takes the project's matching one (`.btn`, `.box`, `.divider`…). */
function smartDefaults(editor: Editor, cmp: Component, blockId: string): void {
  const names = SMART_CLASSES[blockId.slice(MAH_BLOCK_PREFIX.length)];
  if (!names || readAttr(cmp, 'class')) return;
  const have = new Set(projectStyleClasses(editor).map((c) => c.name));
  // Right in the email a box is a band: plain until it is given a look.
  if (blockId === `${MAH_BLOCK_PREFIX}box` && isOuter(cmp)) return;
  const pick = names.find((n) => have.has(n));
  if (pick) setAttrs(cmp, { class: pick });
}

const SLASH_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'div']);

export default function loadMahKeys(editor: Editor): void {
  // Pictures dropped on the canvas are taken by drag/. Other files: nothing to add.
  editor.on('canvas:dragdata', (dt: DataTransfer | null | undefined, result: { content?: any }) => {
    if (isMahActive(editor) && dt?.files?.length) result.content = '';
  });
  editor.on('block:drag:stop', (cmp: Component | Component[] | undefined, block: any, isNew: (c: Component) => boolean = () => true) => {
    const id = String(block?.id || '');
    if (!cmp || !isMahActive(editor) || !id.startsWith(MAH_BLOCK_PREFIX)) return;
    applyBlockDefaults(editor, cmp, id, isNew);
    completeImages(editor, ([] as Component[]).concat(cmp));
    // What came is in it: a drop into a card is told as the card.
    const added = newIn(([] as Component[]).concat(cmp), isNew);
    takeColorAround(added);
    Array.isArray(cmp) || !isNew(cmp) || projectSettings(editor).defaults[String(cmp.get('mahTag'))] || smartDefaults(editor, cmp, id);
    lineUp(added);
    firstAndNext(added);
  });

  // Click an element in the Elements panel: insert it.
  if (typeof document !== 'undefined') {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as HTMLElement | null)?.closest?.('[data-mah-block]') as HTMLElement | null;
      if (!el || !isMahActive(editor)) return;
      insertBlock(editor, el.dataset.mahBlock!);
    };
    document.addEventListener('click', onClick);
    editor.on('destroy', () => document.removeEventListener('click', onClick));
  }

  // Undoing the making of a block takes it out of the email: it can't stay selected.
  editor.on('undo redo', () => {
    const wrapper = editor.getWrapper();
    const inEmail = (c: Component | undefined): boolean => !!c && (c === wrapper || (!!c.collection?.includes(c) && inEmail(c.parent())));
    const gone = (editor.getSelectedAll() as Component[]).filter((c) => !inEmail(c));
    gone.length && editor.selectRemove(gone);
  });

  let menu: CaretMenu | null = null;
  let cleanup: (() => void) | null = null;

  editor.on('rte:enable', (view: any) => {
    cleanup?.();
    const cmp: Component | undefined = view?.model;
    const el: HTMLElement | undefined = view?.el;
    if (!cmp || !el || !isMahActive(editor)) return;
    const doc = el.ownerDocument;
    const tag = String(cmp.get('mahTag') || '');
    /** The `$` the menu opened at: replaced by the pick. */
    let trigger: { node: Node; offset: number; length: number } | null = null;

    const closeMenu = () => {
      menu?.close();
      menu = null;
      trigger = null;
    };

    const slashItems = (): CaretItem[] =>
      (editor.Blocks as any)
        .getAll()
        .filter((b: any) => String(b.id).startsWith(MAH_BLOCK_PREFIX))
        .map((b: any) => ({
          label: String(b.get('label') || b.id),
          group: String(b.get('category')?.label || b.get('category')?.get?.('label') || b.get('category') || ''),
          keywords: blockWords(b),
          run: () => {
            const parent = cmp.parent();
            if (!parent) return;
            const at = cmp.index();
            // The typed `/…` never was the paragraph's text: undo brings back what it said before.
            view.lastContent = view.getChildrenContainer().innerHTML;
            view.disableEditing?.();
            cmp.remove();
            insertBlock(editor, b.id, { parent, at });
          },
        }));

    const openVariables = async (node: Node, offset: number, length: number) => {
      trigger = { node, offset, length };
      const at = caretPoint(editor, doc);
      if (!at) return;
      const insert = (name: string) => {
        const sel = doc.getSelection();
        if (!sel || !trigger) return;
        const range = doc.createRange();
        range.setStart(trigger.node, trigger.offset);
        const cur = sel.rangeCount ? sel.getRangeAt(0) : null;
        range.setEnd(cur?.endContainer || trigger.node, cur?.endOffset ?? trigger.offset + trigger.length);
        sel.removeAllRanges();
        sel.addRange(range);
        insertVariable(doc, name);
        trigger = null;
      };
      const items = (await variableMenuItems(editor, insert)).flatMap((it, i, all): CaretItem[] => {
        if (it === 'sep' || 'heading' in it) return [];
        let group = '';
        for (let k = i; k >= 0; k--) {
          const h = all[k];
          if (h !== 'sep' && 'heading' in h) {
            group = h.heading;
            break;
          }
        }
        return [{ label: it.label, hint: it.key, mono: it.mono, group, run: it.run }];
      });
      if (!trigger) return;
      menu = caretMenu(at, items, { onClose: () => ((menu = null), (trigger = null)), empty: 'No variable matches' });
    };

    const onInput = () => {
      const sel = doc.getSelection();
      const node = sel?.anchorNode;
      const offset = sel?.anchorOffset ?? 0;
      // A trigger open: filter by what follows it, or close once the caret leaves it.
      if (menu && trigger) {
        if (node !== trigger.node || offset < trigger.offset + trigger.length) return closeMenu();
        const query = (node.textContent || '').slice(trigger.offset + trigger.length, offset);
        if (/\s/.test(query)) return closeMenu();
        return menu.filter(query.replace(/^[{$!]+/, ''));
      }
      // `/` at the start of an empty paragraph or heading.
      const all = (el.textContent || '').replace(/\u200b/g, '');
      const slash = /^\/([\w ]{0,24})$/.exec(all);
      if (slash && SLASH_TAGS.has(tag)) {
        if (!menu) {
          const at = caretPoint(editor, doc);
          if (!at) return;
          menu = caretMenu(at, slashItems(), { onClose: () => (menu = null), empty: 'No element matches' });
        }
        return menu.filter(slash[1]);
      }
      if (menu && !trigger) return closeMenu();
      // `$` just typed: the variables menu.
      if (node && node.nodeType === 3) {
        const text = node.textContent || '';
        const before = text.slice(0, offset);
        if (/(^|[^\\$\w])\$$/.test(before)) openVariables(node, offset - 1, 1);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (menu?.key(e)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    el.addEventListener('input', onInput);
    el.addEventListener('keydown', onKey, true);
    /** Done writing: the text stays selected, for the canvas shortcuts. From its toolbar too. */
    const onEscape = (e: KeyboardEvent) => {
      const from = e.target as HTMLElement;
      // An open menu or colour popover goes first.
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || menu || document.querySelector('.mahrt-pop')) return;
      if (from.ownerDocument === document && from !== document.body && !from.closest('.gjs-rte-toolbar')) return;
      e.preventDefault();
      e.stopPropagation();
      view.disableEditing?.();
    };
    const wins = [window, doc.defaultView].filter(Boolean) as Window[];
    wins.forEach((w) => w.addEventListener('keydown', onEscape as EventListener, true));
    cleanup = () => {
      wins.forEach((w) => w.removeEventListener('keydown', onEscape as EventListener, true));
      el.removeEventListener('input', onInput);
      el.removeEventListener('keydown', onKey, true);
      closeMenu();
      cleanup = null;
    };
  });
  editor.on('rte:disable', () => cleanup?.());
}
