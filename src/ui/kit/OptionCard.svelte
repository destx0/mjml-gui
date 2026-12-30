<!--
  A card to choose from a few or many (a Look, an icon pack, a theme): its
  picture, its name, a line about it. The chosen one has the accent's frame and
  a tick. In a `role="radiogroup"`; pointing at it with the mouse tries it.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import Icon from './Icon.svelte';

  type Props = Omit<HTMLButtonAttributes, 'name' | 'type' | 'children'> & { on: boolean; name: string; detail?: string; ontry?: () => void; onchoose: () => void; /** Its picture. */ children: Snippet };
  let { on, name, detail, ontry, onchoose, children, ...rest }: Props = $props();
</script>

<button
  type="button"
  role="radio"
  aria-checked={on}
  data-ds="option"
  class="flex min-w-0 flex-col gap-2 p-2 text-left"
  onpointerenter={(e) => e.pointerType === 'mouse' && ontry?.()}
  onclick={onchoose}
  {...rest}>
  {@render children()}
  <span class="flex flex-col px-0.5">
    <span class="flex items-center gap-2">
      <span class="truncate-1 min-w-0 flex-1 text-xs font-medium text-fg">{name}</span>
      {#if on}<Icon name="check" size={14} class="text-primary" />{/if}
    </span>
    {#if detail}<span class="text-2xs leading-snug text-fg-2">{detail}</span>{/if}
  </span>
</button>
