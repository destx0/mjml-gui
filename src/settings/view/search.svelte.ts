/**
 * Settings search: one query across every section. Each row reports whether it
 * matches; groups and sections hide when none of theirs do, and the page shows
 * an empty state when nothing anywhere does.
 */
import { getContext, setContext, tick, untrack } from 'svelte';
import { says, wordsOf } from '../../core/fuzzy';

/** Counts the rows that match, as they say so (a few hundred of them: no walking the list on each). */
export class RowRegistry {
  #hits = $state(0);
  readonly #rows = new Map<symbol, boolean>();

  report(id: symbol, hit: boolean) {
    const was = !!this.#rows.get(id);
    this.#rows.set(id, hit);
    if (was !== hit) untrack(() => (this.#hits += hit ? 1 : -1));
  }
  forget(id: symbol) {
    if (this.#rows.get(id)) untrack(() => this.#hits--);
    this.#rows.delete(id);
  }
  get count(): number {
    return this.#hits;
  }
  get any(): boolean {
    return this.#hits > 0;
  }
}

/** `count`: rows matching the query, over every section shown. */
export class SettingsSearch extends RowRegistry {
  query = $state('');
  /** Only the settings that aren't at their default. */
  changedOnly = $state(false);
  /** Nothing is written as typed: a slip is forgiven. */
  loose = $state(false);
  readonly terms = $derived(wordsOf(this.query));

  get active(): boolean {
    return this.changedOnly || this.terms.length > 0;
  }

  /** Whether `text` holds every term; when nothing does, `label` with letters left out will do ("autosv"). */
  matches(text: string, label = ''): boolean {
    return says(this.terms, text, this.loose) || (this.loose && !!label && says(this.terms, label, true));
  }

  /** Looks again, more forgiving, once every row has said it isn't it. Call while a component is being made. */
  forgive() {
    $effect(() => {
      void this.query;
      this.loose = false;
      void tick().then(() => this.terms.length && !this.any && (this.loose = true));
    });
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
