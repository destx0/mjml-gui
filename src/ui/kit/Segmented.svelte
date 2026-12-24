<!-- A segmented control: one of a few values, all visible (shadcn-svelte's toggle group, role="radio" items). -->
<script lang="ts" generics="T extends string">
  import * as ToggleGroup from '$lib/components/ui/toggle-group';
  import { cn } from '$lib/utils';

  type Option = { value: T; label: string; title?: string };
  let {
    options,
    value,
    onchange,
    label,
    size = 'md',
    stretch = false,
  }: { options: Option[]; value: T; onchange: (value: T) => void; label?: string; size?: 'sm' | 'md'; stretch?: boolean } = $props();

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
  class={cn('mj-slide shrink-0 rounded-md bg-secondary p-0.5', stretch ? 'flex w-full' : 'inline-flex w-fit')}>
  {#each options as opt (opt.value)}
    <ToggleGroup.Item
      value={opt.value}
      title={opt.title}
      class={cn(
        'rounded-[5px] px-2.5 font-medium text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-raised-2 data-[state=on]:text-foreground data-[state=on]:shadow-[0_1px_2px_rgb(0_0_0/0.18)]',
        size === 'sm' ? 'h-5 min-w-0 text-2xs' : 'h-6 min-w-0 text-xs',
        stretch && 'flex-1',
      )}>{opt.label}</ToggleGroup.Item>
  {/each}
</ToggleGroup.Root>
