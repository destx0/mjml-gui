<!-- The suggestions under a field. The field keeps the focus. -->
<script lang="ts">
  import type { Offer } from '../suggest';

  let { id, list, at, anchor, take, over }: { id: string; list: Offer[]; at: number; anchor: HTMLElement; take: (o: Offer) => void; over: (i: number) => void } = $props();

  const place = (pop: HTMLElement) => {
    document.body.append(pop);
    $effect(() => {
      void list;
      const r = anchor.getBoundingClientRect();
      const under = innerHeight - r.bottom - 12;
      const up = pop.scrollHeight > under && r.top > under;
      pop.style.left = `${Math.max(8, Math.min(r.left - 8, innerWidth - pop.offsetWidth - 8))}px`;
      pop.style[up ? 'bottom' : 'top'] = `${up ? innerHeight - r.top + 4 : r.bottom + 4}px`;
      pop.style[up ? 'top' : 'bottom'] = 'auto';
      pop.style.maxHeight = `${Math.min(236, Math.max(80, up ? r.top - 12 : under))}px`;
    });
    $effect(() => pop.children[at]?.scrollIntoView({ block: 'nearest' }));
    return () => pop.remove();
  };
</script>

<div {@attach place} {id} role="listbox" aria-label="Suggestions" data-ds="pop" class="ui fixed z-[1000] min-w-32 max-w-80 overflow-y-auto p-1 font-mono text-2xs">
  {#each list as o, i (o.text)}
    <!-- svelte-ignore a11y_click_events_have_key_events (the field has the keys) -->
    <div
      id="{id}-{i}"
      role="option"
      tabindex="-1"
      aria-selected={i === at}
      data-ds="row"
      class="flex h-6 cursor-pointer items-center gap-2 rounded-sm px-2 whitespace-nowrap"
      onpointerdown={(e) => e.preventDefault()}
      onpointermove={() => i !== at && over(i)}
      onclick={() => take(o)}>
      {#if o.color}<span class="insp-swatch" style:--sw={o.color}></span>{/if}
      <span class="truncate-1">{o.text}</span>
      {#if o.detail}<span class="ml-auto pl-3 text-fg-3">{o.detail}</span>{/if}
    </div>
  {/each}
</div>
