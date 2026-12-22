/**
 * The selected component's floating toolbar, in mahMail's icon set: crisp
 * stroke icons, named buttons (tooltips + accessible names) and semantic
 * classes (`mjml-tlb-move` grabs, `mjml-tlb-delete` turns red on hover).
 *
 * The core builds each component's toolbar from `config.icons` when the
 * component is created; the icons are swapped in at plugin load and the
 * buttons are labelled when a component gets selected (idempotent).
 */
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../icons';

const mod = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '') ? '⌘' : 'Ctrl+';

type Kind = 'parent' | 'move' | 'clone' | 'delete';

const BUTTONS: Record<Kind, { title: string; cls: string; icon: string }> = {
  parent: { title: 'Select parent (Esc)', cls: 'mjml-tlb-parent', icon: uiIcon('arrowUp') },
  move: { title: 'Drag to reorder', cls: 'mjml-tlb-move', icon: uiIcon('move') },
  clone: { title: `Duplicate (${mod}D)`, cls: 'mjml-tlb-clone', icon: uiIcon('copy') },
  delete: { title: 'Delete (Del)', cls: 'mjml-tlb-delete', icon: uiIcon('trash') },
};

/** Core icon keys → mahMail icons (read by `Component.initToolbar`). */
export const TOOLBAR_ICONS = {
  arrowUp: BUTTONS.parent.icon,
  move: BUTTONS.move.icon,
  copy: BUTTONS.clone.icon,
  delete: BUTTONS.delete.icon,
};

/** Use mahMail's icons for toolbars built from now on. */
export function useToolbarIcons(editor: Editor) {
  const config = editor.getConfig() as any;
  config.icons = { ...(config.icons || {}), ...TOOLBAR_ICONS };
}

function kindOf(item: any, icons: Record<string, string>): Kind | null {
  const { command, label } = item || {};
  if (command === 'tlb-move') return 'move';
  if (command === 'tlb-clone') return 'clone';
  if (command === 'tlb-delete') return 'delete';
  if (typeof command === 'function' && (label === icons.arrowUp || /component-exit/.test(String(command)))) return 'parent';
  return null;
}

/**
 * Name and classify the default toolbar buttons of `cmp`. Custom buttons
 * are left as they are. Returns true when the toolbar changed.
 */
export function decorateToolbar(cmp: Component | undefined | null, icons: Record<string, string> = TOOLBAR_ICONS): boolean {
  const toolbar = cmp?.get?.('toolbar');
  if (!Array.isArray(toolbar)) return false;
  let changed = false;
  const next = toolbar.map((item: any) => {
    const kind = kindOf(item, icons);
    if (!kind) return item;
    const spec = BUTTONS[kind];
    const attrs = { ...(item.attributes || {}) };
    const classes = String(attrs.class || '').split(/\s+/).filter(Boolean);
    if (classes.includes(spec.cls) && attrs.title === spec.title && item.label === spec.icon) return item;
    changed = true;
    !classes.includes(spec.cls) && classes.push(spec.cls);
    return {
      ...item,
      label: spec.icon,
      attributes: { ...attrs, class: classes.join(' '), title: spec.title, 'aria-label': spec.title, role: 'button' },
    };
  });
  // Done on select: not an edit, so not an undo step.
  changed && cmp!.set('toolbar', next, { noUndo: true } as any);
  return changed;
}

export default function mountCanvasToolbar(editor: Editor) {
  useToolbarIcons(editor);
  editor.on('component:selected', (cmp: Component) => decorateToolbar(cmp));
}
