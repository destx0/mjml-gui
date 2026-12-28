/**
 * Layouts menu items & interactive prompts (apply, save, overwrite, rename,
 * delete with Undo, set as workspace default, export, import).
 * Uses mahMail's existing `menu()`, `prompt()`, `toast()`, `undoToast()`.
 */
import { SEP, type MenuItem, titled } from '../core/contextMenu';
import { spacingItem } from '../ui/spacing';
import { type MenuAnchor, menu, prompt, toast, undoToast } from '../workspace/ui/kit';
import { isBuiltInLayout } from './builtIn';
import type { Layout } from './model';
import { applyLayoutById, captureCurrentLayout, downloadLayout, pickAndImportLayout } from './registry';
import {
  deleteCustomLayout,
  getActiveLayoutId,
  listCustomLayouts,
  listLayouts,
  renameCustomLayout,
  restoreCustomLayout,
  saveCustomLayout,
} from './store';

export interface LayoutsMenuContext {
  /** Optional: current workspace default layout id + setter. */
  workspaceDefault?: string;
  onSetWorkspaceDefault?: (layoutId: string | undefined) => void;
}

export async function promptSaveCurrentLayout(): Promise<Layout | null> {
  const name = await prompt('Save current layout', {
    label: 'Layout name',
    placeholder: 'e.g. Wide review, Morning focus',
    ok: 'Save layout',
  });
  if (!name) return null;
  const payload = captureCurrentLayout();
  const { layout, createdCopy } = saveCustomLayout(name, payload);
  toast(
    createdCopy
      ? `Saved as “${layout.name}” (built-in presets stay unchanged)`
      : `Saved layout “${layout.name}”`,
    { kind: 'done' },
  );
  return layout;
}

function customLayoutActions(layout: Layout, ctx: LayoutsMenuContext): MenuItem[] {
  const items: MenuItem[] = [
    { label: 'Apply', icon: 'check', run: () => void applyLayoutById(layout.id) },
    {
      label: 'Overwrite with current',
      icon: 'refresh',
      run: () => {
        const payload = captureCurrentLayout();
        saveCustomLayout(layout.name, payload, { overwriteId: layout.id });
        toast(`Updated layout “${layout.name}”`, { kind: 'done' });
      },
    },
    {
      label: 'Rename…',
      icon: 'italic',
      run: async () => {
        const next = await prompt('Rename layout', { value: layout.name, label: 'Name', ok: 'Rename' });
        if (!next) return;
        const renamed = renameCustomLayout(layout.id, next);
        if (renamed) toast(`Renamed layout to “${renamed.name}”`, { kind: 'done' });
      },
    },
  ];
  if (ctx.onSetWorkspaceDefault) {
    const isDef = ctx.workspaceDefault === layout.id;
    items.push({
      label: isDef ? 'Clear workspace default' : 'Set as workspace default',
      icon: 'pin',
      checked: isDef,
      run: () => {
        ctx.onSetWorkspaceDefault?.(isDef ? undefined : layout.id);
        toast(isDef ? 'Cleared workspace default layout' : `Workspace default: ${layout.name}`, { kind: 'done' });
      },
    });
  }
  items.push(
    { label: 'Export (.mahlayout.json)', icon: 'export', run: () => downloadLayout(layout) },
    SEP,
    {
      label: 'Delete',
      icon: 'trash',
      danger: true,
      run: () => {
        const snap = deleteCustomLayout(layout.id);
        if (!snap) return;
        if (ctx.workspaceDefault === layout.id) ctx.onSetWorkspaceDefault?.(undefined);
        undoToast(`Deleted layout “${layout.name}”`, () => restoreCustomLayout(snap));
      },
    },
  );
  return items;
}

/** Build menu items for the Layouts popover / submenu. */
export function buildLayoutsMenuItems(ctx: LayoutsMenuContext = {}): MenuItem[] {
  const activeId = getActiveLayoutId();
  const all = listLayouts();
  const builtIns = all.filter((l) => isBuiltInLayout(l.id));
  const custom = listCustomLayouts();

  const items: MenuItem[] = [
    titled('Layouts', 'layout'),
    ...builtIns.map(
      (l): MenuItem => ({
        label: l.name,
        icon: l.icon ?? 'layout',
        checked: activeId === l.id,
        hint: ctx.workspaceDefault === l.id ? 'Default' : undefined,
        run: () => void applyLayoutById(l.id),
      }),
    ),
  ];

  if (custom.length) {
    items.push(SEP, { label: 'Saved layouts', heading: true });
    custom.forEach((l) => {
      items.push({
        label: l.name,
        icon: 'layout',
        checked: activeId === l.id,
        hint: ctx.workspaceDefault === l.id ? 'Default' : undefined,
        run: () => void applyLayoutById(l.id),
        items: () => customLayoutActions(l, ctx),
      });
    });
  }

  items.push(
    SEP,
    spacingItem(),
    SEP,
    { label: 'Save current layout…', icon: 'plus', run: () => void promptSaveCurrentLayout() },
    { label: 'Import layout…', icon: 'import', run: () => pickAndImportLayout((l) => void applyLayoutById(l.id)) },
  );

  if (ctx.onSetWorkspaceDefault) {
    items.push({
      label: 'Workspace default',
      icon: 'pin',
      items: () => [
        {
          label: 'None',
          checked: !ctx.workspaceDefault,
          run: () => {
            ctx.onSetWorkspaceDefault?.(undefined);
            toast('Cleared workspace default layout', { kind: 'done' });
          },
        },
        SEP,
        ...all.map(
          (l): MenuItem => ({
            label: l.name,
            icon: l.icon ?? 'layout',
            checked: ctx.workspaceDefault === l.id,
            run: () => {
              ctx.onSetWorkspaceDefault?.(l.id);
              toast(`Workspace default: ${l.name}`, { kind: 'done' });
            },
          }),
        ),
      ],
    });
  }

  return items;
}

export function openLayoutsMenu(anchor: MenuAnchor, ctx: LayoutsMenuContext = {}): void {
  menu(anchor, buildLayoutsMenuItems(ctx));
}
