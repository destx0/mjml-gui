/**
 * Bridges CodeDock's project side views (`Files`, `Layers`, `Search`,
 * `Changes`, `Graph`, `Outline`) into the Editor's 3-dock `DockHost` so users
 * can open any of them on Left, Right, or Bottom WITHOUT opening the Code
 * editor, while keeping the status-bar activity buttons and badges in sync.
 */
import { type UiIconName, onIconPackChange, uiIcon } from '../../icons';
import { hasAppMenu } from '../../core/contextMenu';
import type { DockHost } from './host';

export interface DockViewSpec {
  id: string;
  label: string;
  icon: string;
  el: HTMLElement;
  title?: string;
  onShow?: () => void;
}

export interface CodeViewsHost {
  mountViews(list: DockViewSpec[], activityEl: HTMLElement): void;
  setViewBadge(id: string, badge: string | number | null): void;
  getView(): string | null;
  /** On screen, in whichever dock it is (several can be at once). */
  isShown(id: string): boolean;
  setView(id: string | null): void;
  isSidebarOpen(): boolean;
  setSidebarOpen(on: boolean): void;
  destroy(): void;
}

const VIEW_ICON: Record<string, UiIconName> = {
  files: 'folder',
  layers: 'layers',
  outline: 'layers',
  search: 'search',
  changes: 'branch',
  graph: 'history',
  problems: 'alert',
};

const VIEW_ORDER: Record<string, number> = {
  files: 0,
  layers: 1,
  outline: 1,
  search: 2,
  changes: 3,
  graph: 4,
};

export function buildActivityButton(id: string, labelText: string, iconHtml: string): { btn: HTMLButtonElement; ico: HTMLElement; badge: HTMLElement } {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'mjml-dock-act';
  btn.dataset.view = id;
  btn.dataset.st = id;
  const ico = document.createElement('span');
  ico.className = 'mjml-dock-act-ico';
  ico.setAttribute('aria-hidden', 'true');
  ico.innerHTML = iconHtml;
  const label = document.createElement('span');
  label.className = 'mjml-dock-act-label';
  label.textContent = labelText;
  const badge = document.createElement('span');
  badge.className = 'mjml-dock-act-badge';
  badge.hidden = true;
  btn.append(ico, label, badge);
  return { btn, ico, badge };
}

export function createCodeViewsBridge(dockHost: DockHost): CodeViewsHost {
  let mountedIds: string[] = [];
  let lastViewId: string | null = null;
  const buttons = new Map<string, { btn: HTMLButtonElement; ico: HTMLElement; badge: HTMLElement; iconName: UiIconName; label: string; title: string }>();
  const unregisters: Array<() => void> = [];

  const syncButtons = () => {
    buttons.forEach((entry, id) => {
      const on = dockHost.isPanelVisible(id);
      entry.btn.classList.toggle('is-on', on);
      entry.btn.toggleAttribute('data-off', !on && dockHost.isPanelHidden(id));
      entry.btn.setAttribute('aria-pressed', String(on));
      entry.btn.title = on ? `Hide ${entry.label}` : entry.title;
    });
  };

  const offDock = dockHost.onChange(syncButtons);
  const offIcons = onIconPackChange(() => {
    buttons.forEach((entry) => {
      entry.ico.innerHTML = uiIcon(entry.iconName);
    });
  });

  const cleanupMounted = () => {
    unregisters.splice(0).forEach((fn) => fn());
    buttons.clear();
    mountedIds = [];
  };

  return {
    mountViews(list, activityEl) {
      cleanupMounted();
      activityEl.innerHTML = '';
      activityEl.hidden = list.length === 0;
      // What a panel of its own shows already (Graph: History) gets its button here, and no second panel.
      const own = list.filter((v) => !dockHost.hasPanel(v.id));
      mountedIds = own.map((v) => v.id);

      list.forEach((v, idx) => {
        const iconName: UiIconName = VIEW_ICON[v.id] ?? 'layers';
        const unregister = own.includes(v) && dockHost.registerPanel({
          id: v.id,
          label: v.label,
          icon: iconName,
          el: v.el,
          home: 'left',
          order: VIEW_ORDER[v.id] ?? idx,
          title: v.title || v.label,
          onShow: v.onShow,
        });
        unregister && unregisters.push(unregister);

        const { btn, ico, badge } = buildActivityButton(v.id, v.label, uiIcon(iconName));
        btn.onclick = () => {
          lastViewId = v.id;
          // Opens or hides the view in whichever dock it lives — WITHOUT forcing Code open!
          dockHost.togglePanel(v.id);
        };
        btn.oncontextmenu = (ev) => {
          if (hasAppMenu()) return;
          ev.preventDefault();
          ev.stopPropagation();
          dockHost.openPanelMenu(v.id, { x: ev.clientX, y: ev.clientY });
        };
        activityEl.appendChild(btn);
        buttons.set(v.id, { btn, ico, badge, iconName, label: v.label, title: v.title || v.label });
      });

      syncButtons();
    },

    setViewBadge(id, badge) {
      const text = badge === null || badge === 0 || badge === '' ? '' : String(badge);
      dockHost.setBadge(id, text || null);
      const entry = buttons.get(id);
      if (entry) {
        entry.badge.textContent = text;
        entry.badge.hidden = !text;
      }
    },

    getView() {
      return mountedIds.find((id) => dockHost.isPanelVisible(id)) ?? null;
    },

    isShown: (id) => dockHost.isPanelVisible(id),

    setView(id) {
      if (id === null) {
        const visible = mountedIds.find((v) => dockHost.isPanelVisible(v));
        const side = visible ? dockHost.getPanelSide(visible) : null;
        if (side) dockHost.setSideOpen(side, false);
        return;
      }
      lastViewId = id;
      dockHost.activatePanel(id);
    },

    isSidebarOpen() {
      return mountedIds.some((id) => dockHost.isPanelVisible(id));
    },

    setSidebarOpen(on) {
      if (on) {
        const target = lastViewId && mountedIds.includes(lastViewId) ? lastViewId : mountedIds[0];
        if (target) dockHost.activatePanel(target);
      } else {
        const visible = mountedIds.find((v) => dockHost.isPanelVisible(v));
        const side = visible ? dockHost.getPanelSide(visible) : null;
        if (side) dockHost.setSideOpen(side, false);
      }
    },

    destroy() {
      offDock();
      offIcons();
      cleanupMounted();
    },
  };
}
