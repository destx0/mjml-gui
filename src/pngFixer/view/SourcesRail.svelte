<!--
  The sources: every image dropped, pasted or picked, as it will save
  (thumbnail at the output size). Delete removes the focused one.
-->
<script lang="ts">
  import { context } from '../../core/contextMenu';
  import Icon from '../../ui/kit/Icon.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import Kbd from '../../ui/kit/Kbd.svelte';
  import PageRail from '../../ui/kit/PageRail.svelte';
  import { isIdentity } from '../geometry';
  import type { Fixer } from '../fixer.svelte';
  import { render } from '../render';
  import type { Source } from '../render';

  let { fixer, onPick, widthPx }: { fixer: Fixer; onPick: () => void; widthPx?: number } = $props();

  let list = $state<HTMLElement>();
  const mod = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';

  /** Draw a source's output into its thumbnail canvas (redrawn when it or the settings change). */
  const thumb = (s: Source) => (canvas: HTMLCanvasElement) => {
    const S = fixer.S;
    const k = Math.min(1, 68 / Math.max(S.w, S.h));
    // Reading the placement tracks every setting and the image's own changes.
    void [fixer.placeOf(s), S.bg, S.crisp];
    render(S, s, canvas, k);
    const shown = 34 / Math.max(S.w, S.h);
    canvas.style.width = `${Math.max(2, S.w * shown)}px`;
    canvas.style.height = `${Math.max(2, S.h * shown)}px`;
  };

  function remove(i: number) {
    fixer.remove(i);
    queueMicrotask(() => (list?.children[Math.max(0, Math.min(i, fixer.sources.length - 1))] as HTMLElement | undefined)?.focus());
  }
</script>

<PageRail label="Sources" size={widthPx} class={['flex flex-col overflow-hidden p-0', !widthPx && 'max-h-56 w-full border-r-0 border-b-(length:--ds-line-w)'].join(' ')}>
  <div class="flex h-10 shrink-0 items-center justify-between pl-4 pr-2">
    <h2 data-ds="label">
      Sources {#if fixer.sources.length}<span class="ml-1 font-normal text-fg-3 tabular">{fixer.sources.length}</span>{/if}
    </h2>
    <IconButton icon="plus" size="sm" label="Add PNGs" onclick={onPick} />
  </div>

  <div bind:this={list} class="min-h-0 flex-1 overflow-auto px-2" role="listbox" aria-label="Sources" data-sources>
    {#each fixer.sources as s, i (s.id)}
      <div
        role="option"
        tabindex="0"
        aria-selected={i === fixer.current}
        data-ds="row"
        class="group grid cursor-pointer grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-2.5 px-2 py-1.5"
        onclick={() => fixer.select(i)}
        {@attach context(() => (fixer.select(i), null))}
        onkeydown={(e) => {
          if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault();
            e.stopPropagation();
            remove(i);
          } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fixer.select(i);
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            const to = Math.max(0, Math.min(fixer.sources.length - 1, i + (e.key === 'ArrowUp' ? -1 : 1)));
            fixer.select(to);
            (list?.children[to] as HTMLElement | undefined)?.focus();
          }
        }}>
        <div class="grid size-10 place-items-center rounded-sm bg-[conic-gradient(#e4e4e4_25%,#fff_0_50%,#e4e4e4_0_75%,#fff_0)] bg-[length:8px_8px]">
          <canvas {@attach thumb(s)} class="[image-rendering:pixelated]"></canvas>
        </div>
        <div class="min-w-0">
          <div class="truncate-1" title={s.name}>{s.name}</div>
          <div class="truncate-1 text-2xs text-fg-3 tabular">
            {s.img.width} × {s.img.height}{#if s.moved || !isIdentity(s.t)}<span class="text-primary" title="Resized, turned or moved by hand">{' · edited'}</span>{/if}{#if fixer.placeOf(s).clipped}<span class="text-warn" title="Part of the image falls outside the canvas and will be cut off">{' · clipped'}</span>{/if}
          </div>
        </div>
        <IconButton
          icon="close"
          size="sm"
          label="Remove {s.name}"
          class="opacity-0 group-hover:opacity-100 group-aria-selected:opacity-100 focus-visible:opacity-100"
          onclick={(e) => {
            e.stopPropagation();
            remove(i);
          }} />
      </div>
    {/each}
  </div>

  <button
    type="button"
    class="m-2 flex shrink-0 items-center gap-3 rounded-md border border-dashed border-line-2 px-3 py-2.5 text-left text-2xs text-fg-2 transition-colors duration-(--ds-fast) hover:border-fg-3 hover:bg-hover"
    title="Choose PNGs"
    onclick={onPick}>
    <Icon name="upload" size={18} class="text-fg-2" />
    <span>
      <b class="block text-xs font-medium text-fg">Drop PNGs here</b>
      or paste with <Kbd>{mod}</Kbd> <Kbd>V</Kbd>
    </span>
  </button>
</PageRail>
