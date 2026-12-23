<!--
  The Elements tab: a search, and the elements in the view chosen beside it
  (`elementsView`, also in Settings): all at once, as pictures, or in groups
  that open over the canvas.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import * as ToggleGroup from '$lib/components/ui/toggle-group';
  import type { UiIconName } from '../../icons';
  import { matchesWords, searchWords } from '../../inspector/panelSearch';
  import { appPreferences, type ElementsView } from '../../settings/preferences';
  import Icon from '../kit/Icon.svelte';
  import SearchField from '../kit/SearchField.svelte';
  import { fromStore } from '../kit/store';
  import Compact from './Compact.svelte';
  import HoverCard from './HoverCard.svelte';
  import Pictures from './Pictures.svelte';
  import Shelf from './Shelf.svelte';
  import type { ElementItem } from './catalog';
  import type { Previews } from './preview';
  import type { ElementsState } from './state.svelte';

  type Props = { state: ElementsState; previews: Previews };
  let { state: s, previews }: Props = $props();

  const VIEWS: { id: ElementsView; icon: UiIconName; label: string }[] = [
    { id: 'compact', icon: 'viewCompact', label: 'Compact: every element at once' },
    { id: 'pictures', icon: 'viewPictures', label: 'Pictures: choose by eye' },
    { id: 'shelf', icon: 'viewShelf', label: 'Shelf: groups open over the canvas' },
  ];
  const prefs = fromStore(appPreferences.get, appPreferences.subscribe);
  const view = $derived(prefs.current.elementsView);

  const words = $derived(searchWords(s.query));
  const found = $derived(words.length ? s.items.filter((i) => matchesWords(i.words, words)) : s.items);

  let root = $state<HTMLElement>();
  let searchEl = $state<HTMLInputElement | null>();
  let shelf = $state(false);
  let card = $state<{ item: ElementItem; right: number; middle: number } | null>(null);

  export function focus() {
    searchEl?.focus();
  }
  export function close() {
    shelf = false;
    hide();
  }

  function onSearchKey(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.key === 'Escape') {
      if (s.query) s.query = '';
      else searchEl?.blur();
    } else if (e.key === 'Enter' && words.length) {
      // The first one that matches goes in after the selection.
      e.preventDefault();
      root?.querySelector<HTMLElement>('[data-mah-block]')?.click();
    }
  }

  /* ---------- a component seen large ---------- */
  let timer: ReturnType<typeof setTimeout>;
  /** Going from one to the next, the card follows at once. */
  let warm = 0;
  function hide() {
    clearTimeout(timer);
    if (card) warm = Date.now();
    card = null;
  }
  function over(e: Event) {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-mah-block]');
    const item = el && s.items.find((i) => i.id === el.dataset.mahBlock);
    if (!el || !item?.component || shelf) return hide();
    if (card?.item === item) return;
    clearTimeout(timer);
    const show = () => {
      if (!el.isConnected || document.body.dataset.mahDragging !== undefined) return;
      const [at, panel] = [el.getBoundingClientRect(), root!.getBoundingClientRect()];
      card = { item, right: window.innerWidth - panel.left + 10, middle: at.top + at.height / 2 };
    };
    if (card || Date.now() - warm < 200) show();
    else timer = setTimeout(show, 220);
  }

  $effect(() => {
    // Before the editor takes the drag: the canvas has to be free to drop on.
    const drag = (e: DragEvent) => (e.target as HTMLElement | null)?.closest?.('[data-mah-block]') && setTimeout(close);
    window.addEventListener('dragstart', drag, true);
    return () => {
      window.removeEventListener('dragstart', drag, true);
      clearTimeout(timer);
    };
  });
  // Not over another view, nor over other results.
  $effect(() => {
    void view;
    void s.query;
    untrack(close);
  });
</script>

<div
  class="ui flex h-full min-h-0 flex-col bg-chrome text-2xs"
  data-elements={view}
  role="group"
  aria-label="Elements"
  bind:this={root}
  onpointerover={over}
  onpointerleave={hide}
  onpointerdown={hide}
  onfocusin={(e) => (e.target as HTMLElement).matches(':focus-visible') && over(e)}
  onfocusout={hide}>
  <div class="flex flex-none items-center gap-1.5 px-3 pb-1.5 pt-2.5">
    <SearchField bind:el={searchEl} bind:value={s.query} placeholder="Search elements" aria-label="Search elements" class="min-w-0 flex-1" onkeydown={onSearchKey} />
    <ToggleGroup.Root
      type="single"
      aria-label="How elements are shown"
      bind:value={() => view, (next) => next && next !== view && appPreferences.set({ elementsView: next as ElementsView })}
      class="flex-none gap-0">
      {#each VIEWS as v (v.id)}
        <ToggleGroup.Item value={v.id} title={v.label} aria-label={v.label} data-view={v.id} class="size-6 min-w-0 rounded-md px-0 text-fg-3 hover:bg-hover hover:text-fg data-[state=on]:bg-active data-[state=on]:text-fg">
          <Icon name={v.icon} size={14} />
        </ToggleGroup.Item>
      {/each}
    </ToggleGroup.Root>
  </div>

  {#if !found.length}
    {#if words.length}<p class="p-4 text-center text-fg-2">No elements match</p>{/if}
  {:else if view === 'pictures'}
    <Pictures items={found} {previews} drawn={s.drawn} searching={!!words.length} />
  {:else}
    <div class="min-h-0 flex-1 overflow-y-auto pb-2.5" onscroll={hide}>
      {#if view === 'shelf' && !words.length}
        <Shelf items={s.items} {previews} drawn={s.drawn} used={s.used} recent={s.recent} bind:open={shelf} />
      {:else}
        <Compact items={found} {previews} drawn={s.drawn} searching={!!words.length} />
      {/if}
    </div>
  {/if}
</div>

{#if card}
  <HoverCard item={card.item} {previews} drawn={s.drawn} used={s.used.get(card.item.component?.path ?? '') ?? 0} at={card} />
{/if}
