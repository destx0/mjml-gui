<!--
  What the agent points at: a line per mark, which goes to its place in the
  email, and its screenshots, small here and large on a click.
-->
<script lang="ts">
  import { shownUrl } from './api';
  import type { NumberedMark } from './logic';
  import type { Show, ShownPicture } from './types';

  type Props = { id: string; show: Show; marks: NumberedMark[]; lit?: number | null; onmark: (m: NumberedMark) => void };
  let { id, show, marks, lit = null, onmark }: Props = $props();

  let large = $state.raw<ShownPicture | null>(null);
  let dialog = $state<HTMLDialogElement>();
  const enlarge = (p: ShownPicture) => {
    large = p;
    dialog?.showModal();
  };
  let size = $state.raw<Record<string, [number, number]>>({});
  const place = (file: string, a: [number, number, number, number]) => {
    const [w, h] = size[file] ?? [1, 1];
    return `left:${(a[0] / w) * 100}%;top:${(a[1] / h) * 100}%;width:${(a[2] / w) * 100}%;height:${(a[3] / h) * 100}%`;
  };
</script>

{#snippet picture(p: ShownPicture, words: boolean)}
  <span class="relative block w-fit">
    <img src={shownUrl(id, p.file)} alt={p.label || 'Screenshot from your agent'} class={['block max-w-full', words ? 'h-auto' : 'max-h-56']} onload={(e) => { const img = e.currentTarget as HTMLImageElement; size = { ...size, [p.file]: [img.naturalWidth, img.naturalHeight] }; }} draggable="false" />
    {#if size[p.file]}
      {#each p.marks as m, i (i)}<i class="area" style={place(p.file, m.area)}>{#if words && m.label}<b class={[m.area[1] < 30 && 'under', m.area[0] > size[p.file][0] / 2 && 'end']}>{m.label}</b>{/if}</i>{/each}
    {/if}
  </span>
{/snippet}

{#if marks.length}
  <ol class="m-0 -mx-2 mt-1.5 list-none p-0" aria-label="Shown in the email">
    {#each marks as m (m.i)}
      <li>
        <button type="button" data-ds="row" aria-current={lit === m.i ? 'true' : undefined} disabled={m.lost} title={m.lost ? 'Not in this version of the email' : 'Show it in the email'} class="flex h-auto w-full items-start gap-2 px-2 py-1 text-left text-fg-2 disabled:opacity-50" onclick={() => onmark(m)}>
          <span class="n">{m.i + 1}</span><span class="[overflow-wrap:anywhere]">{m.label || 'Here'}</span>
        </button>
      </li>
    {/each}
  </ol>
{/if}
{#each show.pictures as p, i (i)}
  <figure class="mt-2">
    <button type="button" class="block max-w-full cursor-zoom-in overflow-hidden rounded-md" aria-label="Show {p.label || 'the screenshot'} larger" onclick={() => enlarge(p)}>{@render picture(p, false)}</button>
    {#if p.label || p.marks.some((m) => m.label)}<figcaption class="mt-1 text-2xs text-fg-3">{p.label || p.marks.map((m) => m.label).filter(Boolean).join('. ')}</figcaption>{/if}
  </figure>
{/each}

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dialog} aria-label={large?.label || 'Screenshot'} class="m-auto max-h-[94vh] max-w-[94vw] cursor-zoom-out overflow-auto border-0 bg-transparent p-0 backdrop:bg-black/70" onclose={() => (large = null)} onclick={() => dialog?.close()} onkeydown={(e) => e.stopPropagation()}>
  {#if large}{@render picture(large, true)}{/if}
</dialog>

<style>
  .n {
    flex: none;
    min-width: 16px;
    border-radius: 8px;
    background: #0b62c4;
    color: #fff;
    font: 600 10px/16px var(--font-sans, system-ui);
    text-align: center;
  }
  .area {
    position: absolute;
    border-radius: 3px;
    box-shadow: 0 0 0 2px #0b62c4, 0 0 0 4px #ffffffb0;
  }
  .area b {
    position: absolute;
    bottom: calc(100% + 5px);
    left: -2px;
    width: max-content;
    max-width: 260px;
    padding: 2px 7px;
    border-radius: 4px;
    background: #0b62c4;
    color: #fff;
    font: 600 12px/16px var(--font-sans, system-ui);
  }
  .area b.under {
    top: calc(100% + 5px);
    bottom: auto;
  }
  .area b.end {
    right: -2px;
    left: auto;
  }
</style>
