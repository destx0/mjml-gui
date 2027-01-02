/**
 * Top-bar Tab Strip + Workspace Set Switcher + `+` New View Menu.
 *
 * Mounts directly inside the existing 44 px top bar (both the editor top bar
 * and `AppHeader.svelte` on full-screen pages) — never adds a second header row.
 *
 * Behavior:
 *  - Workspace switcher pill appears at the left once >1 workspace exists.
 *  - With 1 view, stays compact + clean `+` button (calling `onSingleView` so
 *    the editor's compact file crumb shows cleanly when desired).
 *  - With 2+ views, shows pinned icon-only tabs first, then unpinned tabs with
 *    kind icon, disambiguated title, hover/active `×`, middle-click close with
 *    Undo, drag-to-reorder (`dragOrder`), italic title + tooltip for unapplied
 *    code (NO status dots!), and `N more` overflow menu when tight.
 */
import { SEP, type MenuItem, pointOf, titled } from '../../core/contextMenu';
import { daemon } from '../../core/daemon';
import { el } from '../../core/dom';
import { type WarmId, warm } from '../../core/warm';
import { uiIcon } from '../../icons';
import { headerHeightItem } from '../headerHeight';
import { spacingItem } from '../spacing';
import { buildLayoutsMenuItems } from '../../layouts/LayoutsMenu';
import { dragOrder } from '../tabs/dragOrder';
import { type MenuAnchor, menu } from '../../workspace/ui/kit';
import type { ViewController, ViewDirtyInfo } from '../../workspace/views/types';
import { viewIcon } from '../../workspace/views/kinds';
import {
  WORKSPACE_COLORS,
  type View,
  type WorkspaceSet,
  displayViewLabel,
  partitionOverflow,
} from '../../workspace/views/model';
import { openWorkspaceSwitcher } from './SwitcherPanel';
import { type BarRoom, type MountedViewStrip, type ViewStripOptions, provideViewStrip } from './bridge';
import { ensureViewsCss } from './viewsCss';

/** The tabs seen so far, on any page. */
const known = new Set<string>();
/** What a tab's page is fetched as, where that isn't its own name. */
const WARM: Partial<Record<View['target']['kind'], WarmId>> = { email: 'editor', library: 'editor', checker: 'studio' };

const colorSwatch = (id: string | undefined) => WORKSPACE_COLORS.find((c) => c.id === id)?.swatch || 'var(--mj-accent)';

/**
 * Puts `node` in the middle of its bar where that leaves it `wanted` px (or all
 * there is), else beside what stands before it; never over its neighbours.
 */
export function placeInBar(node: HTMLElement, room: BarRoom | undefined, wanted: number) {
  const bar = node.parentElement?.getBoundingClientRect();
  if (!room || !bar?.width || room.right - room.left < 80) {
    ['left', 'transform', 'max-width'].forEach((p) => node.style.removeProperty(p));
    return;
  }
  const width = room.right - room.left;
  const middle = bar.left + bar.width / 2;
  const centred = 2 * Math.min(middle - room.left, room.right - middle);
  const inMiddle = centred >= Math.min(wanted, width);
  node.style.left = inMiddle ? '50%' : `${Math.round(room.left - bar.left)}px`;
  node.style.transform = inMiddle ? 'translate(-50%, -50%)' : 'translateY(-50%)';
  node.style.maxWidth = `${Math.floor(inMiddle ? centred : width)}px`;
}

/** As in the header's own rules (AppHeader.svelte). */
const PHONE = 640;

/** Settings and the projects are no tab: there, none is the one on screen. */
const elsewhere = (strip: HTMLElement, active?: View) =>
  !!strip.closest('[data-page="settings"]') || (!!strip.closest('.mjws-home') && active?.target.kind !== 'library');

export function mountViewStrip(ctrl: ViewController, opts: ViewStripOptions = {}): MountedViewStrip {
  ensureViewsCss();

  const root = el('div', {
    class: `mah-vstrip${opts.inTopbar ? ' mah-vstrip-in-topbar' : ''}`,
    'data-view-strip': '',
  });
  const wsBtn = el('button', {
    type: 'button',
    class: 'mah-vstrip-ws',
    'aria-haspopup': 'menu',
    title: 'Switch or manage workspaces',
    hidden: true,
  }) as HTMLButtonElement;
  const listEl = el('div', { class: 'mah-vstrip-list', role: 'tablist', 'aria-label': 'Open views' });
  const moreBtn = el('button', {
    type: 'button',
    class: 'mah-vstrip-btn mah-vstrip-more',
    'aria-haspopup': 'menu',
    title: 'More open tabs',
    hidden: true,
  }) as HTMLButtonElement;
  const addBtn = el('button', {
    type: 'button',
    class: 'mah-vstrip-btn mah-vstrip-add',
    'aria-haspopup': 'menu',
    'aria-label': 'New view',
    title: 'New view',
    html: uiIcon('plus'),
  }) as HTMLButtonElement;

  root.append(wsBtn, listEl, moreBtn, addBtn);

  let overflowViews: View[] = [];
  let lastMulti: boolean | null = null;

  /* ---------------- Menus ---------------- */
  const openWorkspaceMenu = (anchor: MenuAnchor) => {
    const st = ctrl.getState();
    const cur = ctrl.getActiveSet();
    const items: MenuItem[] = [
      titled('Workspaces', 'folder'),
      ...st.sets.map(
        (s): MenuItem => ({
          label: s.name,
          swatch: colorSwatch(s.color),
          checked: s.id === st.current,
          hint: `${s.views.length}`,
          run: () => void ctrl.switchWorkspace(s.id),
        }),
      ),
      SEP,
      { label: 'New workspace…', icon: 'plus', run: () => void ctrl.createWorkspace() },
      { label: 'Rename workspace…', icon: 'italic', run: () => void ctrl.renameWorkspace(cur.id) },
      {
        label: 'Workspace color',
        icon: 'palette',
        items: () =>
          WORKSPACE_COLORS.map((c) => ({
            label: c.label,
            swatch: c.swatch,
            checked: cur.color === c.id,
            run: () => ctrl.recolorWorkspace(cur.id, c.id),
          })),
      },
      {
        label: 'Default layout',
        icon: 'layout',
        items: () =>
          buildLayoutsMenuItems({
            workspaceDefault: cur.layout,
            onSetWorkspaceDefault: (layoutId) => ctrl.setWorkspaceLayout(cur.id, layoutId),
          }),
      },
      { label: 'Duplicate workspace', icon: 'duplicate', run: () => void ctrl.duplicateWorkspace(cur.id) },
      ...(st.sets.length > 1
        ? [
            SEP,
            {
              label: 'Delete workspace',
              icon: 'trash' as const,
              danger: true,
              run: () => void ctrl.deleteWorkspace(cur.id),
            },
          ]
        : []),
    ];
    menu(anchor, items);
  };

  const openNewViewMenu = (anchor: MenuAnchor) => {
    const cur = ctrl.getActiveSet();
    // <= 9 top-level items + More submenu for Send / Email checker / Layouts / Switcher.
    const items: MenuItem[] = [
      { label: 'Open email…', icon: 'mail', run: () => ctrl.openEmailPicker(addBtn) },
      { label: 'New email', icon: 'plus', run: () => void ctrl.createNewEmail() },
      { label: 'Open project…', icon: 'folder', run: () => void ctrl.openProjectFolder() },
      SEP,
      { label: 'Studio', icon: 'studio', run: () => void ctrl.openNewStudio() },
      { label: 'Library', icon: 'layers', run: () => void ctrl.openTarget({ kind: 'library' }) },
      { label: 'Compatibility', icon: 'guide', run: () => void ctrl.openTarget({ kind: 'compat', tab: 'features' }) },
      { label: 'Final Touch', icon: 'star', run: () => void ctrl.openTarget({ kind: 'final' }) },
      { label: 'PNG fixer', icon: 'tImage', run: () => void ctrl.openTarget({ kind: 'png' }) },
      { label: 'Email forensics', icon: 'inspect', run: () => void ctrl.openTarget({ kind: 'forensics' }) },
      ...(daemon() ? [{ label: 'Review', icon: 'review' as const, run: () => void ctrl.openTarget({ kind: 'review' }) }] : []),
      { label: 'Release log', icon: 'release', run: () => void ctrl.openTarget({ kind: 'releases' }) },
      SEP,
      { label: 'New workspace…', icon: 'folder', run: () => void ctrl.createWorkspace() },
      {
        label: 'More',
        icon: 'more',
        items: () => [
          { label: 'Send test', icon: 'send', run: () => void ctrl.openTarget({ kind: 'send' }) },
          { label: 'Email checker', icon: 'inspect', run: () => void ctrl.openTarget({ kind: 'checker' }) },
          SEP,
          { label: 'Workspace switcher…', icon: 'layers', run: () => openWorkspaceSwitcher() },
          {
            label: 'Layouts',
            icon: 'layout',
            items: () =>
              buildLayoutsMenuItems({
                workspaceDefault: cur.layout,
                onSetWorkspaceDefault: (layoutId) => ctrl.setWorkspaceLayout(cur.id, layoutId),
              }),
          },
          ...(ctrl.canReopen() ? [SEP, { label: 'Reopen closed tab', icon: 'undo' as const, run: () => void ctrl.reopenClosed() }] : []),
        ],
      },
    ];
    menu(anchor, items);
  };

  const openTabContextMenu = (view: View, set: WorkspaceSet, anchor: MenuAnchor) => {
    const st = ctrl.getState();
    const idx = set.views.findIndex((v) => v.id === view.id);
    const hasOthers = set.views.some((v) => v.id !== view.id && !v.pinned);
    const hasRight = set.views.some((v, i) => i > idx && !v.pinned);

    const items: MenuItem[] = [
      { label: 'Close', icon: 'close', run: () => void ctrl.close(view.id) },
      { label: 'Close others', icon: 'close', disabled: !hasOthers, run: () => void ctrl.closeOthers(view.id) },
      { label: 'Close to the right', icon: 'arrowRight', disabled: !hasRight, run: () => void ctrl.closeToRight(view.id) },
      SEP,
      { label: view.pinned ? 'Unpin tab' : 'Pin tab', icon: 'pin', checked: !!view.pinned, run: () => ctrl.togglePin(view.id) },
      { label: 'Rename tab…', icon: 'italic', run: () => void ctrl.renameTab(view.id) },
      {
        label: 'Move to workspace',
        icon: 'folder',
        items: () => [
          ...st.sets
            .filter((s) => s.id !== set.id)
            .map((s) => ({
              label: s.name,
              swatch: colorSwatch(s.color),
              run: () => void ctrl.moveToWorkspace(view.id, s.id),
            })),
          ...(st.sets.length > 1 ? [SEP] : []),
          {
            label: 'New workspace…',
            icon: 'plus',
            run: async () => {
              await ctrl.createWorkspace(undefined, view.id);
            },
          },
        ],
      },
      {
        label: 'Layout',
        icon: 'layout',
        items: () =>
          buildLayoutsMenuItems({
            workspaceDefault: set.layout,
            onSetWorkspaceDefault: (layoutId) => ctrl.setWorkspaceLayout(set.id, layoutId),
          }),
      },
      spacingItem(),
      headerHeightItem(),
    ];
    menu(anchor, items);
  };

  const openOverflowMenu = (anchor: MenuAnchor) => {
    const set = ctrl.getActiveSet();
    const items: MenuItem[] = [
      titled('More open tabs', 'layers'),
      ...overflowViews.map((v): MenuItem => {
        const dirty = ctrl.dirtyInfo(v);
        return {
          label: displayViewLabel(v, set.views),
          icon: viewIcon(v),
          checked: set.active === v.id,
          hint: dirty.dirty ? dirty.reason : v.pinned ? 'Pinned' : undefined,
          run: () => void ctrl.activate(v.id),
        };
      }),
    ];
    menu(anchor, items);
  };

  wsBtn.addEventListener('click', () => openWorkspaceMenu(wsBtn));
  addBtn.addEventListener('click', () => openNewViewMenu(addBtn));
  moreBtn.addEventListener('click', () => openOverflowMenu(moreBtn));

  /* ---------------- Overflow layout calculation ---------------- */
  const place = () => placeInBar(root, root.classList.contains('mah-vstrip-in-topbar') ? opts.room?.() : null, 560);

  const applyOverflow = () => {
    place();
    const set = ctrl.getActiveSet();
    const tabEls = Array.from(listEl.querySelectorAll<HTMLElement>(':scope > .mah-vtab'));
    if (tabEls.length <= 1) {
      overflowViews = [];
      moreBtn.hidden = true;
      tabEls.forEach((t) => (t.hidden = false));
      return;
    }

    // Unhide all briefly to measure natural widths.
    tabEls.forEach((t) => (t.hidden = false));
    // Measure available budget from the parent slot (or computed max-width when
    // absolutely centered in the editor topbar) so shrink-wrapped tab width
    // never triggers a false overflow loop.
    const parentW = root.parentElement?.clientWidth || 0;
    const maxWStr = getComputedStyle(root).maxWidth;
    const maxW = maxWStr.endsWith('px') ? parseFloat(maxWStr) : NaN;
    const budgetW =
      Number.isFinite(maxW) && maxW > 0
        ? parentW > 0
          ? Math.min(parentW, maxW)
          : maxW
        : parentW || root.clientWidth;
    if (budgetW <= 0) {
      overflowViews = [];
      moreBtn.hidden = true;
      return;
    }

    const wsW = wsBtn.hidden ? 0 : wsBtn.offsetWidth + 4;
    const addW = addBtn.offsetWidth + 4;
    const available = Math.max(80, budgetW - wsW - addW);
    const widths = tabEls.map((t) => t.offsetWidth || (t.classList.contains('mah-vtab-pinned') ? 28 : 112));
    const activeIndex = set.views.findIndex((v) => v.id === set.active);
    // A phone: the open one, as wide as there is room for (none on a page that is no tab), and the others behind a button.
    const phone = innerWidth <= PHONE;
    const here = phone && !elsewhere(root, set.views[activeIndex]) ? [activeIndex] : [];
    const { visible, overflow } = phone ? { visible: here, overflow: set.views.map((_, i) => i).filter((i) => !here.includes(i)) } : partitionOverflow(widths, available, activeIndex, 64, 2);

    const visibleSet = new Set(visible);
    tabEls.forEach((t, i) => {
      t.hidden = !visibleSet.has(i);
    });
    overflowViews = overflow.map((i) => set.views[i]).filter(Boolean);
    if (overflowViews.length > 0) {
      moreBtn.hidden = false;
      moreBtn.textContent = `${overflowViews.length} ${visible.length ? 'more' : 'open'}`;
      moreBtn.title = `${overflowViews.length} more open tab${overflowViews.length === 1 ? '' : 's'}`;
    } else {
      moreBtn.hidden = true;
    }
  };

  /* ---------------- Paint ---------------- */
  const tooltipOf = (v: View, label: string, dirty: ViewDirtyInfo) => (dirty.dirty ? `${label} — ${dirty.reason}` : v.pinned ? `${label} (Pinned)` : label);

  /** Only what the tabs say of their edits: they stay as they are (one may be dragged). */
  const paintEdits = () => {
    const { views } = ctrl.getActiveSet();
    listEl.querySelectorAll<HTMLElement>(':scope > .mah-vtab').forEach((tab) => {
      const v = views.find((x) => x.id === tab.dataset.viewId);
      if (!v) return;
      const dirty = ctrl.dirtyInfo(v);
      if (dirty.dirty) tab.dataset.dirty = 'true';
      else delete tab.dataset.dirty;
      tab.title = tooltipOf(v, displayViewLabel(v, views), dirty);
    });
  };
  const paint = () => {
    const st = ctrl.getState();
    const set = ctrl.getActiveSet();
    const multiWs = st.sets.length > 1;
    const multiTabs = set.views.length >= 2;

    if (multiTabs !== lastMulti) {
      lastMulti = multiTabs;
      opts.onMultiChange?.(multiTabs);
    }

    // Workspace switcher button shown once >1 workspace exists.
    wsBtn.hidden = !multiWs;
    if (multiWs) {
      wsBtn.style.setProperty('--mah-ws-color', colorSwatch(set.color));
      wsBtn.innerHTML = '';
      wsBtn.append(
        el('span', { class: 'mah-vstrip-ws-bar', 'aria-hidden': 'true' }),
        el('span', { class: 'mah-vstrip-ws-name' }, set.name),
        el('span', { html: uiIcon('chevron') }),
      );
      wsBtn.title = `Workspace: ${set.name} (${st.sets.length} workspaces)`;
    }

    listEl.innerHTML = '';
    if (!multiTabs) {
      // Compact single-view mode: only the workspace chip (if >1 ws) + `+` button.
      overflowViews = [];
      moreBtn.hidden = true;
      // Beside the file now: where it was put with several tabs no longer holds.
      place();
      return;
    }

    const away = elsewhere(root, set.views.find((v) => v.id === set.active));
    set.views.forEach((v) => {
      const isActive = set.active === v.id;
      const isSelected = isActive && !away;
      const label = displayViewLabel(v, set.views);
      const dirty = ctrl.dirtyInfo(v);
      const tooltip = tooltipOf(v, label, dirty);

      const tab = el('div', {
        class: `mah-vtab${v.pinned ? ' mah-vtab-pinned' : ''}`,
        role: 'tab',
        tabindex: isActive ? '0' : '-1',
        'aria-selected': String(isSelected),
        'data-st': v.id,
        'data-view-id': v.id,
        ...(dirty.dirty ? { 'data-dirty': 'true' } : {}),
        title: tooltip,
      });
      // One more: it makes room for itself. The others, and those of another page's header, are just there.
      if (known.size && !known.has(v.id)) tab.classList.add('mah-vtab-new');

      tab.append(el('span', { class: 'mah-vtab-ico', html: uiIcon(viewIcon(v)) }));
      if (!v.pinned) {
        tab.append(el('span', { class: 'mah-vtab-label' }, label));
        const closeBtn = el('button', {
          type: 'button',
          class: 'mah-vtab-close',
          // From the keyboard: Delete on the tab.
          tabindex: '-1',
          title: `Close ${label}`,
          'aria-label': `Close ${label}`,
          html: uiIcon('close'),
        });
        closeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          void ctrl.close(v.id);
        });
        tab.append(closeBtn);
      }

      tab.addEventListener('click', () => {
        // Lit from the click on; what it leads to may take a moment.
        listEl.querySelectorAll('.mah-vtab').forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
        void ctrl.activate(v.id).finally(paint);
      });
      tab.addEventListener('pointerenter', () => void warm(WARM[v.target.kind] ?? v.target.kind));
      tab.addEventListener('auxclick', (e) => {
        if (e.button === 1) {
          e.preventDefault();
          void ctrl.close(v.id);
        }
      });
      tab.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        openTabContextMenu(v, set, pointOf(e.clientX, e.clientY));
      });
      tab.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          void ctrl.activate(v.id);
        } else if (e.key === 'Delete') {
          e.preventDefault();
          void ctrl.close(v.id);
        }
      });

      listEl.append(tab);
    });

    set.views.forEach((v) => known.add(v.id));
    applyOverflow();
  };

  /** Left, Right, Home, End along the tabs in sight; Enter opens the one with the focus. */
  listEl.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity }[e.key];
    if (!step || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const tabs = Array.from(listEl.querySelectorAll<HTMLElement>(':scope > .mah-vtab:not([hidden])'));
    const from = tabs.indexOf((e.target as HTMLElement).closest<HTMLElement>('.mah-vtab')!);
    if (from < 0) return;
    e.preventDefault();
    e.stopPropagation();
    const to = Number.isFinite(step) ? (from + step + tabs.length) % tabs.length : step < 0 ? 0 : tabs.length - 1;
    tabs.forEach((t, i) => (t.tabIndex = i === to ? 0 : -1));
    tabs[to].focus();
  });

  const offDrag = dragOrder(listEl, {
    axis: 'x',
    move: (id, index) => ctrl.reorder(id, index),
  });
  const offSub = ctrl.subscribe(paint);
  const offEdits = ctrl.onEdits(paintEdits);
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => applyOverflow()) : null;
  // Observe parent container width once mounted so tab count changes never feed back into ResizeObserver.
  const observeParent = () => {
    if (!ro) return;
    ro.disconnect();
    if (root.parentElement) ro.observe(root.parentElement);
    else ro.observe(root);
    opts.around?.forEach((n) => n && ro.observe(n));
  };
  queueMicrotask(observeParent);
  paint();

  return {
    el: root,
    paint,
    destroy: () => {
      offDrag();
      offSub();
      offEdits();
      ro?.disconnect();
      root.remove();
    },
  };
}

provideViewStrip(mountViewStrip);
