<!-- A square ghost button with one icon; the label is its tooltip and accessible name. -->
<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import { Button as UiButton } from '$lib/components/ui/button';
  import { cn } from '$lib/utils';
  import type { UiIconName } from '../../icons';
  import Icon from './Icon.svelte';

  type Props = HTMLButtonAttributes & { icon: UiIconName; label: string; size?: 'sm' | 'md'; el?: HTMLElement | null | undefined };
  let { icon, label, size = 'md', class: cls = '', type = 'button', el = $bindable(), ...rest }: Props = $props();
</script>

<UiButton
  bind:ref={() => el ?? null, (v) => (el = v as typeof el)}
  {type}
  variant="ghost"
  size={size === 'sm' ? 'icon-sm' : 'icon'}
  title={label}
  aria-label={label}
  class={cn('text-muted-foreground aria-pressed:bg-accent aria-pressed:text-foreground', cls)}
  {...rest as Record<string, unknown>}>
  <Icon name={icon} size={size === 'sm' ? 14 : 16} />
</UiButton>
