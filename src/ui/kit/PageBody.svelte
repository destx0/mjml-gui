<!--
  A page's work area: it scrolls, and what's in it stands 32px from the top and
  40px from the sides on every page. `column`: how wide the content may get.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import { cn } from '$lib/utils';
  import PageTitle from './PageTitle.svelte';

  type Props = HTMLAttributes<HTMLElement> & {
    title?: string;
    /** The content's own classes: a `max-w-…`, and `mx-auto` to centre it. */
    column?: string;
    el?: HTMLElement | null;
    children: Snippet;
  };
  let { title, column, el = $bindable(), class: cls, children, ...rest }: Props = $props();
</script>

<main bind:this={el} class={cn('min-h-0 min-w-0 flex-1 overflow-y-auto bg-ground', cls as string)} {...rest}>
  <div class={cn('px-10 pb-16 pt-8 max-[760px]:px-4 max-[760px]:pt-4', column)} data-page-body>
    {#if title}<PageTitle class="mb-5">{title}</PageTitle>{/if}
    {@render children()}
  </div>
</main>
