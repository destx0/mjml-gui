/**
 * Multi-instance Studio pool: keeps up to 4 live Studio instances (2 on
 * low-power machines) mounted so switching between two Studio folders/projects
 * preserves independent Monaco undo stacks, scroll, and open files.
 *
 * Inactive instances stay hidden + inert (`setVisible(false)`) and their
 * global key/paste/drop listeners are gated by `isActive()`.
 */
import type { Editor } from 'grapesjs';
import { lazy } from '../../core/lazy';
import { canWarm } from '../../core/warm';
import { type Cover, coverPage } from '../../ui/pageCover';
import { toast } from '../ui/kit';
import type { Studio, StudioOptions } from '../../htmlTools/studio';

const loadStudio = lazy(() => import('../../htmlTools/studio'));
canWarm('studio', loadStudio);

const LOW_POWER = (() => {
  const nav = (typeof navigator !== 'undefined' ? navigator : {}) as Navigator & { deviceMemory?: number };
  return (nav.hardwareConcurrency || 8) <= 4 || (nav.deviceMemory || 8) <= 4;
})();

export const MAX_LIVE_STUDIOS = LOW_POWER ? 2 : 4;

interface PoolEntry {
  id: string;
  studio: Studio | null;
  loading: boolean;
  closed: boolean;
  pendingMode?: StudioOptions['mode'];
  blank?: Cover;
  /** It loads: whoever asks for it meanwhile waits here. */
  opening?: Promise<Studio | null>;
  usedAt: number;
}

export interface StudioPool {
  /** Open or reveal a Studio instance by `id` (defaults to `'default'`). */
  open(id?: string, opts?: StudioOptions): Promise<Studio | null>;
  /** The one on screen was opened without a tab (by its address, by a command): this tab is its own now. */
  adopt(viewId: string): void;
  /** Hide the currently visible Studio instance without destroying it (for switching to email/other tab). */
  parkAll(): void;
  /** Permanently close one Studio instance (when its tab is closed). */
  closeInstance(id: string): void;
  /** Permanently close all pooled Studio instances. */
  closeAll(): void;
  /** Currently visible Studio instance id, or null when Studio is hidden. */
  activeId(): string | null;
  /** Live Studio instance count. */
  size(): number;
  /** State of a live Studio instance (folder, doc, dirty) if mounted. */
  getViewState(id: string): { folder?: string; doc?: string; dirty: boolean } | null;
  /** Flush pending saves on all live Studio instances. */
  flushAll(): Promise<void>;
}

const pools = new WeakMap<Editor, StudioPool>();

export function getStudioPool(editor: Editor, onCloseAll?: () => void): StudioPool {
  const existing = pools.get(editor);
  if (existing) return existing;

  const entries = new Map<string, PoolEntry>();
  let visibleId: string | null = null;
  /** The name a Studio was opened by → the tab it belongs to since. */
  const adopted = new Map<string, string>();
  const named = (id: string) => adopted.get(id) ?? id;

  const adopt = (viewId: string) => {
    const from = visibleId;
    const entry = from && from !== viewId && !entries.has(viewId) ? entries.get(from) : null;
    if (!from || !entry) return;
    entries.delete(from);
    entry.id = viewId;
    entries.set(viewId, entry);
    adopted.set(from, viewId);
    visibleId = viewId;
  };

  const forget = (id: string) => adopted.forEach((to, from) => to === id && adopted.delete(from));

  const evictIfNeeded = (keepId: string) => {
    while (entries.size >= MAX_LIVE_STUDIOS) {
      let oldest: PoolEntry | null = null;
      for (const e of entries.values()) {
        if (e.id === keepId) continue;
        if (!oldest || e.usedAt < oldest.usedAt) oldest = e;
      }
      if (!oldest) break;
      closeInstance(oldest.id);
    }
  };

  const hideAllExcept = (keepId: string | null) => {
    entries.forEach((entry) => {
      if (entry.id !== keepId) {
        entry.studio?.setVisible?.(false);
        if (entry.blank) entry.blank.el.hidden = true;
      }
    });
  };

  /** What was typed last is on its way before the Studio goes. */
  const flushOf = (entry: PoolEntry) => entry.studio?.flushSaves?.().catch(() => undefined);

  const closeInstance = (name: string) => {
    const id = named(name);
    forget(id);
    const entry = entries.get(id);
    if (!entry) return;
    entry.closed = true;
    entry.blank?.remove();
    entries.delete(id);
    if (visibleId === id) visibleId = null;
    void flushOf(entry);
    entry.studio?.close();
    if (!visibleId) onCloseAll?.();
  };

  const parkAll = () => {
    visibleId = null;
    hideAllExcept(null);
  };

  const closeAll = () => {
    visibleId = null;
    adopted.clear();
    Array.from(entries.keys()).forEach((id) => {
      const entry = entries.get(id);
      if (!entry) return;
      entry.closed = true;
      entry.blank?.remove();
      entries.delete(id);
      void flushOf(entry);
      entry.studio?.close();
    });
  };

  const open = (name = 'default', opts: StudioOptions = {}): Promise<Studio | null> => {
    const id = named(name);
    const loading = entries.get(id)?.opening;
    const got = show(id, opts);
    if (loading) return got.then(() => loading);
    const entry = entries.get(id);
    if (entry?.loading) entry.opening = got.finally(() => (entry.opening = undefined));
    return got;
  };

  const show = async (id: string, opts: StudioOptions): Promise<Studio | null> => {
    const existingEntry = entries.get(id);
    if (existingEntry && !existingEntry.closed) {
      existingEntry.usedAt = Date.now();
      visibleId = id;
      hideAllExcept(id);
      if (existingEntry.studio) {
        existingEntry.studio.setVisible?.(true);
        if (opts.mode) existingEntry.studio.setMode(opts.mode);
        return existingEntry.studio;
      }
      if (opts.mode) existingEntry.pendingMode = opts.mode;
      if (existingEntry.blank) existingEntry.blank.el.hidden = false;
      return null;
    }

    evictIfNeeded(id);
    visibleId = id;
    hideAllExcept(id);

    const blank = coverPage('studio', { onClose: () => closeInstance(entry.id) });

    const entry: PoolEntry = {
      id,
      studio: null,
      loading: true,
      closed: false,
      pendingMode: opts.mode,
      blank,
      usedAt: Date.now(),
    };
    entries.set(id, entry);

    try {
      const { openStudio } = await loadStudio();
      if (entry.closed) {
        blank.remove();
        return null;
      }
      blank.remove();
      entry.blank = undefined;
      entry.loading = false;
      const studio = openStudio(
        editor,
        {
          mode: entry.pendingMode,
          viewId: id,
          isActive: () => visibleId === entry.id,
        },
        () => {
          if (!entry.closed) {
            entry.closed = true;
            entries.delete(entry.id);
            forget(entry.id);
            if (visibleId === entry.id) {
              visibleId = null;
              onCloseAll?.();
            }
          }
        },
      );
      entry.studio = studio;
      studio.setVisible?.(visibleId === entry.id);
      return studio;
    } catch {
      blank.remove();
      entry.closed = true;
      entries.delete(entry.id);
      forget(entry.id);
      if (visibleId === entry.id) {
        visibleId = null;
        onCloseAll?.();
      }
      toast('Studio didn’t load. Reload the page and try again.', { kind: 'error' });
      return null;
    }
  };

  const pool: StudioPool = {
    open,
    adopt,
    parkAll,
    closeInstance,
    closeAll,
    activeId: () => visibleId,
    size: () => entries.size,
    getViewState: (id) => entries.get(named(id))?.studio?.getViewState?.() ?? null,
    flushAll: async () => {
      await Promise.all(
        Array.from(entries.values()).map(flushOf),
      );
    },
  };

  pools.set(editor, pool);
  editor.on('destroy', () => closeAll());
  return pool;
}
