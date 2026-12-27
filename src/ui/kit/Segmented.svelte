<!-- One of a few values, all visible (shadcn-svelte's toggle group, role="radio" items). The strip and the mark on the chosen one are the design system's. -->
<script lang="ts" generics="T extends string">
  import * as ToggleGroup from '$lib/components/ui/toggle-group';
  import { cn } from '$lib/utils';
  import type { UiIconName } from '../../icons';
  import Icon from './Icon.svelte';

  type Option = { value: T; label: string; title?: string; icon?: UiIconName };
  let {
    options,
    value,
    onchange,
    label,
    size = 'md',
    stretch = false,
  }: { options: Option[]; /** Not one of the options: none is chosen. */ value: T | ''; onchange: (value: T) => void; label?: string; size?: 'sm' | 'md'; stretch?: boolean } = $props();

  /** Radio buttons: an arrow key picks the one it moves to. */
  const follow = (e: KeyboardEvent) => {
    if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') {
      const root = e.currentTarget as HTMLElement;
      setTimeout(() => {
        const at = document.activeElement as HTMLElement | null;
        at && root.contains(at) && at.getAttribute('data-state') === 'off' && at.click();
      });
    }
  };
</script>

<ToggleGroup.Root
  type="single"
  aria-label={label}
  onkeydown={follow}
  bind:value={() => value, (next) => next && next !== value && onchange(next as T)}
  class={cn('mj-slide shrink-0', size === 'sm' ? 'h-(--ds-ctl-sm)' : 'h-(--ds-ctl)', stretch ? 'flex w-full' : 'inline-flex w-fit')}>
  {#each options as opt (opt.value)}
    <ToggleGroup.Item value={opt.value} title={opt.title} class={cn('h-full min-w-0 px-2.5 text-fg-2 hover:bg-transparent', size === 'sm' && 'text-2xs', stretch && 'flex-1 px-1')}>
      {#if opt.icon}<Icon name={opt.icon} size={14} />{/if}{opt.label}
    </ToggleGroup.Item>
  {/each}
</ToggleGroup.Root>
