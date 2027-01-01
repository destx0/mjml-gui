/** The editor's docks as the rest of the app sees them: light, so a page can ask whether they're there. */
import type { Editor } from 'grapesjs';
import type { UiIconName } from '../icons';
import type { DockSide } from './dock/model';
import type { DockHost, PanelDef } from './dock/types';

export interface RightTabOptions {
  onHide?: () => void;
  /** Display order in the panel strip (Design=0, Elements=1, History=2, Data=3, Inspector=4, Classes=5). */
  order?: number;
  /** Shows what is selected itself: selecting on the canvas doesn't lead to Design. */
  followsSelection?: boolean;
  /** Optional icon override for the Blender rail. */
  icon?: UiIconName;
  /** Optional default dock side override. */
  home?: DockSide;
}

export interface Shell {
  left: HTMLElement;
  right: HTMLElement;
  bottom: HTMLElement;
  /** Unified 3-dock host (Left, Right, Bottom + 4-edge Blender icon rails). */
  dockHost: DockHost;
  /** Register any movable panel directly into the 3-dock workbench. */
  registerPanel(def: PanelDef): () => void;
  /** Whether a registered panel is currently visible in any dock. */
  isPanelVisible(id: string): boolean;
  /** The left panel's code body: the code view mounts here. */
  codeHost: HTMLElement;
  /** The dockable Problems panel host (default home: bottom dock). */
  problemsHost: HTMLElement;
  /** Show or hide the code sidebar (runs the code view command). */
  setCodeOpen(open: boolean): void;
  /** Called by the code view as it opens and closes. */
  showCode(open: boolean): void;
  /** Put the code view's tabs and actions in a row at the top of the code pane. */
  mountCodeToolbar(el: HTMLElement): void;
  /** Code over the whole editor below the top bar. */
  setCodeFullscreen(on: boolean): void;
  /**
   * The full-width bottom bar, split along the panes above it.
   */
  status: { el: HTMLElement; left: HTMLElement; views: HTMLElement; code: HTMLElement; canvas: HTMLElement; lenses: HTMLElement };
  isCodeOpen(): boolean;
  /** How wide the code pane is, remembered; `null`: as it comes. */
  setCodeWidth(px: number | null): void;
  /** On a laptop, with the code open: the right dock out of its way until it closes. */
  fitBesideCode(): void;
  /** Show or hide the right dock. */
  setRightOpen(open: boolean): void;
  isRightOpen(): boolean;
  /** Show or hide the bottom dock. */
  setBottomOpen(open: boolean): void;
  isBottomOpen(): boolean;
  /** Activate a panel by id (opens whichever dock currently hosts it). */
  setRightTab(id: string): void;
  /** Put the cursor in the Design panel's search. */
  searchDesign(): void;
  getRightTab(): string;
  /** Backwards-compatible wrapper over `registerPanel` for Design/Elements/History/Data/Classes/Inspector/plugins. */
  addRightTab(id: string, label: string, panel: HTMLElement, onShow?: () => void, opts?: RightTabOptions): void;
  /** A panel's own tool on its dock's rail (the Inspector's element picker). */
  addRightAction(button: HTMLElement): void;
}

const shells = new WeakMap<Editor, Shell>();
/** The mounted shell (left/right/bottom docks), for modules that add to it. */
export const getShell = (editor: Editor) => shells.get(editor);
export const setShell = (editor: Editor, shell: Shell | null) => void (shell ? shells.set(editor, shell) : shells.delete(editor));
export const evShellReady = 'mjml:shell:ready';
