/**
 * Saved Layouts schema (`v: 1`), validation, viewport width clamping (keeping
 * canvas >= 320 px), and JSON export/import helpers.
 */
import type { UiIconName } from '../icons';
import { CENTER_MIN, RAIL_SIDES, type DockState, type RailSide, normalizeDock } from '../ui/dock/model';
import { DOCK_PANELS } from '../ui/dock/presets';
import { parseLayout } from '../ui/dock/store';

export type EditorViewMode = 'canvas' | 'code' | 'preview';
export type StudioViewMode = 'both' | 'code' | 'canvas';
export type StudioCodeMode = 'input' | 'output' | 'split';

export interface EditorLayoutSnapshot {
  mode?: EditorViewMode;
  leftOpen: boolean;
  leftWidth?: number;
  rightOpen: boolean;
  rightWidth?: number;
  rightTab?: string;
  dock?: DockState;
}

export interface StudioLayoutSnapshot {
  view?: StudioViewMode;
  mode?: StudioCodeMode;
  drawerOpen: boolean;
  drawerView?: string;
  drawerWidth?: number;
  drawerRail?: RailSide;
  leftWidth?: number;
  splitWidth?: number;
  rightOpen: boolean;
  clientsPlace?: 'float' | 'right';
  clientsWidth?: number;
  inspectorOpen?: boolean;
  inspectorHeight?: number;
  dock?: DockState;
}

export interface LayoutTabsSnapshot {
  editorRightOrder?: string[];
  studioDrawerOrder?: string[];
}

export interface LayoutPlacementSnapshot {
  clientsPlace?: 'float' | 'right';
  drawerRail?: RailSide;
}

export interface Layout {
  v: 1;
  id: string;
  name: string;
  builtIn?: boolean;
  description?: string;
  icon?: UiIconName;
  editor?: EditorLayoutSnapshot;
  studio?: StudioLayoutSnapshot;
  tabs?: LayoutTabsSnapshot;
  placement?: LayoutPlacementSnapshot;
}

export type LayoutPayload = Omit<Layout, 'v' | 'id' | 'name' | 'builtIn'>;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const finiteNum = (v: unknown, lo: number, hi: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(hi, Math.max(lo, v))) : undefined;
const optStr = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const strArr = (v: unknown): string[] | undefined =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length > 0) : undefined;

const EDITOR_MODES = new Set<string>(['canvas', 'code', 'preview']);
const STUDIO_VIEWS = new Set<string>(['both', 'code', 'canvas']);
const STUDIO_MODES = new Set<string>(['input', 'output', 'split']);

function parseEditorSnapshot(raw: unknown): EditorLayoutSnapshot | undefined {
  if (!isObj(raw)) return undefined;
  const dock = raw.dock ? parseLayout(raw.dock) ?? undefined : undefined;
  return {
    ...(typeof raw.mode === 'string' && EDITOR_MODES.has(raw.mode) ? { mode: raw.mode as EditorViewMode } : {}),
    leftOpen: raw.leftOpen === true,
    ...(finiteNum(raw.leftWidth, 240, 1200) !== undefined ? { leftWidth: finiteNum(raw.leftWidth, 240, 1200) } : {}),
    rightOpen: raw.rightOpen !== false,
    ...(finiteNum(raw.rightWidth, 200, 720) !== undefined ? { rightWidth: finiteNum(raw.rightWidth, 200, 720) } : {}),
    ...(optStr(raw.rightTab) ? { rightTab: optStr(raw.rightTab) } : {}),
    ...(dock ? { dock } : {}),
  };
}

function parseStudioSnapshot(raw: unknown): StudioLayoutSnapshot | undefined {
  if (!isObj(raw)) return undefined;
  const dock = raw.dock ? parseLayout(raw.dock) ?? undefined : undefined;
  const drawerRail = RAIL_SIDES.includes(raw.drawerRail as RailSide) ? (raw.drawerRail as RailSide) : undefined;
  const clientsPlace = raw.clientsPlace === 'right' ? 'right' : raw.clientsPlace === 'float' ? 'float' : undefined;
  return {
    ...(typeof raw.view === 'string' && STUDIO_VIEWS.has(raw.view) ? { view: raw.view as StudioViewMode } : {}),
    ...(typeof raw.mode === 'string' && STUDIO_MODES.has(raw.mode) ? { mode: raw.mode as StudioCodeMode } : {}),
    drawerOpen: raw.drawerOpen !== false,
    ...(optStr(raw.drawerView) ? { drawerView: optStr(raw.drawerView) } : {}),
    ...(finiteNum(raw.drawerWidth, 160, 520) !== undefined ? { drawerWidth: finiteNum(raw.drawerWidth, 160, 520) } : {}),
    ...(drawerRail ? { drawerRail } : {}),
    ...(finiteNum(raw.leftWidth, 320, 1400) !== undefined ? { leftWidth: finiteNum(raw.leftWidth, 320, 1400) } : {}),
    ...(finiteNum(raw.splitWidth, 480, 1800) !== undefined ? { splitWidth: finiteNum(raw.splitWidth, 480, 1800) } : {}),
    rightOpen: raw.rightOpen !== false,
    ...(clientsPlace ? { clientsPlace } : {}),
    ...(finiteNum(raw.clientsWidth, 220, 420) !== undefined ? { clientsWidth: finiteNum(raw.clientsWidth, 220, 420) } : {}),
    ...(typeof raw.inspectorOpen === 'boolean' ? { inspectorOpen: raw.inspectorOpen } : {}),
    ...(finiteNum(raw.inspectorHeight, 160, 1200) !== undefined ? { inspectorHeight: finiteNum(raw.inspectorHeight, 160, 1200) } : {}),
    ...(dock ? { dock } : {}),
  };
}

/** Validate a raw parsed JSON value as a `Layout` (null if malformed or wrong schema version). */
export function validateLayout(raw: unknown): Layout | null {
  if (!isObj(raw)) return null;
  if (raw.v !== 1) return null;
  const id = optStr(raw.id);
  const name = optStr(raw.name);
  if (!id || !name) return null;
  const editor = parseEditorSnapshot(raw.editor);
  const studio = parseStudioSnapshot(raw.studio);
  if (!editor && !studio) return null;

  let tabs: LayoutTabsSnapshot | undefined;
  if (isObj(raw.tabs)) {
    const editorRightOrder = strArr(raw.tabs.editorRightOrder);
    const studioDrawerOrder = strArr(raw.tabs.studioDrawerOrder);
    if (editorRightOrder?.length || studioDrawerOrder?.length) {
      tabs = {
        ...(editorRightOrder?.length ? { editorRightOrder } : {}),
        ...(studioDrawerOrder?.length ? { studioDrawerOrder } : {}),
      };
    }
  }

  let placement: LayoutPlacementSnapshot | undefined;
  if (isObj(raw.placement)) {
    const clientsPlace = raw.placement.clientsPlace === 'right' ? 'right' : raw.placement.clientsPlace === 'float' ? 'float' : undefined;
    const drawerRail = RAIL_SIDES.includes(raw.placement.drawerRail as RailSide) ? (raw.placement.drawerRail as RailSide) : undefined;
    if (clientsPlace || drawerRail) {
      placement = { ...(clientsPlace ? { clientsPlace } : {}), ...(drawerRail ? { drawerRail } : {}) };
    }
  }

  return {
    v: 1,
    id,
    name: name.slice(0, 64),
    ...(raw.builtIn === true ? { builtIn: true } : {}),
    ...(optStr(raw.description) ? { description: optStr(raw.description) } : {}),
    ...(optStr(raw.icon) ? { icon: optStr(raw.icon) as UiIconName } : {}),
    ...(editor ? { editor } : {}),
    ...(studio ? { studio } : {}),
    ...(tabs ? { tabs } : {}),
    ...(placement ? { placement } : {}),
  };
}

/**
 * Clamp editor & studio side-panel widths against `viewportWidth` so the
 * center canvas / preview always keeps at least `CENTER_MIN` (320 px).
 */
export function clampLayoutWidths(layout: Layout, viewportWidth: number): Layout {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return layout;
  const maxSideTotal = Math.max(0, viewportWidth - CENTER_MIN);

  let editor = layout.editor;
  if (editor) {
    let leftOpen = editor.leftOpen;
    let rightOpen = editor.rightOpen;
    let leftWidth = editor.leftWidth ?? 420;
    let rightWidth = editor.rightWidth ?? 284;

    if (leftOpen && rightOpen && leftWidth + rightWidth > maxSideTotal) {
      const minL = 320;
      const minR = 220;
      const over = leftWidth + rightWidth - maxSideTotal;
      const spareL = Math.max(0, leftWidth - minL);
      const spareR = Math.max(0, rightWidth - minR);
      const totalSpare = spareL + spareR;
      if (totalSpare >= over && totalSpare > 0) {
        const ratio = over / totalSpare;
        leftWidth = Math.max(minL, Math.floor(leftWidth - spareL * ratio));
        rightWidth = Math.max(minR, Math.floor(rightWidth - spareR * ratio));
      } else {
        // Not enough room for both panels + 320px canvas: close right panel first, then clamp left.
        rightOpen = false;
        leftWidth = Math.max(minL, Math.min(leftWidth, maxSideTotal));
        if (leftWidth > maxSideTotal) leftOpen = false;
      }
    } else if (leftOpen && leftWidth > maxSideTotal) {
      leftWidth = Math.max(240, maxSideTotal);
      if (maxSideTotal < 240) leftOpen = false;
    } else if (rightOpen && rightWidth > maxSideTotal) {
      rightWidth = Math.max(200, maxSideTotal);
      if (maxSideTotal < 200) rightOpen = false;
    }

    const dock = editor.dock ? normalizeDock(editor.dock, DOCK_PANELS.editor, viewportWidth) : undefined;
    editor = {
      ...editor,
      leftOpen,
      rightOpen,
      ...(editor.leftWidth !== undefined ? { leftWidth } : {}),
      ...(editor.rightWidth !== undefined ? { rightWidth } : {}),
      ...(dock ? { dock } : {}),
    };
  }

  let studio = layout.studio;
  if (studio) {
    let drawerWidth = studio.drawerWidth ?? 236;
    let leftWidth = studio.leftWidth ?? 560;
    const clientsWidth = studio.clientsWidth ?? 264;
    let clientsPlace = studio.clientsPlace ?? 'float';

    const dockedClients = studio.rightOpen && clientsPlace === 'right' ? clientsWidth : 0;
    if (studio.view !== 'code' && studio.view !== 'canvas') {
      const maxCode = Math.max(320, viewportWidth - CENTER_MIN - dockedClients);
      if (leftWidth > maxCode) leftWidth = maxCode;
      if (drawerWidth > Math.max(160, leftWidth - 180)) {
        drawerWidth = Math.max(160, Math.min(drawerWidth, leftWidth - 180));
      }
      if (dockedClients > 0 && leftWidth + dockedClients > maxSideTotal) {
        clientsPlace = 'float';
      }
    }
    const dock = studio.dock ? normalizeDock(studio.dock, DOCK_PANELS.studio, viewportWidth) : undefined;
    studio = {
      ...studio,
      ...(studio.drawerWidth !== undefined ? { drawerWidth } : {}),
      ...(studio.leftWidth !== undefined ? { leftWidth } : {}),
      ...(studio.clientsWidth !== undefined ? { clientsWidth } : {}),
      clientsPlace,
      ...(dock ? { dock } : {}),
    };
  }

  return { ...layout, ...(editor ? { editor } : {}), ...(studio ? { studio } : {}) };
}

let idSeq = 0;
export function freshLayoutId(existingIds: readonly string[], prefix = 'layout'): string {
  const taken = new Set(existingIds);
  for (;;) {
    idSeq = (idSeq + 1) % 1_000_000;
    const candidate = `${prefix}_${Date.now().toString(36)}_${idSeq.toString(36)}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Serialize a layout for `.mahlayout.json` download (strips `builtIn`). */
export function exportLayoutJson(layout: Layout): string {
  const clean: Layout = { ...layout };
  delete clean.builtIn;
  return `${JSON.stringify(clean, null, 2)}\n`;
}

/** Safe filename for exporting a layout (`<name>.mahlayout.json`). */
export function layoutFileName(name: string): string {
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'layout';
  return `${slug}.mahlayout.json`;
}

/**
 * Parse and validate an imported `.mahlayout.json` string.
 * Always assigns a fresh id and strips `builtIn` so it never overwrites existing layouts.
 */
export function importLayoutJson(
  text: string,
  existingIds: readonly string[],
): { layout: Layout } | { error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { error: 'This file is not valid JSON.' };
  }
  if (!isObj(raw)) return { error: 'Layout file must contain a JSON object.' };
  if (raw.v !== 1) return { error: `Unsupported layout version (${String(raw.v ?? 'missing')}). Expected v: 1.` };
  const candidate = validateLayout({ ...raw, id: optStr(raw.id) || 'imported', builtIn: false });
  if (!candidate) return { error: 'Layout file is missing a name or valid editor/studio layout fields.' };
  const layout: Layout = {
    ...candidate,
    id: freshLayoutId(existingIds, 'imported'),
  };
  delete layout.builtIn;
  return { layout };
}
