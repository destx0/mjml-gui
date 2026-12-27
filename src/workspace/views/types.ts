/**
 * Leaf interface for the multi-view & workspace controller.
 * Keeps UI components (`ViewStrip`, `AppHeader`, `SwitcherPanel`, palette
 * sources) decoupled from runtime wiring (`activate.ts`, `router.ts`, `studioPool.ts`).
 */
import type { View, ViewMode, ViewTarget, ViewsState, WorkspaceColor, WorkspaceSet } from './model';
import type { ViewsStore } from './store';

export interface ViewDirtyInfo {
  dirty: boolean;
  reason?: string;
}

export interface ViewController {
  readonly store: ViewsStore;
  getState(): ViewsState;
  getActiveSet(): WorkspaceSet;
  getActiveView(): View | null;
  subscribe(fn: (state: ViewsState) => void): () => void;
  /** `dirtyInfo` of a view may say something else now (its edits were saved or applied). */
  onEdits(fn: () => void): () => void;
  activate(viewId: string): Promise<void>;
  openTarget(target: ViewTarget, opts?: { allowDuplicate?: boolean; label?: string; activate?: boolean }): Promise<View>;
  openNewStudio(opts?: { mode?: 'input' | 'output' | 'split' }): Promise<View>;
  close(viewId: string): Promise<void>;
  closeOthers(keepViewId: string): Promise<void>;
  closeToRight(fromViewId: string): Promise<void>;
  reopenClosed(): Promise<void>;
  canReopen(): boolean;
  togglePin(viewId: string): void;
  renameTab(viewId: string): Promise<void>;
  reorder(viewId: string, toIndex: number): void;
  moveToWorkspace(viewId: string, targetSetId: string): Promise<void>;
  switchWorkspace(setId: string): Promise<void>;
  /** With `viewId`, that view is its first (else it starts on the projects). */
  createWorkspace(name?: string, viewId?: string): Promise<WorkspaceSet | null>;
  duplicateWorkspace(setId: string): Promise<WorkspaceSet | null>;
  renameWorkspace(setId: string): Promise<void>;
  recolorWorkspace(setId: string, color: WorkspaceColor | undefined): void;
  setWorkspaceLayout(setId: string, layoutId: string | undefined): void;
  deleteWorkspace(setId: string): Promise<void>;
  dirtyInfo(view: View): ViewDirtyInfo;
  openProjectFolder(): Promise<void>;
  openEmailPicker(anchor?: HTMLElement): void;
  createNewEmail(): Promise<void>;
  mru(allWorkspaces?: boolean): Array<{ view: View; set: WorkspaceSet }>;
  currentEditorMode(): ViewMode;
  setEditorMode(mode: ViewMode): void;
  isOverlayActive(): boolean;
  destroy(): void;
}
