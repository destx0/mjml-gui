/** What a dock host is and takes, and how the editor's docks start. */
import type { Editor } from 'grapesjs';
import type { UiIconName } from '../../icons';
import type { DockSide, DockState, RailSide } from './model';
import { type DockPresetId, presetState } from './presets';

export { EDITOR_BOTTOM_DEFAULT_HEIGHT, EDITOR_LEFT_DEFAULT_WIDTH, EDITOR_RIGHT_DEFAULT_WIDTH } from './presets';

export interface PanelDef {
  id: string;
  label: string;
  icon: UiIconName;
  el: HTMLElement;
  home: DockSide;
  minSize?: number;
  order?: number;
  shortcut?: string;
  title?: string;
  /** Shows what is selected itself: selecting on the canvas doesn't lead to Design. */
  followsSelection?: boolean;
  onShow?: () => void;
  onHide?: () => void;
}

export interface RegisteredPanel extends PanelDef {
  paneEl: HTMLElement;
  badge: string | null;
  /** Nothing to show for now (no project open): off its rail until it has. */
  absent?: boolean;
}

export interface DockHostContainers {
  left: HTMLElement;
  right: HTMLElement;
  bottom: HTMLElement;
  overlayHost: HTMLElement;
}

export interface DockHostOptions {
  editor: Editor;
  containers: DockHostContainers;
  workspaceKey?: string | null;
  onRender?: (display: DockState, saved: DockState) => void;
}

export interface DockHost {
  registerPanel(def: PanelDef): () => void;
  unregisterPanel(id: string): void;
  hasPanel(id: string): boolean;
  getPanel(id: string): RegisteredPanel | undefined;
  getPanels(): RegisteredPanel[];
  getState(): DockState;
  getDisplayState(): DockState;
  captureState(): DockState;
  movePanel(panelId: string, side: DockSide, insertIndex?: number): void;
  reorderPanel(side: DockSide, panelId: string, toIndex: number): void;
  activatePanel(panelId: string): void;
  togglePanel(panelId: string): void;
  isPanelVisible(panelId: string): boolean;
  getPanelSide(panelId: string): DockSide | null;
  getActivePanel(side: DockSide): string | null;
  followsSelection(side?: DockSide): boolean;
  setSideOpen(side: DockSide, open: boolean, transient?: boolean): void;
  isSideOpen(side: DockSide): boolean;
  isAutoHidden(side: DockSide): boolean;
  setSideSize(side: DockSide, px: number, persist?: boolean): void;
  syncSideSize(side: DockSide, px: number | null, persist?: boolean): void;
  getSideSize(side: DockSide): number;
  getDefaultSize(side: DockSide): number;
  setRailSide(side: DockSide, railSide: RailSide): void;
  getRailSide(side: DockSide): RailSide;
  setBadge(panelId: string, badge: string | number | null): void;
  /** A panel's own tool, at the far end of its dock's rail while the panel is open. */
  addRailAction(btn: HTMLElement, panelId: string): void;
  applyPreset(id: DockPresetId): void;
  applyState(state: DockState, persist?: boolean): void;
  resetLayout(): void;
  setWorkspaceKey(key: string | null): void;
  getWorkspaceKey(): string | null;
  getSlotEl(side: DockSide): HTMLElement;
  getRailEl(side: DockSide): HTMLElement;
  /** Off its rail; the panel beside it takes its place, and a dock left with none closes. */
  hidePanel(panelId: string): void;
  isPanelHidden(panelId: string): boolean;
  /** A panel with nothing to show for now stays off its rail. */
  setPanelAvailable(panelId: string, on: boolean): void;
  /** The list of a dock's panels: show, hide, reorder. */
  openTabs(side: DockSide, anchor?: HTMLElement): void;
  /** Something was arranged here before (in this browser and workspace). */
  hasStoredLayout(): boolean;
  openPanelMenu(panelId: string, anchor: HTMLElement | { x: number; y: number }): void;
  onChange(fn: (display: DockState, saved: DockState) => void): () => void;
  refresh(): void;
  destroy(): void;
}

/** As the "Default" layout has it. */
export const createDefaultEditorDockState = (): DockState => presetState('editor', 'default');
