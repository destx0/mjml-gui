/**
 * Command Palette source for Saved Layouts (built-in presets + custom layouts).
 * Registered via `providePlace` in `src/palette/mount.ts` — never touches `catalog.ts`.
 */
import { type PaletteItem, providePlace } from '../../core/palette';
import { promptSaveCurrentLayout } from '../../layouts/LayoutsMenu';
import { applyLayoutById, downloadLayout, pickAndImportLayout } from '../../layouts/registry';
import { getActiveLayoutId, listLayouts } from '../../layouts/store';

export function provideLayouts(): () => void {
  const commands = (): PaletteItem[] => {
    const activeId = getActiveLayoutId();
    const all = listLayouts();

    const items: PaletteItem[] = all.map((layout) => ({
      id: `layout.apply.${layout.id}`,
      title: `Layout: ${layout.name}`,
      category: 'Layouts',
      detail: layout.description || (layout.builtIn ? 'Built-in layout' : 'Saved layout'),
      icon: layout.icon ?? 'layout',
      checked: activeId === layout.id,
      keywords: `layout preset workspace pane panel ${layout.name}`,
      run: () => void applyLayoutById(layout.id),
      actions: () => [
        {
          id: `layout.export.${layout.id}`,
          title: 'Export layout (.mahlayout.json)',
          icon: 'export',
          run: () => downloadLayout(layout),
        },
      ],
    }));

    items.push(
      {
        id: 'layout.save',
        title: 'Save layout…',
        category: 'Layouts',
        icon: 'plus',
        detail: 'Save current editor and Studio pane layout',
        keywords: 'save custom layout snapshot preset',
        run: () => void promptSaveCurrentLayout(),
      },
      {
        id: 'layout.import',
        title: 'Import layout…',
        category: 'Layouts',
        icon: 'import',
        detail: 'Load a .mahlayout.json file',
        keywords: 'import layout json file',
        run: () => pickAndImportLayout((l) => void applyLayoutById(l.id)),
      },
    );

    return items;
  };

  return providePlace({
    id: 'layouts',
    priority: 16,
    active: () => true,
    commands,
  });
}
