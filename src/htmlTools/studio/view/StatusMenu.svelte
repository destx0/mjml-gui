<!-- The status bar's menu (right-click): show, hide and move its items. -->
<script lang="ts">
  import { tick } from 'svelte';
  import Button from '../../../ui/kit/Button.svelte';
  import Icon from '../../../ui/kit/Icon.svelte';
  import { STATUS_ITEMS, ZONES, layoutOf, moveItem, showItem, stepItem, type SavedLayout, type StatusItemId, type StatusZone } from '../../statusBar';
  import { appPreferences } from '../../../settings/preferences';
  import { railLabelsItem } from '../../../ui/railLabels';
  import { dropAt } from '../../../ui/tabs/dropAt';

  type Props = {
    at: { x: number; y: number };
    saved: SavedLayout;
    onchange: (next: SavedLayout) => void;
    /** The item being dragged, in the bar or here. */
    dragging: StatusItemId | '';
    onclose: () => void;
  };
  let { at, saved, onchange, dragging = $bindable(), onclose }: Props = $props();

  const layout = $derived(layoutOf(saved));
  const labels = Object.fromEntries(STATUS_ITEMS.map((it) => [it.id, it.label])) as Record<StatusItemId, string>;
  /** Where a drop would land: before this item, or at the end of this zone. */
  let drop = $state.raw<{ zone: StatusZone; before: string } | null>(null);
  let el = $state<HTMLElement>();
  let width = $state(250);
  let words = $state(appPreferences.get().railLabels);

  const place = (node: HTMLElement) => {
    width = node.offsetWidth || 250;
    // Focus for the keyboard, without a ring when opened by mouse.
    node.querySelector<HTMLElement>('[role="menuitemcheckbox"]')?.focus({ focusVisible: false } as FocusOptions);
  };
  async function onkeydown(e: KeyboardEvent, id: StatusItemId) {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    onchange(stepItem(saved, id, e.key === 'ArrowUp' ? -1 : 1));
    await tick();
    el?.querySelector<HTMLElement>(`[data-st="${id}"]`)?.focus();
  }
  const over = (e: DragEvent & { currentTarget: HTMLElement }, zone: StatusZone) => {
    if (!dragging) return;
    e.preventDefault();
    drop = { zone, before: dropAt(e.currentTarget, e.clientY, 'y', dragging).before?.dataset.st ?? '' };
  };
  const dropped = (e: DragEvent & { currentTarget: HTMLElement }, zone: StatusZone) => {
    if (!dragging) return;
    e.preventDefault();
    onchange(moveItem(saved, dragging, zone, dropAt(e.currentTarget, e.clientY, 'y', dragging).index));
    dragging = '';
  };
  $effect(() => {
    if (!dragging) drop = null;
  });
</script>

<svelte:document
  onpointerdowncapture={(e) => !el?.contains(e.target as Node) && onclose()}
  onkeydowncapture={(e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    onclose();
  }} />

<div
  bind:this={el}
  role="menu"
  aria-label="Status bar items"
  class="ui fixed z-1000 flex max-h-[min(520px,75vh)] w-62 flex-col text-xs" data-ds="pop"
  style:left={`${Math.max(8, Math.min(at.x - 12, innerWidth - width - 8))}px`}
  style:bottom={`${Math.max(8, innerHeight - at.y + 6)}px`}
  data-status-menu
  {@attach place}>
  <div class="overflow-y-auto p-1">
    {#each ZONES as z (z.id)}
      <div class={['rounded-md pb-0.5', drop?.zone === z.id && !drop.before && 'drop-after']} role="group" aria-label={z.label} ondragover={(e) => over(e, z.id)} ondrop={(e) => dropped(e, z.id)}>
        <div class="px-2 pb-0.5 pt-1.5" data-ds="label">{z.label}</div>
        {#if !layout[z.id].length}<div class={['mx-1 rounded-md px-2 py-1 text-2xs text-fg-3', dragging && 'outline-1 -outline-offset-1 outline-dashed outline-line-2']}>Drop here</div>{/if}
        {#each layout[z.id] as id (id)}
          {const on = $derived(!saved.hidden.includes(id))}
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={on}
            draggable="true"
            title="Click: show or hide · drag (or Alt+↑/↓): move"
            data-st={id}
            class={['group flex h-7 w-full items-center gap-1.5 rounded-md pl-1 pr-2 hover:bg-hover focus-visible:bg-hover focus-visible:outline-none!', !on && 'text-fg-3', drop?.zone === z.id && drop.before === id && 'drop-before']}
            onclick={() => onchange(showItem(saved, id, !on))}
            onkeydown={(e) => onkeydown(e, id)}
            ondragstart={(e) => ((dragging = id), e.dataTransfer?.setData('text/plain', id))}
            ondragend={() => (dragging = '')}>
            <svg viewBox="0 0 16 16" class="size-3.5 flex-none cursor-grab text-fg-3 opacity-50 group-hover:opacity-100" aria-hidden="true">{#each [4, 8, 12] as y (y)}<circle cx="6" cy={y} r="1.1" fill="currentColor" /><circle cx="10" cy={y} r="1.1" fill="currentColor" />{/each}</svg>
            <span class="truncate-1 flex-1">{labels[id]}</span>
            {#if on}<Icon name="check" size={13} class="text-primary" />{/if}
          </button>
        {/each}
      </div>
    {/each}
  </div>
  <div class="border-t border-line p-1">
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={words}
      class="flex h-7 w-full items-center gap-1.5 rounded-md px-2 hover:bg-hover focus-visible:bg-hover focus-visible:outline-none!"
      onclick={() => (railLabelsItem().run?.(), (words = appPreferences.get().railLabels))}>
      <span class="truncate-1 flex-1">{railLabelsItem().label}</span>
      {#if words}<Icon name="check" size={13} class="text-primary" />{/if}
    </button>
  </div>
  <div class="flex items-center gap-2 border-t border-line py-1.5 pl-2.5 pr-1.5 text-2xs text-fg-3">
    <span class="flex-1">Drag to move · click to hide</span>
    <Button variant="ghost" size="sm" title="Every item back in its place, all shown" data-reset onclick={() => onchange({ zones: {}, hidden: [] })}>Reset</Button>
  </div>
</div>

<style>
  /* Where a dragged item lands. */
  .drop-before {
    box-shadow: inset 0 2px 0 var(--mj-accent);
  }
  .drop-after {
    box-shadow: inset 0 -2px 0 var(--mj-accent);
  }
</style>
