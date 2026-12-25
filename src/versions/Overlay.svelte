<!-- A full-screen view over everything: title, its tools, close (Esc). -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import IconButton from '../ui/kit/IconButton.svelte';
  import { floatingLayerOpen } from '../ui/kit/layers';

  type Props = { title: string; sub: string; close: () => void; tools?: Snippet; children: Snippet };
  let { title, sub, close, tools, children }: Props = $props();

  const mount = (root: HTMLElement) => {
    const before = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      // Esc closes the code's search box first.
      if (e.key !== 'Escape' || floatingLayerOpen() || root.querySelector('.find-widget.visible')) return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    document.addEventListener('keydown', onKey, true);
    root.querySelector<HTMLElement>('[data-close] button, button[data-close]')?.focus();
    return () => {
      document.removeEventListener('keydown', onKey, true);
      if (before?.isConnected) before.focus();
    };
  };
</script>

<div class="ui fixed inset-0 z-[950] flex flex-col bg-canvas text-xs text-fg" role="dialog" aria-modal="true" aria-label={title} data-version-overlay {@attach mount}>
  <header class="flex h-11 flex-none items-center gap-3 border-b border-line-2 bg-chrome pl-4 pr-2">
    <div class="flex min-w-0 flex-1 items-baseline gap-2.5">
      <h1 class="truncate-1 text-base font-semibold tracking-tight">{title}</h1>
      <span class="truncate-1 min-w-0 flex-shrink-[2] text-fg-3">{sub}</span>
    </div>
    {#if tools}{@render tools()}{/if}
    <span data-close><IconButton icon="close" label="Close (Esc)" onclick={close} /></span>
  </header>
  <div class="flex min-h-0 flex-1 max-[760px]:flex-col">{@render children()}</div>
</div>
