<!--
  One element of the panel, to drag onto the email or click: the editor starts
  both from `data-mah-block`. `look`: a drawing with its name under it, just
  its drawing, its name alone, a line, or a picture.
-->
<script lang="ts">
  import { GROUPS, type ElementItem } from './catalog';
  import Paper from './Paper.svelte';
  import type { Previews } from './preview';
  import { specimen } from './specimens';

  type Props = {
    item: ElementItem;
    previews: Previews;
    drawn: number;
    look: 'tile' | 'block' | 'shape' | 'chip' | 'row' | 'picture';
    /** Its whole name, where there's room. */
    full?: boolean;
    max?: number;
    /** Says what it is by itself: no card will. */
    told?: boolean;
    /** Enter in the search adds it. */
    first?: boolean;
  };
  let { item, previews, drawn, look, full = false, max, told = false, first = false }: Props = $props();

  const name = $derived(full ? item.label : item.short);
  const group = $derived(GROUPS.find((g) => g.id === item.group));
  const title = $derived.by(() => {
    if (!item.component) return `${item.label}: drag onto the email, or click to insert after the selection`;
    if (!told) return undefined;
    return [item.component.note, item.component.files && group?.title].filter(Boolean).join('\n') || `<${item.component.tag}>`;
  });
  const LOOKS = {
    tile: 'flex min-w-0 flex-col items-center gap-[3px] rounded-md py-[5px] hover:bg-hover',
    block: 'flex min-w-0 flex-col items-center gap-1.5 rounded-md bg-raised pb-2 pt-2.5 hover:bg-raised-2',
    shape: 'grid min-w-0 place-items-center rounded-md py-1.5 hover:bg-hover',
    chip: 'rounded-md bg-raised px-[7px] py-1 hover:bg-raised-2',
    row: 'flex min-w-0 items-center gap-1.5 rounded-md py-[3px] pl-1 hover:bg-hover',
    picture: 'group mb-2.5 block w-full break-inside-avoid rounded-sm',
  };
  const drawing = $derived(specimen(item.key) || item.media);
</script>

<button
  type="button"
  draggable="true"
  class={['select-none active:bg-primary-soft', LOOKS[look], first && (look === 'picture' ? '[&>[data-paper]]:outline-2' : 'bg-active')]}
  data-mah-block={item.id}
  {title}
  aria-label={look === 'shape' ? item.label : undefined}>
  {#if look === 'picture'}
    <Paper {item} {previews} {drawn} {max} class="rounded-sm outline-primary group-hover:outline-2" />
    <span class="truncate-1 block pt-1 text-fg-2 group-hover:text-fg">{name}</span>
  {:else if look === 'chip'}
    {name}
  {:else if item.component}
    <Paper {item} {previews} {drawn} thumb={{ width: 31, height: 22 }} class="flex-none rounded-[2px]" />
    <span class="truncate-1 min-w-0">{name}</span>
  {:else}
    <span class={['flex-none text-fg-2 [&>svg]:block [&>svg]:size-full', look === 'block' ? 'h-[34px] w-12' : look === 'row' ? 'h-[22px] w-[31px]' : 'h-6 w-[34px]']}>{@html drawing}</span>
    {#if look !== 'shape'}<span class="truncate-1 max-w-full">{name}</span>{/if}
  {/if}
</button>
