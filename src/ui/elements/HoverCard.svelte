<!--
  An element seen large, beside the panel, list or menu it is pointed at in:
  what it looks like in this project's styles, its name, what it is for. A
  component also says how it's written and how often the email uses it.
-->
<script lang="ts">
  import { GROUPS, type ElementItem } from './catalog';
  import { EXAMPLES } from './examples';
  import Paper from './Paper.svelte';
  import { portal } from './portal';
  import type { Previews } from './preview';

  /** `right` (or `left`): its distance from that side of the window; `middle`: beside this. */
  type Props = { item: ElementItem; previews: Previews; drawn: number; used: number; at: { right?: number; left?: number; middle: number }; note?: string };
  let { item, previews, drawn, used, at, note }: Props = $props();

  let height = $state(0);
  const top = $derived(Math.max(8, Math.min(window.innerHeight - height - 36, at.middle - height / 2)));
  const example = $derived(item.component ? undefined : EXAMPLES[item.key]);
  const more = $derived([item.component?.note, example?.about, used > 1 ? `Used ${used} times here.` : ''].filter(Boolean).join(' '));
</script>

<div
  class="ui card pointer-events-none fixed z-[3100] w-[280px] overflow-hidden rounded-lg bg-popover text-2xs shadow-pop"
  data-element-card={item.id}
  role="tooltip"
  style:right={at.right === undefined ? undefined : `${at.right}px`}
  style:left={at.left === undefined ? undefined : `${at.left}px`}
  style:top="{top}px"
  bind:clientHeight={height}
  {@attach portal}>
  {#if example?.code}
    <pre class="bg-raised px-3 py-2.5 font-mono text-2xs whitespace-pre-wrap text-fg">{example.code}</pre>
  {:else}
    <Paper {item} {previews} {drawn} max={260} />
  {/if}
  <div class="px-3 pb-2.5 pt-2">
    {#if item.component}
      <code class="block text-2xs [overflow-wrap:anywhere]">&lt;<span class="text-primary">{item.component.tag}</span>{item.component.props.map((p) => ` ${p}`).join('')}&gt;</code>
    {:else}
      <span class="block text-xs font-semibold">{item.label}</span>
    {/if}
    {#if more}<p class="mt-1 text-fg-2">{more}</p>{/if}
    {#if item.component?.files}<p class="mt-1 text-fg-2">{GROUPS.find((g) => g.id === item.group)?.title}</p>{/if}
    {#if note}<p class="mt-1 text-fg-2">{note}</p>{/if}
  </div>
</div>

<style>
  .card {
    animation: mj-fade var(--mj-mid) ease-out;
  }
</style>
