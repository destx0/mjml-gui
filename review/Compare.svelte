<!-- Before and after of one screen: side by side, with a slider, or flicking between them. -->
<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import Screen from './Screen.svelte';
  import type { Mark } from './logic';
  import type { Scene } from './types';

  type Props = Omit<ComponentProps<typeof Screen>, 'round' | 'marks' | 'height'> & {
    before: number;
    after: number;
    how: 'side' | 'slider' | 'flick' | 'after';
    marks: (scene: Scene, old: boolean) => Mark[];
    heights: [number | undefined, number | undefined];
    /** What is shown while flicking; the page's key turns it too. */
    old: boolean;
    onold: (old: boolean) => void;
    status?: { text: string; class: string };
    /** Its name is above it already. */
    named?: boolean;
  };
  let { before, after, how, marks, heights, old, onold, status, onpick, onready, named = false, ...rest }: Props = $props();

  let at = $state(50);
  const w = $derived(rest.inbox.width * rest.zoom);
</script>

{#snippet cap(name: string, more?: { text: string; class: string })}
  <div class="mb-1.5 flex h-5 items-baseline gap-2 text-2xs text-fg-3"><b class="font-semibold text-fg">{name}</b>{#if more}<span class={more.class}>{more.text}</span>{/if}</div>
{/snippet}

{#if how === 'side'}
  <figure>{@render cap('Before')}<Screen {...rest} bare round={before} height={heights[0]} marks={(s) => marks(s, true)} reveal={false} /></figure>
  <figure>{@render cap('After', status)}<Screen {...rest} {onpick} {onready} round={after} height={heights[1]} marks={(s) => marks(s, false)} /></figure>
{:else if how === 'slider'}
  <figure>
    <figcaption class="mb-1.5 flex h-5 items-baseline justify-between gap-2 text-2xs text-fg-3" style="width:{w}px"><b class="font-semibold text-fg">Before</b>{#if status}<span class={status.class}>{status.text}</span>{/if}<b class="font-semibold text-fg">After</b></figcaption>
    <div class="relative" style="width:{w}px">
      <Screen {...rest} {onready} round={after} height={heights[1]} marks={(s) => marks(s, false)} />
      <div class="absolute inset-0 overflow-hidden" style="clip-path:inset(0 {100 - at}% 0 0)"><Screen {...rest} bare reveal={false} round={before} height={heights[0]} marks={(s) => marks(s, true)} /></div>
      <span class="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-[#0b62c4]" style="left:{at}%"></span>
      <input type="range" min="0" max="100" step="0.5" bind:value={at} aria-label="Before and after" class="slide" />
    </div>
  </figure>
{:else}
  <figure>
    {#if how === 'flick'}
      <figcaption class="mb-1.5 flex h-5 items-center gap-2 text-2xs text-fg-3">
        <button type="button" class="font-semibold text-fg underline decoration-dotted underline-offset-3" title="Show the other one (B)" onclick={() => onold(!old)}>{old ? 'Before' : 'After'}</button>
        {#if status && !old}<span class={status.class}>{status.text}</span>{/if}
      </figcaption>
      <!-- Both are there: turning is instant. -->
      <div class="grid *:col-start-1 *:row-start-1 *:self-start">
        <div class={[old && 'invisible']}><Screen {...rest} {onpick} {onready} round={after} height={heights[1]} marks={(s) => marks(s, false)} /></div>
        <div class={[!old && 'invisible']}><Screen {...rest} reveal={false} round={before} height={heights[0]} marks={(s) => marks(s, true)} /></div>
      </div>
    {:else}
      {#if before >= 1 || status || !named}{@render cap(before < 1 ? rest.inbox.name : 'After', status)}{/if}<Screen {...rest} {onpick} {onready} round={after} height={heights[1]} marks={(s) => marks(s, false)} />
    {/if}
  </figure>
{/if}

<style>
  .slide {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: ew-resize;
    touch-action: pan-y;
  }
  .slide:focus-visible {
    opacity: 1;
    appearance: none;
    background: none;
  }
</style>
