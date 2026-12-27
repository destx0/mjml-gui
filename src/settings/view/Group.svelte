<!-- A titled run of rows inside a section; hidden while a search leaves it empty. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { RowRegistry, provideGroup, useSearch } from './search.svelte';

  let { title, aside, children }: { title: string; aside?: Snippet; children: Snippet } = $props();

  const search = useSearch();
  const rows = new RowRegistry();
  provideGroup(rows);
</script>

<section class="mt-9 first:mt-0" hidden={search.active && !rows.any} aria-label={title}>
  <div class="mb-1 flex min-h-(--ds-ctl) items-center justify-between gap-4">
    <h3 data-ds="label">{title}</h3>
    {#if aside}{@render aside()}{/if}
  </div>
  <div>{@render children()}</div>
</section>
