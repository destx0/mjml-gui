<!--
  One setting: its label and a one-line hint on the left, the control on the
  right (or under it with `stack`). Rows divide with hairlines, never boxes.
  `bare`: the group's title already names it (the label still searches).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { useGroup, useSearch, useSection } from './search.svelte';

  let {
    label,
    hint = '',
    tip,
    keywords = '',
    stack = false,
    bare = false,
    children,
  }: { label: string; hint?: string; tip?: string; keywords?: string; stack?: boolean; bare?: boolean; children: Snippet } = $props();

  const search = useSearch();
  const section = useSection();
  const group = useGroup();
  const id = Symbol('setting');

  const hit = $derived(search.matches(`${label} ${hint} ${keywords} ${section?.text || ''}`.toLowerCase()));

  $effect(() => {
    search.report(id, hit);
    section?.rows.report(id, hit);
    group?.report(id, hit);
  });
  $effect(() => () => {
    search.forget(id);
    section?.rows.forget(id);
    group?.forget(id);
  });
</script>

<div
  hidden={!hit}
  data-setting={label}
  class="border-t border-line py-3 first:border-t-0 {stack ? 'flex flex-col gap-2.5' : 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-8'}">
  {#if !bare}
    <div class="min-w-0" title={tip}>
      <div class="text-base font-medium text-fg">{label}</div>
      {#if hint}<div class="mt-0.5 text-sm text-fg-3">{hint}</div>{/if}
    </div>
  {/if}
  <div class="flex min-w-0 items-center gap-2 {stack ? '' : 'justify-end'}">
    {@render children()}
  </div>
</div>
