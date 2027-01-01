<!--
  One setting: its label and a one-line hint on the left, the control on the
  right (or under it with `stack`). Rows divide with hairlines, never boxes.
  `bare`: the group's title already names it (the label still searches).
-->
<script lang="ts">
  import { type MenuSource, context } from '../../core/contextMenu';
  import type { Snippet } from 'svelte';
  import { useGroup, useSearch, useSection } from './search.svelte';

  let {
    label,
    hint = '',
    tip,
    keywords = '',
    stack = false,
    bare = false,
    changed = false,
    dim = false,
    dense = false,
    lead,
    id: anchor = '',
    menu,
    children,
  }: {
    label: string;
    hint?: string;
    tip?: string;
    keywords?: string;
    stack?: boolean;
    bare?: boolean;
    /** Not its default (the page's Changed filter). */
    changed?: boolean;
    /** Has no effect with the others as they are. */
    dim?: boolean;
    /** For long lists: a tighter row. */
    dense?: boolean;
    /** Before the label: a grip, an icon. */
    lead?: Snippet;
    /** What the palette jumps to. */
    id?: string;
    /** What a right-click on it offers. */
    menu?: MenuSource;
    children: Snippet;
  } = $props();

  const search = useSearch();
  const section = useSection();
  const group = useGroup();
  const id = Symbol('setting');

  const hit = $derived((!search.changedOnly || changed) && search.matches(`${label} ${hint} ${keywords} ${section?.text || ''}`, label));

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
  data-setting-id={anchor || undefined}
  {@attach context((at) => menu?.(at))}
  class="border-t border-line first:border-t-0 {dense ? 'py-1.5' : 'py-3'} {bare && stack ? 'first:pt-1' : ''} {stack ? 'flex flex-col gap-2.5' : lead ? 'grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2' : 'flex flex-wrap items-center gap-x-8 gap-y-2 max-[760px]:gap-x-4'}">
  {@render lead?.()}
  {#if !bare}
    <div class={['min-w-0', !stack && !lead && 'flex-[1_1_180px]']} title={tip}>
      <div class="text-xs {dim ? 'text-fg-3' : 'text-fg'} {dense ? '' : 'font-medium'}">{label}</div>
      {#if hint}<div class="mt-0.5 text-xs text-fg-3">{hint}</div>{/if}
    </div>
  {/if}
  <div class="flex min-w-0 items-center gap-2 {stack ? '' : 'justify-end'}">
    {@render children()}
  </div>
</div>
