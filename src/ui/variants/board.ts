/** The names above the variants on their page. */
import type { Component, Editor } from 'grapesjs';
import { cmdPreview, evClientPreview } from '../../core/contracts';
import { uiIcon } from '../../icons';
import { ownerOf } from '../../mah/editor/componentEdit';
import { evMahState } from '../../mah/editor/state';
import { askRenameVariant } from '../../mah/editor/renameVariant';
import { askNewVariant, familyOfUse, onBoard } from '../../mah/editor/variants';
import { getClientPreview } from '../../clientPreview';
import { ofComponent } from '../../contextMenu/element';
import { setContext, titled } from '../../core/contextMenu';
import { boardUses } from './lockBoard';

const CSS = `
.mj-variants { position: fixed; z-index: 3; overflow: hidden; pointer-events: none; }
.mj-variant { position: absolute; display: flex; align-items: center; gap: 6px; height: 24px; padding: 0 3px 0 8px; border-radius: var(--ds-r-ctl, 6px); pointer-events: auto; background: var(--mj-bg-2); color: var(--mj-fg); box-shadow: 0 0 0 1px var(--mj-line-2); font: 600 12px/1 var(--mj-font-ui); white-space: nowrap; cursor: pointer; }
.mj-variant:hover, .mj-variant[data-on] { background: var(--mj-bg-3); }
.mj-variant[data-on] { box-shadow: 0 0 0 1.5px var(--mj-accent); }
.mj-variant small { font: 500 11px/1 var(--mj-font-ui); color: var(--mj-fg-3); }
.mj-variant button { display: grid; place-items: center; width: 18px; height: 18px; padding: 0; border: 0; border-radius: var(--ds-r-in, 4px); background: none; color: var(--mj-fg-2); cursor: pointer; }
.mj-variant button:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mj-variant svg { width: 12px; height: 12px; }
`;

export function mountVariantBoard(editor: Editor): void {
  if (typeof document === 'undefined') return;
  let layer: HTMLElement | undefined;
  let raf = 0;
  let gone = false;
  const drawn = new Map<Component, { el: HTMLElement; says: string }>();

  const labelOf = (use: Component) => {
    const now = familyOfUse(editor, use);
    const mine = now?.all.find((v) => v.tag === now.tag);
    if (!now || !mine) return undefined;
    const says = `${mine.label}|${mine.count}`;
    let made = drawn.get(use);
    if (!made) {
      const el = document.createElement('div');
      el.className = 'mj-variant';
      el.addEventListener('click', () => editor.select(use));
      el.addEventListener('contextmenu', () => editor.select(use), true);
      setContext(el, () => {
        const of = familyOfUse(editor, use);
        return of ? [titled(of.all.find((v) => v.tag === of.tag)?.label || of.tag, 'component', `<${of.tag}>`), ...ofComponent(editor, use)] : [];
      });
      el.addEventListener('dblclick', () => void askRenameVariant(editor, familyOfUse(editor, use)?.tag || ''));
      made = { el, says: '' };
      drawn.set(use, made);
      layer!.append(el);
    }
    if (made.says !== says) {
      made.says = says;
      const name = document.createElement('span');
      name.textContent = mine.label;
      const count = document.createElement('small');
      count.textContent = mine.count ? `${mine.count} use${mine.count === 1 ? '' : 's'}` : 'not used';
      const add = document.createElement('button');
      add.type = 'button';
      add.title = `New variant from ${mine.label}`;
      add.setAttribute('aria-label', add.title);
      add.innerHTML = uiIcon('plus');
      add.addEventListener('click', (e) => (e.stopPropagation(), void askNewVariant(editor, use)));
      made.el.title = `<${now.tag}>${mine.tag === now.root ? '' : '\nDouble-click to rename'}`;
      made.el.replaceChildren(name, count, add);
    }
    return made.el;
  };

  const paint = () => {
    raf = 0;
    if (gone) return;
    const frame = editor.Canvas?.getFrameEl?.();
    const canvas = editor.Canvas?.getElement?.();
    const uses = onBoard(editor) && frame?.isConnected && canvas && !editor.Commands.isActive(cmdPreview) && !getClientPreview(editor) && !editor.getContainer()?.hasAttribute('inert') ? boardUses(editor) : [];
    drawn.forEach(({ el }, use) => uses.includes(use) || (el.remove(), drawn.delete(use)));
    if (!uses.length) return void layer?.remove();
    if (!document.head.querySelector('style[data-mj-variants]')) {
      const style = document.createElement('style');
      style.setAttribute('data-mj-variants', '');
      style.textContent = CSS;
      document.head.append(style);
    }
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'mj-variants';
    }
    layer.isConnected || document.body.append(layer);
    const [fr, cv] = [frame!.getBoundingClientRect(), canvas!.getBoundingClientRect()];
    Object.assign(layer.style, { left: `${cv.left}px`, top: `${cv.top}px`, width: `${cv.width}px`, height: `${cv.height}px` });
    const scale = frame!.offsetWidth ? fr.width / frame!.offsetWidth : 1;
    uses.forEach((use) => {
      const el = labelOf(use);
      const box = use.getEl()?.getBoundingClientRect();
      if (!el || !box) return;
      const inner = use.getEl()!.firstElementChild?.getBoundingClientRect();
      const at = box.width || box.height ? box : inner || box;
      el.style.left = `${Math.max(4, fr.left - cv.left + at.left * scale)}px`;
      el.style.top = `${fr.top - cv.top + at.top * scale - 31}px`;
      el.toggleAttribute('data-on', editor.getSelectedAll().some((c) => c === use || ownerOf(c) === use));
    });
  };
  const soon = () => void (raf ||= requestAnimationFrame(paint));
  const watch = () => {
    editor.Canvas?.getWindow?.()?.addEventListener('scroll', soon, { passive: true });
    soon();
  };
  editor.on(`${evMahState} ${evClientPreview} component:toggled component:update component:mount canvas:update canvas:zoom undo redo update run:${cmdPreview} stop:${cmdPreview}`, soon);
  editor.on('canvas:frame:load frame:load', watch);
  editor.onReady?.(watch);
  window.addEventListener('resize', soon);
  const seen = typeof ResizeObserver === 'function' ? new ResizeObserver(soon) : undefined;
  editor.onReady?.(() => {
    const canvas = editor.Canvas?.getElement?.();
    canvas && seen?.observe(canvas);
  });
  editor.on('destroy', () => {
    gone = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', soon);
    seen?.disconnect();
    layer?.remove();
  });
}
