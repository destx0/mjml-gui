<!-- A button of a bar with a panel under it, closed by a click elsewhere or Esc. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '../../../ui/kit/Icon.svelte';

  type Props = { title: string; label: Snippet; children: Snippet; align?: 'left' | 'right'; width?: string; class?: string; [data: `data-${string}`]: unknown };
  let { title, label, children, align = 'left', width = '240px', class: cls = '', ...rest }: Props = $props();

  let open = $state(false);
  let root = $state<HTMLElement>();
  let button = $state<HTMLButtonElement>();

  const outside = (e: PointerEvent) => {
    if (open && !root?.contains(e.target as Node)) open = false;
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !open) return;
    e.preventDefault();
    e.stopPropagation();
    open = false;
    button?.focus();
  };
</script>

<svelte:document onpointerdowncapture={outside} onkeydowncapture={onKey} />
<svelte:window onblur={() => (open = false)} />

<div bind:this={root} class={['relative flex min-w-0', cls]} {...rest}>
  <button
    bind:this={button}
    type="button"
    {title}
    aria-expanded={open}
    aria-haspopup="true"
    class="flex h-6.5 min-w-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-fg-2 hover:bg-hover hover:text-fg aria-expanded:bg-raised-2 aria-expanded:text-fg"
    onclick={() => (open = !open)}>
    {@render label()}
    <Icon name="chevron" size={12} class="flex-none text-fg-3" />
  </button>
  <div
    hidden={!open}
    class={['absolute top-full z-30 mt-1 flex max-h-[calc(100vh-130px)] flex-col overflow-y-auto rounded-lg border border-line-2 bg-popover p-1.5 text-xs shadow-pop', align === 'left' ? 'left-0' : 'right-0']}
    style:width>
    {@render children()}
  </div>
</div>
