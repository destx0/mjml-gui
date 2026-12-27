/**
 * Parks up to 8 `.mah` documents on a single GrapesJS editor so switching
 * between open email tabs preserves undo/redo history, selection, canvas
 * scroll, and unapplied code drafts (`dockDrafts.ts`).
 *
 * When returning to a parked document:
 *   - If disk source matches the parked `diskText`, adopts instantaneously via
 *     `editor.UndoManager.adopt(session)` (keeping undo/redo intact).
 *   - If disk changed externally, evicts the stale parked entry and signals
 *     `'disk-changed'` so the caller reloads cleanly and shows a toast.
 */
import type { Component, Editor } from 'grapesjs';
import type { ParkedSession } from '../../../libs/grapesjs-core/src/undo_manager/history';
import { applyCanvasCss } from '../../mah/editor/canvas';
import { getMahState, isMahActive, setMahState, type MahDocState } from '../../mah/editor/state';

function indexPath(cmp: Component | null | undefined): number[] | undefined {
  const out: number[] = [];
  let c: Component | undefined | null = cmp;
  while (c && c.parent()) {
    out.unshift(c.parent()!.components().indexOf(c));
    c = c.parent();
  }
  return cmp && out.length ? out : undefined;
}

function componentAtPath(editor: Editor, path: number[] | undefined): Component | undefined {
  let c: Component | undefined = editor.getWrapper() as Component | undefined;
  for (const i of path || []) c = c?.components().at(i) as Component | undefined;
  return path?.length ? c : undefined;
}

export const MAX_PARKED_MAH = 8;

export interface ParkedMahDoc {
  key: string;
  history: ParkedSession;
  state: MahDocState;
  selected?: number[];
  scroll: { x: number; y: number };
  diskText: string;
  parkedAt: number;
}

export type AdoptResult = 'adopted' | 'disk-changed' | 'miss';

interface ParkBucket {
  /** LRU order: most recently parked/used at the end. */
  entries: Map<string, ParkedMahDoc>;
}

const buckets = new WeakMap<Editor, ParkBucket>();

function bucketOf(editor: Editor): ParkBucket {
  let b = buckets.get(editor);
  if (!b) {
    b = { entries: new Map() };
    buckets.set(editor, b);
    editor.on('destroy', () => clearParkedMah(editor));
  }
  return b;
}

function readCanvasScroll(editor: Editor): { x: number; y: number } {
  try {
    const win = editor.Canvas?.getWindow?.();
    if (win) return { x: win.scrollX || 0, y: win.scrollY || 0 };
  } catch {
    // headless editor without frame
  }
  return { x: 0, y: 0 };
}

function restoreCanvasScroll(editor: Editor, scroll: { x: number; y: number }) {
  try {
    const win = editor.Canvas?.getWindow?.();
    if (win && typeof win.scrollTo === 'function') {
      win.scrollTo({ left: scroll.x, top: scroll.y, behavior: 'instant' as ScrollBehavior });
    }
  } catch {
    // headless editor without frame
  }
}

function cloneMahState(state: MahDocState): MahDocState {
  return {
    path: state.path,
    doc: state.doc,
    files: { ...state.files },
    // Settings are written into the nodes of the head: a copy of its own.
    prefix: structuredClone(state.prefix),
    body: state.body ? state.body.map((a) => ({ ...a })) : null,
    bodyBlank: state.bodyBlank,
    suffix: state.suffix.slice(),
  };
}

/**
 * Park the currently active `.mah` document (if any) into the editor's LRU cache.
 * Returns the parked entry, or null when no `.mah` document is active.
 */
export function parkCurrentMah(editor: Editor, diskText: string): ParkedMahDoc | null {
  if (!isMahActive(editor)) return null;
  const mahState = getMahState(editor);
  if (!mahState) return null;
  const um = editor.UndoManager as any;
  if (typeof um?.park !== 'function') return null;

  const selected = indexPath(editor.getSelected());
  const scroll = readCanvasScroll(editor);
  const history: ParkedSession = um.park();

  const entry: ParkedMahDoc = {
    key: mahState.doc,
    history,
    state: cloneMahState(mahState),
    selected,
    scroll,
    diskText,
    parkedAt: Date.now(),
  };

  const b = bucketOf(editor);
  // Refresh LRU position.
  if (b.entries.has(entry.key)) b.entries.delete(entry.key);
  b.entries.set(entry.key, entry);

  // Evict oldest entries beyond MAX_PARKED_MAH.
  while (b.entries.size > MAX_PARKED_MAH) {
    const oldestKey = b.entries.keys().next().value;
    if (oldestKey === undefined) break;
    const evicted = b.entries.get(oldestKey);
    b.entries.delete(oldestKey);
    if (evicted) um.discardParked?.(evicted.history);
  }

  return entry;
}

/**
 * Attempt to adopt a previously parked `.mah` document by `key`.
 * Verifies `currentDiskText` matches what was parked; if disk changed externally,
 * evicts the stale entry and returns `'disk-changed'`.
 */
export function tryAdoptMah(
  editor: Editor,
  key: string,
  currentDiskText: string,
  freshFiles?: Record<string, string>,
): AdoptResult {
  const b = bucketOf(editor);
  const entry = b.entries.get(key);
  if (!entry) return 'miss';

  b.entries.delete(key);
  const um = editor.UndoManager as any;

  if (entry.diskText !== currentDiskText) {
    um?.discardParked?.(entry.history);
    return 'disk-changed';
  }

  if (typeof um?.adopt !== 'function') return 'miss';

  editor.select(undefined as any);
  editor.getModel?.()?.setHovered?.();

  const restoredState = cloneMahState(entry.state);
  if (freshFiles) {
    restoredState.files = { ...freshFiles, [restoredState.path]: currentDiskText };
  }
  // First: bringing its blocks back also brings the title, preview text and
  // styles kept for undo, which are written into the document that is open.
  const leaving = getMahState(editor);
  setMahState(editor, restoredState, { quiet: true });
  const ok: boolean = um.adopt(entry.history);
  if (!ok) {
    setMahState(editor, leaving, { quiet: true });
    return 'miss';
  }
  setMahState(editor, restoredState);
  applyCanvasCss(editor);

  if (entry.selected?.length) {
    const cmp = componentAtPath(editor, entry.selected);
    if (cmp) editor.select(cmp);
  }

  // Restore scroll immediately and once after frame paints.
  restoreCanvasScroll(editor, entry.scroll);
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => restoreCanvasScroll(editor, entry.scroll));
  }

  return 'adopted';
}

export function hasParkedMah(editor: Editor, key: string): boolean {
  return bucketOf(editor).entries.has(key);
}

export function parkedMahCount(editor: Editor): number {
  return bucketOf(editor).entries.size;
}

export function evictParkedMah(editor: Editor, key: string): void {
  const b = bucketOf(editor);
  const entry = b.entries.get(key);
  if (!entry) return;
  b.entries.delete(key);
  (editor.UndoManager as any)?.discardParked?.(entry.history);
}

export function renameParkedMah(editor: Editor, fromKey: string, toKey: string, toPath?: string): void {
  const b = bucketOf(editor);
  const entry = b.entries.get(fromKey);
  if (!entry) return;
  b.entries.delete(fromKey);
  const updated: ParkedMahDoc = {
    ...entry,
    key: toKey,
    state: {
      ...entry.state,
      doc: toKey,
      ...(toPath ? { path: toPath } : {}),
    },
  };
  b.entries.set(toKey, updated);
}

export function clearParkedMah(editor: Editor): void {
  const b = buckets.get(editor);
  if (!b) return;
  const um = editor.UndoManager as any;
  b.entries.forEach((entry) => um?.discardParked?.(entry.history));
  b.entries.clear();
}
