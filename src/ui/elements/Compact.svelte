<!-- Every element at once: drawings, column shapes, chips, and the components as two columns of names. -->
<script lang="ts">
  import Element from './Element.svelte';
  import { GROUPS, type ElementItem, type ShownGroup, groupElements } from './catalog';
  import type { Previews } from './preview';

  type Props = { items: ElementItem[]; previews: Previews; drawn: number; searching: boolean };
  let { items, previews, drawn, searching }: Props = $props();
  const groups = $derived(groupElements(items, GROUPS.map((g) => g.id), searching));
  const first = $derived(searching ? groups[0]?.items[0]?.id : '');
</script>

{#snippet shapes(g: ShownGroup)}
  {#if g.shapes.length}
    <div class="grid grid-cols-[repeat(auto-fill,minmax(46px,1fr))] px-2 in-data-[mah-look=terminal]:grid-cols-[repeat(auto-fill,minmax(56px,1fr))]">
      {#each g.shapes as item (item.id)}<Element {item} {previews} {drawn} look="shape" first={item.id === first} />{/each}
    </div>
  {/if}
{/snippet}

{#each groups as g (g.id)}
  <section aria-label={g.label} data-group={g.id}>
    <h3 data-ds="label" class="px-3 pb-1 pt-2.5" title={g.title}>{g.label}</h3>
    {#if g.id === 'code'}
      <div class="flex flex-wrap gap-1 px-3 pt-0.5">
        {#each g.items as item (item.id)}<Element {item} {previews} {drawn} look="chip" first={item.id === first} />{/each}
      </div>
    {:else if g.id === 'content' || g.id === 'layout'}
      {#if g.shapesFirst}{@render shapes(g)}{/if}
      <div class={['grid px-2', g.id === 'content' ? 'grid-cols-[repeat(auto-fill,minmax(56px,1fr))]' : 'grid-cols-[repeat(auto-fill,minmax(62px,1fr))]']}>
        {#each g.drawings as item (item.id)}<Element {item} {previews} {drawn} look="tile" first={item.id === first} />{/each}
      </div>
      {#if !g.shapesFirst}{@render shapes(g)}{/if}
    {:else}
      <div class="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] px-2">
        {#each g.items as item (item.id)}<Element {item} {previews} {drawn} look="row" first={item.id === first} />{/each}
      </div>
    {/if}
  </section>
{/each}
