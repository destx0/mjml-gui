<!-- What a page, or a part of a long one, is called: 19px in the Look's heading letters. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import { cn } from '$lib/utils';

  type Props = HTMLAttributes<HTMLHeadingElement> & { level?: 1 | 2; children: Snippet };
  let { level = 2, class: cls, children, ...rest }: Props = $props();
</script>

<svelte:element this={`h${level}`} class={cn('text-xl font-semibold tracking-tight text-balance text-fg', cls as string)} {...rest}>{@render children()}</svelte:element>
