<!-- Every inbox side by side, at one scale, so they compare. A click opens one. -->
<script lang="ts">
  import type { Editor } from 'grapesjs';
  import { onMount } from 'svelte';
  import { isDarkPreview } from '../../darkMode';
  import { CLIENT_VARIANTS, type ClientVariant, darkWord } from '../clients';
  import { drawModel } from '../drawing.svelte';
  import type { Findings } from '../draw';
  import { arrange } from '../emulators';
  import { type StatusLine, statusOf } from '../ui';
  import Status from './Status.svelte';

  let { editor, html, onopen }: { editor: Editor; html: () => Promise<string>; onopen: (variant: ClientVariant) => void } = $props();

  const SCALE = 0.42;
  const TALLEST = 560;
  const AT_ONCE = 2;
  // svelte-ignore state_referenced_locally (the page makes a new grid for the other mode)
  const dark = isDarkPreview(editor);

  const cards = arrange(CLIENT_VARIANTS);
  const lines = $state<Record<string, StatusLine>>(Object.fromEntries(cards.map((v) => [v.id, { level: 'busy', text: 'Waiting…', title: '' }])));
  const heights = $state<Record<string, number>>({});
  const sheets: Record<string, HTMLElement> = {};
  const width = (v: ClientVariant) => Math.round(v.width * SCALE);
  const keep = (id: string) => (el: HTMLElement) => void (sheets[id] = el);

  const said = (f: Findings) =>
    [...f.diagnostics.map((d) => d.message), ...f.removed.map((r) => `${r.what}${r.count > 1 ? ` ×${r.count}` : ''}`)].slice(0, 12).join('\n') || 'No changes';

  onMount(() => {
    let gone = false;
    const queue = [...cards];
    const work = async () => {
      for (let v = queue.shift(); v && !gone; v = queue.shift()) {
        lines[v.id] = statusOf('drawing', null, null);
        try {
          const res = await drawModel(sheets[v.id], await html(), v, dark, () => gone);
          if (!res) return;
          const { findings, frame } = res.drawn;
          res.layer.style.transform = `scale(${SCALE})`;
          heights[v.id] = Math.round((frame?.offsetHeight || 200) * SCALE);
          lines[v.id] = { ...statusOf(findings.ready === 'error' ? 'error' : 'done', findings, findings.error), title: said(findings) };
        } catch (err) {
          if (!gone) lines[v.id] = statusOf('error', null, err instanceof Error ? err.message : String(err));
        }
      }
    };
    for (let i = 0; i < AT_ONCE; i++) void work();
    return () => void (gone = true);
  });
</script>

<div class="flex h-full flex-wrap content-start items-start gap-4.5 overflow-auto p-4.5 pb-10">
  {#each cards as v (v.id)}
    <button type="button" class="group flex flex-col gap-1.5 outline-none!" title="Open {v.name}" data-card={v.id} onclick={() => onopen(v)}>
      <span class="flex gap-2 text-2xs whitespace-nowrap"><span class="font-semibold">{v.name}</span><span class="text-fg-3 tabular-nums">{v.width}px{dark ? ` · ${darkWord(v)}` : ''}</span></span>
      <Status line={lines[v.id]} />
      <span class="pointer-events-none relative block max-h-140 min-h-20 overflow-hidden rounded-sm bg-white shadow-frame outline-offset-2 group-hover:[outline:var(--ds-focus)] group-focus-visible:[outline:var(--ds-focus)]" style:width="{width(v)}px">
        <span class="mjcp-sheet block! m-0! shadow-none!" style:width="{width(v)}px" style:height="{heights[v.id] ?? 200}px" {@attach keep(v.id)}></span>
        {#if heights[v.id] > TALLEST}<span class="absolute inset-x-0 bottom-0 h-10 bg-linear-to-b from-transparent to-black/20" data-cut></span>{/if}
      </span>
    </button>
  {/each}
</div>
