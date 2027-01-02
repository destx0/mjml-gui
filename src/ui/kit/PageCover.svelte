<!--
  What stands where a page will be while it is fetched: the header, already the
  one it will have, and the page's own outline. The outline waits a moment
  (`.mj-bones`, feel.ts): most pages are here before it shows.
-->
<script lang="ts" module>
  import type { WarmId } from '../../core/warm';
  import type { UiIconName } from '../../icons';

  /** What the header says, and how the page is divided: its rail, in px, and what the middle holds. */
  const PAGES: Record<WarmId, { title: string; icon?: UiIconName; rail?: number; right?: number; body: 'rows' | 'text' | 'stage' | 'email' | 'code'; tabless?: boolean }> = {
    settings: { title: 'Settings', icon: 'settings', rail: 240, body: 'rows', tabless: true },
    compat: { title: 'Compatibility', icon: 'guide', rail: 360, body: 'text' },
    releases: { title: 'Release log', icon: 'release', rail: 240, body: 'text' },
    png: { title: 'PNG fixer', icon: 'tImage', rail: 240, right: 288, body: 'stage' },
    forensics: { title: 'Email forensics', icon: 'inspect', body: 'stage' },
    final: { title: 'Final Touch', icon: 'star', right: 288, body: 'code' },
    review: { title: 'Review', icon: 'review', rail: 280, right: 304, body: 'email' },
    send: { title: 'Send', icon: 'send', rail: 240, body: 'email' },
    studio: { title: 'Studio', icon: 'studio', rail: 190, body: 'code' },
    editor: { title: 'Email', icon: 'mail', right: 300, body: 'email' },
  };
</script>

<script lang="ts">
  import AppHeader from './AppHeader.svelte';
  import Icon from './Icon.svelte';

  type Props = {
    kind: WarmId;
    /** What is being opened, where that isn't the page itself. */
    label?: string;
    onClose?: () => void;
  };
  let { kind, label, onClose }: Props = $props();
  const page = $derived(PAGES[kind]);
  /** Uneven, as names and sentences are. */
  const WIDTHS = [62, 84, 48, 73, 56, 90, 66, 42, 78];
</script>

{#snippet lines(n: number)}
  {#each WIDTHS.slice(0, n) as w, i (i)}<i class="mj-bone h-2.5" style:width="{w}%"></i>{/each}
{/snippet}

<AppHeader title={label ?? page.title} icon={page.icon} tabless={page.tabless} onMenu={() => undefined} {onClose} closeLabel="Close" />
<div class="mj-bones flex min-h-0 overflow-hidden" role="status" aria-label="Opening {label ?? page.title}">
  {#if page.rail}
    <div class="flex flex-none flex-col gap-5 border-r border-line bg-chrome px-4 py-5" style:width="{page.rail}px">{@render lines(9)}</div>
  {/if}
  <div class={['flex min-w-0 flex-1 justify-center overflow-hidden', page.body === 'email' ? 'bg-canvas pt-6' : page.body === 'code' ? '' : 'bg-ground px-10 pt-8']}>
    {#if page.body === 'email'}
      <div class="relative grid h-full w-[min(640px,80%)] place-items-center">
        <i class="mj-bone absolute inset-0 rounded-none"></i>
        {#if label}<span class="late relative flex max-w-full items-center gap-2.5 px-6 text-fg-2"><Icon name="spinner" size={16} /><span class="truncate-1">Opening {label}…</span></span>{/if}
      </div>
    {:else if page.body === 'code'}
      <div class="flex w-2/5 flex-none flex-col gap-3.5 border-r border-line px-6 py-5">{@render lines(9)}</div>
      <div class="flex min-w-0 flex-1 justify-center bg-canvas pt-6"><i class="mj-bone h-full w-3/4 rounded-none"></i></div>
    {:else if page.body === 'stage'}
      <div class="mt-24 flex w-64 flex-col items-center gap-4"><i class="mj-bone size-24"></i>{@render lines(2)}</div>
    {:else}
      <div class="flex w-full max-w-170 flex-col">
        <i class="mj-bone mb-9 h-5 w-44"></i>
        {#each WIDTHS.slice(0, 7) as w, i (i)}
          {#if page.body === 'rows'}
            <div class="mb-7 flex items-center justify-between gap-10">
              <div class="flex flex-1 flex-col gap-2.5"><i class="mj-bone h-2.5" style:width="{w / 2}%"></i><i class="mj-bone h-2 opacity-60" style:width="{w}%"></i></div>
              <i class="mj-bone h-7 w-36"></i>
            </div>
          {:else}
            <i class="mj-bone mb-4 h-2.5" style:width="{w}%"></i>
          {/if}
        {/each}
      </div>
    {/if}
  </div>
  {#if page.right}
    <div class="flex flex-none flex-col gap-5 border-l border-line bg-chrome px-4 py-5" style:width="{page.right}px">{@render lines(8)}</div>
  {/if}
</div>

<style>
  /* In words as well, once it is worth reading. */
  .late { animation: mj-fade 0.2s ease-out 0.7s both; }
</style>
