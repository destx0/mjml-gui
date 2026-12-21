/**
 * Settings search: one query across every section. Each row reports whether it
 * matches; groups and sections hide when none of theirs do, and the page shows
 * an empty state when nothing anywhere does.
 */
import { getContext, setContext } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';

export class SettingsSearch {
  query = $state('');
  readonly #hits = new SvelteMap<symbol, boolean>();

  get terms(): string[] {
    return this.query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  }

  get active(): boolean {
    return this.terms.length > 0;
  }

  /** Whether `text` (lowercase) holds every term. */
  matches(text: string): boolean {
    const terms = this.terms;
    return !terms.length || terms.every((t) => text.includes(t));
  }

  report(id: symbol, hit: boolean) {
    this.#hits.set(id, hit);
  }

  forget(id: symbol) {
    this.#hits.delete(id);
  }

  /** Rows matching the query, over every section shown. */
  get count(): number {
    let n = 0;
    for (const hit of this.#hits.values()) if (hit) n++;
    return n;
  }
}

/** Rows report to their group and their section, which hide when empty. */
export class RowRegistry {
  readonly #rows = new SvelteMap<symbol, boolean>();
  report(id: symbol, hit: boolean) {
    this.#rows.set(id, hit);
  }
  forget(id: symbol) {
    this.#rows.delete(id);
  }
  get any(): boolean {
    for (const hit of this.#rows.values()) if (hit) return true;
    return false;
  }
}

const SEARCH = Symbol('settings-search');
const SECTION = Symbol('settings-section');
const GROUP = Symbol('settings-group');

export const provideSearch = (s: SettingsSearch) => setContext(SEARCH, s);
export const useSearch = () => getContext<SettingsSearch>(SEARCH);

export interface SectionScope {
  /** The section's title: a query matching it shows all its rows. */
  text: string;
  rows: RowRegistry;
}
export const provideSection = (s: SectionScope) => setContext(SECTION, s);
export const useSection = () => getContext<SectionScope | undefined>(SECTION);
export const provideGroup = (g: RowRegistry) => setContext(GROUP, g);
export const useGroup = () => getContext<RowRegistry | undefined>(GROUP);
