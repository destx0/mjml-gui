/** Ready-made layouts for the editor and Studio, by what one is doing. */
import type { UiIconName } from '../../icons';
import { type DockSpec, type DockState, createDockState } from './model';
import type { DockSurface } from './store';

export type DockPresetId = 'default' | 'code' | 'design' | 'review' | 'blender' | 'zen';
export interface DockPreset {
  id: DockPresetId;
  label: string;
  icon: UiIconName;
  title: string;
}
export const DOCK_PRESETS: readonly DockPreset[] = [
  { id: 'default', label: 'Default', icon: 'panelLeft', title: 'Properties on the right, every other panel one click away' },
  { id: 'code', label: 'Code focus', icon: 'code', title: 'Wide files and problems, the rest folded away' },
  { id: 'design', label: 'Design focus', icon: 'style', title: 'Properties and elements, files folded away' },
  { id: 'review', label: 'Review', icon: 'compare', title: 'Changes beside the email, problems under it' },
  { id: 'blender', label: 'Blender', icon: 'grid', title: 'Outliner left, Properties right with inner rail, and bottom panel open' },
  { id: 'zen', label: 'Focus / Zen', icon: 'fullscreen', title: 'The email alone; every panel one click away' },
];

/** The panels each surface has. */
export const DOCK_PANELS: Record<DockSurface, readonly string[]> = {
  editor: ['files', 'layers', 'search', 'changes', 'design', 'elements', 'data', 'classes', 'history', 'inspector', 'problems'],
  studio: ['files', 'outline', 'search', 'changes', 'graph', 'clients', 'tools', 'inspector', 'problems'],
};

export const EDITOR_RIGHT_DEFAULT_WIDTH = 312;
export const EDITOR_LEFT_DEFAULT_WIDTH = 280;
export const EDITOR_BOTTOM_DEFAULT_HEIGHT = 240;

/** Without the graph of versions: in the editor that is History (`PANEL_ALIASES`). */
const EDITOR_LEFT = ['files', 'layers', 'search', 'changes'];
const EDITOR_RIGHT = ['design', 'elements', 'history', 'data', 'classes'];
const STUDIO_LEFT = ['files', 'outline', 'search', 'changes', 'graph'];
const EDITOR_BOTTOM = ['inspector', 'problems'];

const SPECS: Record<DockSurface, Record<DockPresetId, DockSpec>> = {
  editor: {
    // How the editor starts, too, and what Reset goes back to.
    default: {
      left: { size: EDITOR_LEFT_DEFAULT_WIDTH, open: false, railSide: 'left', groups: [EDITOR_LEFT] },
      right: { size: EDITOR_RIGHT_DEFAULT_WIDTH, open: true, railSide: 'right', groups: [EDITOR_RIGHT] },
      bottom: { size: EDITOR_BOTTOM_DEFAULT_HEIGHT, open: false, railSide: 'top', groups: [EDITOR_BOTTOM] },
    },
    code: { left: { size: 320, groups: [EDITOR_LEFT] }, right: { groups: [EDITOR_RIGHT], open: false }, bottom: { size: 200, groups: [['problems', 'inspector']] } },
    design: { left: { groups: [EDITOR_LEFT], open: false }, right: { size: 340, groups: [['design', 'data', 'classes', 'history'], 'elements'] }, bottom: { groups: [EDITOR_BOTTOM], open: false } },
    review: { left: { size: 320, groups: [['changes', 'files', 'layers', 'search']] }, right: { groups: [['history', 'design', 'elements', 'data', 'classes']], open: false }, bottom: { size: 220, groups: [['problems', 'inspector']] } },
    blender: { left: { size: 240, open: true, railSide: 'left', groups: [['layers', 'files', 'search', 'changes']] }, right: { size: 312, open: true, railSide: 'left', groups: [EDITOR_RIGHT] }, bottom: { size: 200, open: true, railSide: 'top', groups: [EDITOR_BOTTOM] } },
    zen: { left: { groups: [EDITOR_LEFT], open: false }, right: { groups: [EDITOR_RIGHT], open: false }, bottom: { groups: [EDITOR_BOTTOM], open: false } },
  },
  studio: {
    default: { left: { size: 236, groups: [STUDIO_LEFT] }, right: { size: 264, groups: ['clients', 'tools'] }, bottom: { size: 320, groups: [EDITOR_BOTTOM], open: false } },
    code: { left: { size: 280, groups: [STUDIO_LEFT] }, right: { size: 264, groups: ['clients', 'tools'], open: false }, bottom: { size: 200, groups: [['problems', 'inspector']] } },
    design: { left: { groups: [STUDIO_LEFT], open: false }, right: { size: 280, groups: ['clients', 'tools'] }, bottom: { size: 320, groups: [EDITOR_BOTTOM] } },
    review: { left: { size: 280, groups: [['changes', 'graph', 'files', 'outline', 'search']] }, right: { size: 264, groups: [['clients', 'tools']] }, bottom: { size: 220, groups: [['problems', 'inspector']] } },
    blender: { left: { size: 236, open: true, railSide: 'left', groups: [['outline', 'files', 'search', 'changes', 'graph']] }, right: { size: 264, open: true, railSide: 'left', groups: ['clients', 'tools'] }, bottom: { size: 220, open: true, railSide: 'top', groups: [EDITOR_BOTTOM] } },
    zen: { left: { groups: [STUDIO_LEFT], open: false }, right: { groups: ['clients', 'tools'], open: false }, bottom: { groups: [EDITOR_BOTTOM], open: false } },
  },
};

export const presetSpec = (surface: DockSurface, id: DockPresetId): DockSpec => SPECS[surface][id];
export const presetState = (surface: DockSurface, id: DockPresetId = 'default'): DockState => createDockState(presetSpec(surface, id));
