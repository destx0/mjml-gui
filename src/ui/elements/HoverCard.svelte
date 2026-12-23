<!-- A component seen large, beside the panel: how it's written, what it is, how often the email uses it. -->
<script lang="ts">
  import { GROUPS, type ElementItem } from './catalog';
  import Paper from './Paper.svelte';
  import { portal } from './portal';
  import type { Previews } from './preview';

  type Props = { item: ElementItem; previews: Previews; drawn: number; used: number; at: { right: number; middle: number } };
  let { item, previews, drawn, used, at }: Props = $props();

  let height = $state(0);
  const top = $derived(Math.max(52, Math.min(window.innerHeight - height - 36, at.middle - height / 2)));
  const more = $derived([item.component?.note, used > 1 ? `Used ${used} times here.` : ''].filter(Boolean).join(' '));
</script>

<div
  class="ui pointer-events-none fixed z-[950] w-[280px] overflow-hidden rounded-lg bg-popover text-2xs shadow-pop"
  data-element-card
  style:right="{at.right}px"
  style:top="{top}px"
  bind:clientHeight={height}
  {@attach portal}>
  <Paper {item} {previews} {drawn} max={280} />
  {#if item.component}
    <div class="px-3 pb-2.5 pt-2">
      <code class="block text-2xs [overflow-wrap:anywhere]">&lt;<span class="text-primary">{item.component.tag}</span>{item.component.props.map((p) => ` ${p}`).join('')}&gt;</code>
      {#if more}<p class="mt-1 text-fg-2">{more}</p>{/if}
      {#if item.component.files}<p class="mt-1 text-fg-2">{GROUPS.find((g) => g.id === item.group)?.title}</p>{/if}
    </div>
  {/if}
</div>
