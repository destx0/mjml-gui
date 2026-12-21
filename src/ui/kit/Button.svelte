<!--
  The one button (shadcn-svelte's, src/lib/components/ui/button). primary: the
  page's main action (one per view). secondary: everything else that does
  something. ghost: quiet tools in bars. danger: destructive.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import { Button as UiButton } from '$lib/components/ui/button';
  import { cn } from '$lib/utils';
  import type { UiIconName } from '../../icons';
  import Icon from './Icon.svelte';

  type Props = HTMLButtonAttributes & {
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
    size?: 'sm' | 'md';
    icon?: UiIconName;
    children?: Snippet;
    el?: HTMLElement | null | undefined;
  };
  let { variant = 'secondary', size = 'md', icon, children, class: cls = '', type = 'button', el = $bindable(), ...rest }: Props = $props();

  const variants = { primary: 'default', secondary: 'secondary', ghost: 'ghost', danger: 'destructive' } as const;
</script>

<UiButton
  bind:ref={() => el ?? null, (v) => (el = v as typeof el)}
  {type}
  variant={variants[variant]}
  size={size === 'sm' ? 'sm' : 'default'}
  class={cn(variant === 'ghost' && 'text-fg-2 aria-pressed:bg-accent aria-pressed:text-foreground', cls)}
  {...rest as Record<string, unknown>}>
  {#if icon}<Icon name={icon} size={size === 'sm' ? 13 : 15} />{/if}
  {#if children}{@render children()}{/if}
</UiButton>
