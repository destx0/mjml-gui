/**
 * Where the selected block is: `Section › Columns › Column › Text`, at the
 * bottom of the canvas. A click on a part selects it; the parts under it stay
 * there, faded, to go back down. Resting on one shows it on the canvas.
 */
import type { Component, Editor } from 'grapesjs';
import { getClientPreview } from '../clientPreview';
import { iconOf, parents } from '../contextMenu/element';
import { cmdPreview, evClientPreview } from '../core/contracts';
import { isMahActive } from '../mah/editor/state';
import { uiIcon } from '../icons';

const CSS = `
.mj-path { position: absolute; left: 12px; bottom: 1px; z-index: 7; display: flex; align-items: center; max-width: calc(100% - 24px); height: 22px; padding: 0 3px; border-radius: 6px; background: var(--mj-bg); box-shadow: 0 0 0 1px var(--mj-line), 0 2px 8px rgb(0 0 0 / .18); font: 500 11.5px/1 var(--mj-font); color: var(--mj-fg-2); }
.mj-path[hidden] { display: none; }
.mj-path-step { display: inline-flex; align-items: center; gap: 4px; flex: 0 1 auto; min-width: 22px; height: 18px; padding: 0 5px; border: 0; border-radius: 4px; background: none; color: inherit; font: inherit; cursor: pointer; }
.mj-path-step svg { flex: none; width: 12px; height: 12px; }
.mj-path-step span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 16px; }
.mj-path-step:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mj-path-step:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.mj-path-step[aria-current] { flex: none; max-width: 180px; color: var(--mj-fg); font-weight: 600; }
.mj-path-step[data-under] { opacity: .55; }
.mj-path-step[data-under]:hover { opacity: 1; }
.mj-path-sep { flex: none; color: var(--mj-fg-3); opacity: .7; }
.mj-path-sep::before { content: '›'; }
`;

/** From the outside in, and the block itself last. */
export const pathTo = (editor: Editor, cmp: Component): Component[] => [...parents(editor, cmp).reverse(), cmp];

export function mountPathBar(editor: Editor): void {
  if (typeof document === 'undefined') return;
  if (!document.head.querySelector('style[data-mj-path]')) {
    const style = document.createElement('style');
    style.setAttribute('data-mj-path', '');
    style.textContent = CSS;
    document.head.append(style);
  }
  const bar = document.createElement('nav');
  bar.className = 'mj-path';
  bar.hidden = true;
  bar.setAttribute('aria-label', 'Where the selected block is');
  /** The way down that was open last. */
  let trail: Component[] = [];
  let shown = '';
  let raf = 0;

  const hover = (c?: Component) => (editor.getModel() as unknown as { setHovered?: (c?: Component) => void }).setHovered?.(c);
  const paint = () => {
    raf = 0;
    const root = editor.getWrapper();
    const cmp = editor.getSelected();
    const on = !!cmp && cmp !== root && isMahActive(editor) && editor.getSelectedAll().length === 1 && !cmp.get('mahFrozen') && !editor.Commands.isActive(cmdPreview) && !getClientPreview(editor);
    if (on) {
      // Up from where it was: what is under it stays, while it is there.
      const last = trail[trail.length - 1];
      const deep = last?.collection ? pathTo(editor, last) : [];
      trail = deep.includes(cmp) ? deep : pathTo(editor, cmp);
    } else trail = [];
    const canvas = editor.Canvas.getElement();
    if (canvas && bar.parentElement !== canvas) canvas.append(bar);
    bar.hidden = !on;
    const says = on ? `${cmp.cid}|${trail.map((c) => `${c.cid}:${c.getName()}`).join('|')}` : '';
    if (says === shown) return;
    shown = says;
    const held = bar.contains(document.activeElement);
    bar.replaceChildren(
      ...trail.flatMap((c, i) => {
        const step = document.createElement('button');
        step.type = 'button';
        step.className = 'mj-path-step';
        const name = document.createElement('span');
        name.textContent = c.getName();
        step.innerHTML = uiIcon(iconOf(c));
        step.append(name);
        if (c === cmp) step.setAttribute('aria-current', 'true');
        else step.title = `Select ${c.getName()}`;
        step.toggleAttribute('data-under', i > trail.indexOf(cmp!));
        const pick = () => {
          hover();
          editor.select(c);
          const el = c.getEl();
          const box = el?.getBoundingClientRect();
          const win = editor.Canvas.getWindow();
          if (box && win && (box.bottom < 0 || box.top > win.innerHeight)) el!.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        };
        step.addEventListener('click', pick);
        // Its own right-click menu.
        step.addEventListener('contextmenu', () => c !== editor.getSelected() && editor.select(c), true);
        step.addEventListener('pointerenter', () => hover(c));
        step.addEventListener('pointerleave', () => hover());
        if (!i) return [step];
        const sep = document.createElement('i');
        sep.className = 'mj-path-sep';
        sep.setAttribute('aria-hidden', 'true');
        return [sep, step];
      }),
    );
    held && bar.querySelector<HTMLElement>('[aria-current]')?.focus();
  };
  const schedule = () => {
    if (!raf) raf = requestAnimationFrame(paint);
  };
  bar.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!by) return;
    e.preventDefault();
    e.stopPropagation();
    const steps = Array.from(bar.querySelectorAll('button'));
    steps[steps.indexOf(document.activeElement as HTMLButtonElement) + by]?.focus();
  });
  editor.on(`component:toggled component:add component:remove component:update canvas:frame:load ${evClientPreview} command:run:${cmdPreview} command:stop:${cmdPreview}`, schedule);
  editor.on('destroy', () => {
    raf && cancelAnimationFrame(raf);
    raf = -1;
    bar.remove();
  });
}
