/**
 * Local session render cache for the HTML & Emulator workspace.
 *
 * Keeps rendered emulator previews (both emulated DOM containers with live
 * iframes and real Outlook/Wine PNG renders) in memory across file switches:
 *  - Switching File A -> File B -> File A restores File A's rendered preview
 *    immediately with zero re-render and zero iframe reload as long as the
 *    processed HTML + client + dark mode haven't changed.
 *  - Background renders stay alive when switching away from a file and write
 *    their finished result straight into this cache.
 *  - LRU eviction caps mounted iframe DOM slots so 50+ files stay light.
 */
import type { Findings } from '../clientPreview/draw';
import type { RealRender } from '../clientPreview/realOutlook';

export interface SummaryInfo {
  level: 'busy' | 'ok' | 'warn' | 'error';
  changes: number;
  issues: number;
  html: string;
  text: string;
  title: string;
}

export interface EmulatedCacheEntry {
  kind: 'emulated';
  key: string;
  fileId: string;
  clientId: string;
  dark: boolean;
  /** Live DOM wrapper kept inside the stage host (hidden when inactive so iframes never reload). */
  slot: HTMLElement;
  frame: HTMLIFrameElement | null;
  findings: Findings;
  summary: SummaryInfo;
  usedAt: number;
}

export interface RealCacheEntry {
  kind: 'real';
  key: string;
  fileId: string;
  clientId: string;
  dark: boolean;
  render: RealRender;
  summary: SummaryInfo;
  usedAt: number;
}

export type RenderCacheEntry = EmulatedCacheEntry | RealCacheEntry;

/** Fast 32-bit FNV-1a hash for keying processed HTML strings without copying megabytes. */
export function hashString(str: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  return `${str.length.toString(36)}:${(h1 >>> 0).toString(36)}:${(h2 >>> 0).toString(36)}`;
}

export function renderCacheKey(fileId: string, htmlHash: string, clientId: string, dark: boolean, noPictures = false): string {
  return `${fileId}|${htmlHash}|${clientId}|${dark ? 'd' : 'l'}${noPictures ? 'n' : ''}`;
}

export class SessionRenderCache {
  private entries = new Map<string, RenderCacheEntry>();
  private inflight = new Map<string, Promise<RenderCacheEntry | null>>();
  private tick = 0;
  private maxEmulatedSlots: number;

  constructor(opts: { maxEmulatedSlots?: number } = {}) {
    this.maxEmulatedSlots = opts.maxEmulatedSlots ?? 24;
  }

  get(key: string): RenderCacheEntry | undefined {
    const hit = this.entries.get(key);
    if (hit) hit.usedAt = ++this.tick;
    return hit;
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  set(entry: RenderCacheEntry): void {
    const prev = this.entries.get(entry.key);
    if (prev && prev.kind === 'emulated' && prev !== entry) {
      prev.slot.remove();
    }
    entry.usedAt = ++this.tick;
    this.entries.set(entry.key, entry);
    this.evictEmulatedIfNeeded();
  }

  getInflight(key: string): Promise<RenderCacheEntry | null> | undefined {
    return this.inflight.get(key);
  }

  trackInflight(key: string, promise: Promise<RenderCacheEntry | null>): Promise<RenderCacheEntry | null> {
    this.inflight.set(key, promise);
    promise.finally(() => {
      if (this.inflight.get(key) === promise) this.inflight.delete(key);
    });
    return promise;
  }

  /** Number of background renders currently running for a file (or across all files if omitted). */
  inflightCount(fileId?: string): number {
    if (!fileId) return this.inflight.size;
    let n = 0;
    const prefix = `${fileId}|`;
    for (const k of Array.from(this.inflight.keys())) {
      if (k.startsWith(prefix)) n++;
    }
    return n;
  }

  /** True if the file has any cached render for its current htmlHash. */
  hasCachedForFile(fileId: string, htmlHash: string): boolean {
    const prefix = `${fileId}|${htmlHash}|`;
    for (const k of Array.from(this.entries.keys())) {
      if (k.startsWith(prefix)) return true;
    }
    return false;
  }

  /** Drop stale cache entries for a file whose content changed (keep active key if passed). */
  invalidateFile(fileId: string, keepHtmlHash?: string): void {
    const filePrefix = `${fileId}|`;
    const keepPrefix = keepHtmlHash ? `${fileId}|${keepHtmlHash}|` : null;
    for (const [k, entry] of Array.from(this.entries)) {
      if (!k.startsWith(filePrefix)) continue;
      if (keepPrefix && k.startsWith(keepPrefix)) continue;
      if (entry.kind === 'emulated') entry.slot.remove();
      this.entries.delete(k);
    }
  }

  /** Forgets what `slot` was a render of, and keeps the slot: it shows something newer now. */
  release(slot: HTMLElement): void {
    for (const [k, entry] of Array.from(this.entries)) if (entry.kind === 'emulated' && entry.slot === slot) this.entries.delete(k);
  }

  delete(key: string): void {
    const entry = this.entries.get(key);
    if (entry?.kind === 'emulated') entry.slot.remove();
    this.entries.delete(key);
  }

  /** Its Studio is out of sight: every drawn email but the one on screen goes (each is a page or two in memory), back at the next look. */
  trim(): void {
    for (const [k, entry] of Array.from(this.entries)) {
      if (entry.kind !== 'emulated' || !entry.slot.hidden) continue;
      entry.slot.remove();
      this.entries.delete(k);
    }
  }

  /** Hide every mounted emulated slot without removing it from the DOM. */
  hideAllSlots(): void {
    for (const entry of Array.from(this.entries.values())) {
      if (entry.kind === 'emulated') entry.slot.hidden = true;
    }
  }

  clear(): void {
    for (const entry of Array.from(this.entries.values())) {
      if (entry.kind === 'emulated') entry.slot.remove();
    }
    this.entries.clear();
    this.inflight.clear();
  }

  private evictEmulatedIfNeeded(): void {
    const emulated: EmulatedCacheEntry[] = [];
    for (const e of Array.from(this.entries.values())) {
      if (e.kind === 'emulated') emulated.push(e);
    }
    if (emulated.length <= this.maxEmulatedSlots) return;
    emulated.sort((a, b) => a.usedAt - b.usedAt);
    const excess = emulated.length - this.maxEmulatedSlots;
    for (let i = 0; i < excess; i++) {
      const victim = emulated[i];
      if (!victim.slot.hidden) continue; // never evict the visible slot
      victim.slot.remove();
      this.entries.delete(victim.key);
    }
  }
}
