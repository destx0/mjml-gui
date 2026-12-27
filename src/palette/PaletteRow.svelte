<!-- One row of the palette: icon, title with the matched letters lit, what it is, its value and shortcut. -->
<script lang="ts">
  import Icon from '../ui/kit/Icon.svelte';
  import { chordKeys, keysFor } from './keys';
  import { pieces } from '../core/fuzzy';
  import type { Row } from './results';

  let { row, id, selected, dense, starred = false, onpick, onhover, onactions, onstar }: { row: Row; id: string; selected: boolean; dense: boolean; starred?: boolean; onpick: (e: MouseEvent) => void; onhover: () => void; onactions: () => void; /** Missing: it can’t be starred. */ onstar?: () => void } = $props();

  const i = $derived(row.item);
  /** What stands beside the title; stronger on the chosen row's own background. */
  const quiet = $derived(selected ? 'text-fg-2' : 'text-fg-3');
  const keys = $derived(i.runAt ? [] : keysFor(i.id, i.keys));
</script>

<!-- svelte-ignore a11y_click_events_have_key_events (the field has the focus and handles the keys) -->
<div
  {id}
  role="option"
  tabindex="-1"
  aria-selected={selected}
  data-item={i.id}
  title={i.detail && i.detail.length > 60 ? i.detail : undefined}
  class="group/row flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 {dense ? 'h-[30px]' : 'h-9'} {selected ? 'bg-active' : ''}"
  onpointermove={() => selected || onhover()}
  onclick={onpick}>
  <span class="grid size-5 shrink-0 place-items-center {selected ? 'text-fg' : 'text-fg-3'} [&_svg]:max-h-[18px] [&_svg]:max-w-[18px]">
    {#if i.swatches}
      <span class="flex size-[18px] overflow-hidden rounded-[5px] shadow-[inset_0_0_0_1px_rgb(128_128_128/0.35)]">
        {#each i.swatches.slice(0, 3) as c, n (n)}<span class="h-full flex-1" style="background:{c}"></span>{/each}
      </span>
    {:else if i.iconHtml}{@html i.iconHtml}
    {:else}<Icon name={i.icon || 'arrowLeft'} size={17} />{/if}
  </span>
  <span class="flex min-w-0 flex-1 items-baseline gap-2.5">
    <span class="truncate-1 min-w-0 shrink-0 max-w-full text-md {i.danger ? 'text-danger' : 'text-fg'} {i.hit ? 'font-mono text-xs!' : ''}"
      >{#if row.parent}<span class={quiet}>{row.parent}<span class="px-1.5" aria-hidden="true">›</span></span>{/if}{#each pieces(i.title, row.marks) as [part, on], n (n)}{#if on}<b class="font-semibold {selected ? 'text-[color-mix(in_srgb,var(--mj-accent)_70%,var(--mj-fg))]' : 'text-primary'}">{part}</b>{:else}{part}{/if}{/each}</span>
    {#if i.detail}<span class="truncate-1 min-w-0 text-sm {quiet}">{i.detail}</span>{/if}
  </span>
  {#if row.note && row.note !== i.detail}<span class="truncate-1 max-w-[180px] shrink-0 text-sm {quiet}">{row.note}</span>{/if}
  {#if i.value}<span class="truncate-1 max-w-[220px] shrink-0 text-sm {i.checked || (i.step && i.value) ? 'text-fg-2' : quiet}">{i.value}</span>{/if}
  {#if keys.length}
    <span class="flex shrink-0 gap-1">
      {#each chordKeys(keys[0]) as k, n (n)}<kbd class="grid h-5 min-w-5 place-items-center rounded-sm bg-raised px-1.5 font-sans text-2xs text-fg-2 {selected ? 'bg-raised-2' : ''}">{k}</kbd>{/each}
    </span>
  {/if}
  {#if i.checked && !i.keep}<Icon name="check" size={15} class="text-primary" />{/if}
  {#if onstar && (selected || starred)}
    <button
      type="button"
      tabindex="-1"
      title={starred ? 'Take off the favourites (Ctrl+D)' : 'Add to the favourites (Ctrl+D)'}
      aria-label={starred ? 'Take off the favourites' : 'Add to the favourites'}
      aria-pressed={starred}
      class="grid size-6 shrink-0 place-items-center rounded-md hover:bg-hover {starred ? 'text-primary' : 'text-fg-3 hover:text-fg'}"
      onclick={(e) => (e.stopPropagation(), onstar())}><Icon name="star" size={15} class={starred ? '[&_path]:fill-current' : ''} /></button>
  {/if}
  {#if i.step}
    <Icon name="chevron" size={14} class="-rotate-90 text-fg-3" />
  {:else if i.actions && selected}
    <button
      type="button"
      tabindex="-1"
      title="More for this one (→)"
      aria-label="More for this one"
      class="-mr-1.5 grid size-6 place-items-center rounded-md text-fg-3 hover:bg-hover hover:text-fg"
      onclick={(e) => (e.stopPropagation(), onactions())}><Icon name="more" size={15} /></button>
  {/if}
</div>
