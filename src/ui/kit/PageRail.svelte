<!--
  A page's side rail: what to pick from (left) or what to set (right), beside
  the work. One width a job, so the work starts at the same place on every page.
-->
<script lang="ts" module>
  /** `nav`: names to go to. `tools`: controls. `list`: rows with something to read in them. */
  export type RailWidth = 'nav' | 'tools' | 'list';
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import { cn } from '$lib/utils';

  type Props = HTMLAttributes<HTMLElement> & {
    /** Its name for screen readers. */
    label: string;
    /** `nav` when it goes to places, `aside` when it doesn't. */
    as?: 'nav' | 'aside';
    side?: 'left' | 'right';
    width?: RailWidth;
    el?: HTMLElement | null;
    children: Snippet;
  };
  let { label, as = 'aside', side = 'left', width = 'nav', el = $bindable(), class: cls, children, ...rest }: Props = $props();

  const widths: Record<RailWidth, string> = { nav: 'w-60', tools: 'w-72', list: 'w-90 max-[1000px]:w-75' };
</script>

<svelte:element
  this={as}
  bind:this={el}
  aria-label={label}
  data-rail={width}
  data-ds="clip"
  class={cn('min-h-0 flex-none overflow-y-auto border-line-2 bg-chrome p-2', side === 'left' ? 'border-r-(length:--ds-line-w)' : 'border-l-(length:--ds-line-w)', widths[width], cls as string)}
  {...rest}>
  {@render children()}
</svelte:element>
