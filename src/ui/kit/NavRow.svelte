<!-- A place to go to, in a rail: a link with `href`, else a button. `current`: it is the one shown. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';
  import { cn } from '$lib/utils';
  import type { UiIconName } from '../../icons';
  import Icon from './Icon.svelte';

  type Props = Omit<HTMLButtonAttributes & HTMLAnchorAttributes, 'type' | 'href' | 'onclick'> & {
    href?: string;
    icon?: UiIconName;
    /** The place shown: `true`, or "page" for a page of its own. */
    current?: boolean | 'page';
    /** As tall as what's in it (two lines), not one row. */
    tall?: boolean;
    onclick?: (e: MouseEvent) => void;
    children: Snippet;
  };
  let { href, icon, current = false, tall = false, class: cls, children, ...rest }: Props = $props();
</script>

<svelte:element
  this={href === undefined ? 'button' : 'a'}
  {href}
  type={href === undefined ? 'button' : undefined}
  data-ds="row"
  aria-current={current === 'page' ? 'page' : current ? 'true' : undefined}
  class={cn(
    'flex w-full items-center gap-2.5 px-2 text-left text-xs whitespace-nowrap text-fg-2! no-underline! hover:text-fg! aria-[current]:font-medium aria-[current]:text-(--ds-row-on-ink)!',
    tall && 'py-1.5',
    cls as string,
  )}
  {...rest}>
  {#if icon}<Icon name={icon} size={15} class="text-fg-3" />{/if}
  {@render children()}
</svelte:element>
