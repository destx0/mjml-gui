/**
 * Keyboard and quick-insert for .mah documents:
 *
 * - ⌥↑ / ⌥↓ move the selected block before / after its neighbour.
 * - Clicking an element in Elements inserts it after the selection (or
 *   into the selected column / box), as dropping it there would.
 * - `/` at the start of an empty paragraph: a searchable menu of the
 *   elements; the pick replaces the paragraph.
 * - `$` or `{{` while typing: the variables and tokens menu, filtered as you
 *   type; the pick replaces what was typed.
 */
import type { Component, Editor } from 'grapesjs';
import { CaretItem, CaretMenu, caretMenu } from '../../ui/caretMenu';
import { tokenMenuItems } from '../../templating/tokens';
import { T } from './convert';
import { applyBlockDefaults } from './blockDefaults';
import { MAH_BLOCK_PREFIX } from './blocks';
import { getMahState, isMahActive } from './state';
import { readAttr, setAttrs } from './attrs';
import { projectStyleClasses } from './tokens';
import { getLibraryActions } from '../../library/context';
import { projectSettings } from '../../library/projectSettings';

const live = (list: Component[]) => list.filter((c) => !c.get('mahFrozen'));

/** Move the selected block one place up (-1) or down (+1) among its siblings. */
export function moveSelected(editor: Editor, dir: -1 | 1): boolean {
  const cmp = editor.getSelected();
  const parent = cmp?.parent();
  if (!cmp || !parent || cmp.get('mahFrozen') || !isMahActive(editor)) return false;
  const siblings = live(parent.components().models);
  const i = siblings.indexOf(cmp);
  const other = siblings[i + dir];
  if (!other) return false;
  const at = other.index() + (dir > 0 ? 1 : 0);
  cmp.move(parent, { at });
  editor.select(cmp);
  (cmp.getEl?.() as HTMLElement | undefined)?.scrollIntoView?.({ block: 'nearest' });
  return true;
}

/** Where a click-inserted element goes: into a selected column/box/slot, else after the selection. */
function insertionPoint(editor: Editor): { parent: Component; at: number } | undefined {
  const wrapper = editor.getWrapper();
  if (!wrapper) return undefined;
  const sel = editor.getSelected();
  if (!sel || sel === wrapper) return { parent: wrapper, at: wrapper.components().length };
  const type = sel.get('type');
  if (type === T.col || type === T.slot || (type === T.box && !live(sel.components().models).length)) return { parent: sel, at: sel.components().length };
  let target: Component = sel;
  // A column's or a row's own content: after the row.
  while (target.parent() && target.parent()!.get('type') === T.row) target = target.parent()!;
  const parent = target.parent();
  return parent ? { parent, at: target.index() + 1 } : { parent: wrapper, at: wrapper.components().length };
}

/** Insert a block's content as a drop would; returns the first component added. */
export function insertBlock(editor: Editor, blockId: string, place = insertionPoint(editor)): Component | undefined {
  const block = (editor.Blocks as any).get(blockId);
  if (!block || !place) return undefined;
  const content = block.get('content');
  const added = place.parent.components().add(JSON.parse(JSON.stringify(content)), { at: place.at }) as unknown as Component | Component[];
  const list = Array.isArray(added) ? added : [added];
  const first = list[0];
  if (first) {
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
  const pick = names.find((n) => have.has(n));
  if (pick) setAttrs(cmp, { class: pick });
}

/** The size an image goes in at: its own width, at most the email's. */
function naturalWidth(editor: Editor, file: File): Promise<number | undefined> {
  const max = Number.parseInt(String(getMahState(editor)?.body?.find((a) => a.name === 'width')?.value ?? ''), 10) || 600;
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      // Retina pictures (more than twice the email's width) go in at half.
      const w = img.naturalWidth;
      resolve(w ? Math.min(w > max * 1.5 ? Math.round(w / 2) : w, max) : undefined);
    };
    img.onerror = () => (URL.revokeObjectURL(url), resolve(undefined));
    img.src = url;
  });
}

/** Store a dropped picture in the project; its `cid:` reference, or undefined without a project. */
async function storeImage(editor: Editor, file: File): Promise<string | undefined> {
  const add = getLibraryActions(editor)?.addAsset;
  if (!add) {
    import('../../workspace/ui/kit').then(({ toast }) => toast('Open a project to add pictures', { kind: 'error' }));
    return undefined;
  }
  const path = await add(file);
  return `cid:${path.split('/').pop()!.replace(/\.[^.]+$/, '')}`;
}

const isMahImage = (c: Component | undefined) => !!c && c.get('mahTag') === 'img' && !c.get('mahFrozen');

/** Picture files dropped on the canvas: onto an image replaces its picture, elsewhere adds image blocks. */
function loadImageDrop(editor: Editor): void {
  let overImage: Component | undefined;
  const pending = new Map<string, File>();
  editor.on('canvas:dragover', (ev: Event) => {
    const el = ev?.target as HTMLElement | null;
    const img = el?.closest?.('img');
    const cmp = img ? (img as any).__gjsv?.model : undefined;
    overImage = isMahImage(cmp) ? cmp : undefined;
  });
  editor.on('canvas:dragdata', (dt: DataTransfer | null | undefined, result: { content?: any }) => {
    if (!isMahActive(editor)) return;
    const files = Array.from(dt?.files || []).filter((f) => f.type.startsWith('image/'));
    if (!dt?.files?.length) return;
    if (!files.length) {
      result.content = '';
      return;
    }
    if (overImage && files.length === 1) {
      const target = overImage;
      result.content = '';
      storeImage(editor, files[0]).then((src) => src && setAttrs(target, { src }));
      return;
    }
    result.content = files.map((file) => {
      const key = `drop-${Math.random().toString(36).slice(2)}`;
      pending.set(key, file);
      const alt = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
      return { type: T.el, tagName: 'img', mahTag: 'img', mahAttrs: [{ name: 'src', value: '' }, { name: 'alt', value: alt }], mahDrop: key };
    });
  });
  editor.on('canvas:drop', (_dt: DataTransfer | null | undefined, added: Component | Component[]) => {
    (Array.isArray(added) ? added : [added]).forEach(async (cmp) => {
      const key = cmp?.get?.('mahDrop');
      const file = key && pending.get(key);
      if (!file) return;
      pending.delete(key);
      cmp.unset('mahDrop');
      const [src, width] = await Promise.all([storeImage(editor, file), naturalWidth(editor, file)]);
      if (!src) return cmp.remove();
      setAttrs(cmp, { src, ...(width ? { width: String(width) } : {}) });
    });
  });
}

const SLASH_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'div']);

export default function loadMahKeys(editor: Editor): void {
  loadImageDrop(editor);
  editor.on('block:drag:stop', (cmp: Component | Component[] | undefined, block: any) => {
    const id = String(block?.id || '');
    if (!cmp || !isMahActive(editor) || !id.startsWith(MAH_BLOCK_PREFIX)) return;
    applyBlockDefaults(editor, cmp, id);
    Array.isArray(cmp) || projectSettings(editor).defaults[String(cmp.get('mahTag'))] || smartDefaults(editor, cmp, id);
  });
  editor.Keymaps.add('mah:move-up', 'alt+up', () => moveSelected(editor, -1), { prevent: true } as any);
  editor.Keymaps.add('mah:move-down', 'alt+down', () => moveSelected(editor, 1), { prevent: true } as any);

  // Click an element in the Elements panel: insert it.
  if (typeof document !== 'undefined') {
    document.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement | null)?.closest?.('[data-mah-block]') as HTMLElement | null;
      if (!el || !isMahActive(editor)) return;
      insertBlock(editor, el.dataset.mahBlock!);
    });
  }

  let menu: CaretMenu | null = null;
  let cleanup: (() => void) | null = null;

  editor.on('rte:enable', (view: any) => {
    cleanup?.();
    const cmp: Component | undefined = view?.model;
    const el: HTMLElement | undefined = view?.el;
    if (!cmp || !el || !isMahActive(editor)) return;
    const doc = el.ownerDocument;
    const tag = String(cmp.get('mahTag') || '');
    /** The text the token trigger started at: replaced by the pick. */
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
          keywords: String(b.id),
          run: () => {
            const parent = cmp.parent();
            if (!parent) return;
            const at = cmp.index();
            view.disableEditing?.();
            cmp.remove();
            insertBlock(editor, b.id, { parent, at });
          },
        }));

    const openTokens = async (node: Node, offset: number, length: number) => {
      trigger = { node, offset, length };
      const at = caretPoint(editor, doc);
      if (!at) return;
      const insert = (token: string) => {
        const sel = doc.getSelection();
        if (!sel || !trigger) return;
        const range = doc.createRange();
        range.setStart(trigger.node, trigger.offset);
        const cur = sel.rangeCount ? sel.getRangeAt(0) : null;
        range.setEnd(cur?.endContainer || trigger.node, cur?.endOffset ?? trigger.offset + trigger.length);
        sel.removeAllRanges();
        sel.addRange(range);
        doc.execCommand('insertText', false, token);
        trigger = null;
      };
      const items = (await tokenMenuItems(editor, insert)).flatMap((it, i, all): CaretItem[] => {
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
        if (/\s/.test(query) && !/^\{\{/.test((node.textContent || '').slice(trigger.offset))) return closeMenu();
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
      // `$` or `{{` just typed: the token menu.
      if (node && node.nodeType === 3) {
        const text = node.textContent || '';
        const before = text.slice(0, offset);
        if (/(^|[^\\$\w])\$$/.test(before)) openTokens(node, offset - 1, 1);
        else if (/\{\{$/.test(before)) openTokens(node, offset - 2, 2);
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
    cleanup = () => {
      el.removeEventListener('input', onInput);
      el.removeEventListener('keydown', onKey, true);
      closeMenu();
      cleanup = null;
    };
  });
  editor.on('rte:disable', () => cleanup?.());
}
