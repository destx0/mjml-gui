/**
 * Pages fetched a moment before they are asked for: when the menu that leads to
 * them opens, or the pointer comes to rest on their tab or card. By the click
 * they are here, and nothing has to stand in for them.
 */
import { idle } from './idle';

export type WarmId = 'studio' | 'png' | 'forensics' | 'final' | 'review' | 'send' | 'releases' | 'compat' | 'settings' | 'editor';

/** With an editor in them: only for who points at them, not for everyone who opens a menu. */
const HEAVY: WarmId[] = ['studio', 'final', 'editor'];
const loads = new Map<WarmId, () => Promise<unknown>>();
const asked = new Set<WarmId>();

/** How a page is fetched (a `lazy` one: asking twice costs nothing). */
export const canWarm = (id: WarmId, load: () => Promise<unknown>): void => void loads.set(id, load);

/** Fetches it. One that fails says so when it is really opened. */
export async function warm(id: string): Promise<void> {
  const load = loads.get(id as WarmId);
  if (!load || asked.has(id as WarmId)) return;
  asked.add(id as WarmId);
  await load().catch(() => void asked.delete(id as WarmId));
}

/** The light ones, one after the other while nothing else is going on. */
export async function warmPages(): Promise<void> {
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  for (const id of loads.keys()) {
    if (HEAVY.includes(id) || asked.has(id)) continue;
    await idle(600);
    await warm(id);
  }
}
