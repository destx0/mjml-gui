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
    /** Explicit width in px (for resizable rails); falls back to the preset `width` when omitted. */
    size?: number;
    el?: HTMLElement | null;
    children: Snippet;
  };
  let { label, as = 'aside', side = 'left', width = 'nav', size, el = $bindable(), class: cls, children, ...rest }: Props = $props();

  const widths: Record<RailWidth, string> = { nav: 'w-60', tools: 'w-72', list: 'w-90 max-[1000px]:w-75' };
  /** Phones: names to go to are a row over the work, to swipe through. */
  const ROW = 'max-[640px]:w-full max-[640px]:flex-row! max-[640px]:gap-1 max-[640px]:overflow-x-auto max-[640px]:overflow-y-hidden max-[640px]:border-r-0 max-[640px]:border-b-(length:--ds-line-w) max-[640px]:px-3 max-[640px]:[scrollbar-width:none] max-[640px]:*:w-auto! max-[640px]:*:flex-none';
</script>

<svelte:element
  this={as}
  bind:this={el}
  aria-label={label}
  data-rail={width}
  data-side={side}
  data-ds="clip"
  style:width={typeof size === 'number' && Number.isFinite(size) && size > 0 ? `${Math.round(size)}px` : undefined}
  class={cn('min-h-0 flex-none overflow-y-auto border-line-2 bg-chrome p-2', side === 'left' ? 'border-r-(length:--ds-line-w)' : 'border-l-(length:--ds-line-w)', !size && widths[width], as === 'nav' && ROW, cls as string)}
  {...rest}>
  {@render children()}
</svelte:element>
