/**
 * Built-in saved layout presets.
 *
 * Built-in layouts cannot be overwritten or deleted — saving over a built-in
 * name creates a custom copy instead.
 */
import { openSide } from '../ui/dock/model';
import { presetState } from '../ui/dock/presets';
import { createDefaultEditorDockState } from '../ui/dock/types';
import type { Layout } from './model';

export type BuiltInLayoutId = 'default' | 'focus' | 'code-first' | 'design-preview' | 'review';

export const BUILT_IN_LAYOUTS: readonly Layout[] = [
  {
    v: 1,
    id: 'default',
    name: 'Default',
    builtIn: true,
    icon: 'panelLeft',
    description: 'Canvas with Design panel on the right; Studio side by side',
    editor: {
      mode: 'canvas',
      leftOpen: false,
      rightOpen: true,
      rightWidth: 312,
      rightTab: 'design',
      dock: createDefaultEditorDockState(),
    },
    studio: {
      view: 'both',
      mode: 'input',
      drawerOpen: true,
      drawerView: 'files',
      drawerWidth: 236,
      drawerRail: 'left',
      leftWidth: 560,
      rightOpen: true,
      clientsPlace: 'float',
      inspectorOpen: false,
      dock: presetState('studio', 'default'),
    },
    placement: { clientsPlace: 'float', drawerRail: 'left' },
  },
  {
    v: 1,
    id: 'focus',
    name: 'Focus',
    builtIn: true,
    icon: 'fullscreen',
    description: 'Canvas or preview alone, keeping the status bar',
    editor: {
      mode: 'canvas',
      leftOpen: false,
      rightOpen: false,
      dock: presetState('editor', 'zen'),
    },
    studio: {
      view: 'canvas',
      mode: 'input',
      drawerOpen: false,
      rightOpen: false,
      clientsPlace: 'float',
      inspectorOpen: false,
      dock: presetState('studio', 'zen'),
    },
    placement: { clientsPlace: 'float', drawerRail: 'left' },
  },
  {
    v: 1,
    id: 'code-first',
    name: 'Code first',
    builtIn: true,
    icon: 'code',
    description: 'Code mode with Files sidebar; full code in Studio',
    editor: {
      mode: 'code',
      leftOpen: true,
      leftWidth: 520,
      rightOpen: false,
      dock: presetState('editor', 'code'),
    },
    studio: {
      view: 'code',
      mode: 'input',
      drawerOpen: true,
      drawerView: 'files',
      drawerWidth: 248,
      drawerRail: 'left',
      rightOpen: false,
      clientsPlace: 'float',
      inspectorOpen: false,
      dock: presetState('studio', 'code'),
    },
    placement: { clientsPlace: 'float', drawerRail: 'left' },
  },
  {
    v: 1,
    id: 'design-preview',
    name: 'Design and preview',
    builtIn: true,
    icon: 'style',
    description: 'Design panel and canvas; Studio preview with docked inboxes',
    editor: {
      mode: 'canvas',
      leftOpen: false,
      rightOpen: true,
      rightWidth: 340,
      rightTab: 'design',
      dock: presetState('editor', 'design'),
    },
    studio: {
      view: 'both',
      mode: 'input',
      drawerOpen: false,
      leftWidth: 460,
      rightOpen: true,
      clientsPlace: 'right',
      clientsWidth: 264,
      inspectorOpen: false,
      dock: presetState('studio', 'design'),
    },
    placement: { clientsPlace: 'right', drawerRail: 'left' },
  },
  {
    v: 1,
    id: 'review',
    name: 'Review',
    builtIn: true,
    icon: 'compare',
    description: 'Preview with History; Studio split code and Changes',
    editor: {
      mode: 'preview',
      leftOpen: false,
      rightOpen: true,
      rightWidth: 300,
      rightTab: 'history',
      dock: openSide(presetState('editor', 'review'), 'right'),
    },
    studio: {
      view: 'both',
      mode: 'split',
      drawerOpen: true,
      drawerView: 'changes',
      drawerWidth: 260,
      drawerRail: 'left',
      splitWidth: 760,
      rightOpen: true,
      clientsPlace: 'right',
      clientsWidth: 264,
      inspectorOpen: false,
      dock: presetState('studio', 'review'),
    },
    placement: { clientsPlace: 'right', drawerRail: 'left' },
  },
];

export const BUILT_IN_IDS = new Set<string>(BUILT_IN_LAYOUTS.map((l) => l.id));
export const isBuiltInLayout = (id: string): boolean => BUILT_IN_IDS.has(id);
export const getBuiltInLayout = (id: string): Layout | undefined => BUILT_IN_LAYOUTS.find((l) => l.id === id);
