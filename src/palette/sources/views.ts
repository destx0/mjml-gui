/**
 * Command Palette source for multi-view tabs & workspaces.
 * Registered via `providePlace` in `src/palette/mount.ts` — never touches `catalog.ts`.
 */
import { daemon } from '../../core/daemon';
import { type PaletteItem, type PaletteStep, providePlace } from '../../core/palette';
import { getActiveViewController } from '../../ui/views/bridge';
import { openWorkspaceSwitcher } from '../../ui/views/SwitcherPanel';
import { viewIcon } from '../../workspace/views/kinds';
import { WORKSPACE_COLORS, displayViewLabel } from '../../workspace/views/model';

export function provideViews(): () => void {
  const newViewStep = (): PaletteStep => ({
    title: 'New view',
    placeholder: 'Studio, Library, Compatibility, PNG fixer…',
    items: () => {
      const ctrl = getActiveViewController();
      if (!ctrl) return [];
      return [
        { id: 'views.new.email', title: 'Open email…', icon: 'mail', run: () => ctrl.openEmailPicker() },
        { id: 'views.new.newEmail', title: 'New email', icon: 'plus', run: () => void ctrl.createNewEmail() },
        { id: 'views.new.project', title: 'Open project…', icon: 'folder', run: () => void ctrl.openProjectFolder() },
        { id: 'views.new.studio', title: 'Studio', icon: 'studio', run: () => void ctrl.openNewStudio() },
        { id: 'views.new.library', title: 'Library', icon: 'layers', run: () => void ctrl.openTarget({ kind: 'library' }) },
        { id: 'views.new.compat', title: 'Compatibility', icon: 'guide', run: () => void ctrl.openTarget({ kind: 'compat', tab: 'features' }) },
        { id: 'views.new.final', title: 'Final Touch', icon: 'star', run: () => void ctrl.openTarget({ kind: 'final' }) },
        { id: 'views.new.png', title: 'PNG fixer', icon: 'tImage', run: () => void ctrl.openTarget({ kind: 'png' }) },
        { id: 'views.new.forensics', title: 'Email forensics', icon: 'inspect', run: () => void ctrl.openTarget({ kind: 'forensics' }) },
        ...(daemon() ? [{ id: 'views.new.review', title: 'Review', icon: 'review' as const, run: () => void ctrl.openTarget({ kind: 'review' }) }] : []),
        { id: 'views.new.releases', title: 'Release log', icon: 'release', run: () => void ctrl.openTarget({ kind: 'releases' }) },
        { id: 'views.new.send', title: 'Send test', icon: 'send', run: () => void ctrl.openTarget({ kind: 'send' }) },
        { id: 'views.new.workspace', title: 'New workspace…', icon: 'folder', run: () => void ctrl.createWorkspace() },
      ];
    },
  });

  const switchWorkspaceStep = (): PaletteStep => ({
    title: 'Switch workspace',
    placeholder: 'Find a workspace…',
    items: () => {
      const ctrl = getActiveViewController();
      if (!ctrl) return [];
      const st = ctrl.getState();
      const rows: PaletteItem[] = st.sets.map((s) => {
        const swatch = WORKSPACE_COLORS.find((c) => c.id === s.color)?.swatch;
        return {
          id: `views.ws.${s.id}`,
          title: s.name,
          detail: `${s.views.length} tab${s.views.length === 1 ? '' : 's'}`,
          swatches: swatch ? [swatch] : undefined,
          checked: s.id === st.current,
          run: () => void ctrl.switchWorkspace(s.id),
        };
      });
      rows.push({
        id: 'views.ws.create',
        title: 'New workspace…',
        icon: 'plus',
        run: () => void ctrl.createWorkspace(),
      });
      return rows;
    },
  });

  const commands = (): PaletteItem[] => {
    const ctrl = getActiveViewController();
    if (!ctrl) return [];
    const st = ctrl.getState();
    const curSet = ctrl.getActiveSet();
    const curView = ctrl.getActiveView();

    const items: PaletteItem[] = [
      {
        id: 'views.new',
        title: 'New view',
        category: 'Views',
        icon: 'plus',
        keywords: 'open tab view new studio email library',
        deep: true,
        step: newViewStep,
      },
      {
        id: 'views.switcher',
        title: 'Workspace switcher',
        category: 'Views',
        icon: 'layers',
        keywords: 'switch tab view workspace mru space tab',
        run: () => openWorkspaceSwitcher(),
      },
      {
        id: 'views.workspace.switch',
        title: 'Switch workspace',
        category: 'Workspaces',
        icon: 'folder',
        value: curSet.name,
        keywords: 'workspace set switch group',
        deep: true,
        step: switchWorkspaceStep,
      },
      {
        id: 'views.workspace.new',
        title: 'New workspace…',
        category: 'Workspaces',
        icon: 'plus',
        keywords: 'create workspace set',
        run: () => void ctrl.createWorkspace(),
      },
    ];

    if (curView) {
      items.push(
        {
          id: 'views.close',
          title: 'Close tab',
          category: 'Views',
          icon: 'close',
          detail: displayViewLabel(curView, curSet.views),
          keywords: 'close view tab',
          run: () => void ctrl.close(curView.id),
        },
        {
          id: 'views.pin',
          title: curView.pinned ? 'Unpin tab' : 'Pin tab',
          category: 'Views',
          icon: 'pin',
          checked: !!curView.pinned,
          keywords: 'pin unpin tab',
          run: () => ctrl.togglePin(curView.id),
        },
        {
          id: 'views.rename',
          title: 'Rename tab…',
          category: 'Views',
          icon: 'italic',
          keywords: 'rename label tab',
          run: () => void ctrl.renameTab(curView.id),
        },
      );
      if (curSet.views.length > 1) {
        items.push({
          id: 'views.closeOthers',
          title: 'Close other tabs',
          category: 'Views',
          icon: 'close',
          keywords: 'close others tabs',
          run: () => void ctrl.closeOthers(curView.id),
        });
      }
    }

    if (ctrl.canReopen()) {
      items.push({
        id: 'views.reopen',
        title: 'Reopen closed tab',
        category: 'Views',
        icon: 'undo',
        keywords: 'undo close reopen tab',
        run: () => void ctrl.reopenClosed(),
      });
    }

    // Open views across workspaces for direct jump from palette.
    ctrl.mru(true).forEach(({ view, set }) => {
      if (view.id === curView?.id) return;
      items.push({
        id: `views.jump.${view.id}`,
        title: displayViewLabel(view, set.views),
        category: 'Open tabs',
        detail: st.sets.length > 1 ? set.name : undefined,
        icon: viewIcon(view),
        keywords: `tab view open ${set.name}`,
        run: () => void ctrl.activate(view.id),
      });
    });

    return items;
  };

  return providePlace({
    id: 'views',
    priority: 18,
    active: () => !!getActiveViewController(),
    commands,
  });
}
