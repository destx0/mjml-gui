<!-- A place with nothing in it yet, or nothing left after a search: a picture, what it is, one line, and the one thing to do. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import { cn } from '$lib/utils';
  import type { UiIconName } from '../../icons';
  import Icon from './Icon.svelte';
  import Scene from './Scene.svelte';
  import type { SceneName } from './scenes';

  type Props = Omit<HTMLAttributes<HTMLDivElement>, 'title'> & {
    /** A drawing … */
    scene?: SceneName;
    /** Among other things on a page: a smaller drawing. */
    small?: boolean;
    /** … or, in a small place, an icon. */
    icon?: UiIconName;
    title: string;
    text?: string;
    /** The button. */
    children?: Snippet;
  };
  let { scene, small = false, icon, title, text, class: cls, children, ...rest }: Props = $props();
</script>

<div class={cn('mx-auto flex max-w-80 flex-col items-center py-12 text-center', cls as string)} data-empty {...rest}>
  {#if scene}<Scene name={scene} size={small ? 88 : 120} class={small ? 'mb-3' : 'mb-5'} />{:else if icon}<Icon name={icon} size={28} class="mb-3 text-fg-3" />{/if}
  <h2 class="text-lg font-semibold text-balance text-fg">{title}</h2>
  {#if text}<p class="mt-1.5 text-pretty text-fg-2">{text}</p>{/if}
  {#if children}<div class="mt-5 flex flex-wrap items-center justify-center gap-3">{@render children()}</div>{/if}
</div>
