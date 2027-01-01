<!-- A template's emails side by side: every case in one inbox (those that look alike as one), or one case in every inbox. The bar below says which. -->
<script lang="ts">
  import Screen from './Screen.svelte';
  import { B, C, T, alikeCases, folderOf, placesOf } from './logic';
  import type { Prefs } from './prefs';
  import type { At, Problem, Review } from './types';

  type Props = { rv: Review; problems: Problem[]; screen: At; onopen: (at: At) => void; prefs: Prefs; /** One case in every inbox. */ every: boolean };
  let { rv, problems, screen, onopen, prefs, every }: Props = $props();

  const inbox = $derived(rv.inboxes.find((b) => b.id === screen.client) ?? rv.inboxes[0]);
  const groups = $derived(prefs.alike ? alikeCases(rv, screen.t, inbox.id) : rv.templates[screen.t].cases.map((_, c) => [c]));
  const waiting = (c: number, client: string) => problems.filter((p) => folderOf(p) === 'you' && placesOf(p).some((a) => a[T] === screen.t && a[C] === c && a[B] === client)).length;
  const wide = $derived({ s: [110, 170], m: [165, 250], l: [250, 400] }[prefs.thumbs]);
  const tall = $derived({ s: 150, m: 230, l: 360 }[prefs.thumbs]);
  const name = (c: number) => rv.templates[screen.t].cases[c];
</script>

{#snippet card(c: number, b: Review['inboxes'][number], title: string, same = 0, more = '')}
  {const w = $derived(b.width < 560 ? wide[0] : wide[1])}
  {const n = $derived(waiting(c, b.id))}
  <button type="button" class="block rounded-lg p-1.5 text-left hover:bg-hover" onclick={() => onopen({ ...screen, c, client: b.id })}>
    <Screen id={rv.id} round={rv.round} screen={{ ...screen, c, client: b.id }} inbox={b} dark={prefs.dark} zoom={w / b.width} {prefs} crop={tall} height={rv.cells[`${screen.t},${c}`]?.s?.[b.id]?.[1]} />
    <span class="mt-1.5 flex items-baseline gap-2 text-xs" style="width:{w}px"><span class="flex min-w-0 flex-1 gap-1.5" title={more}><span class="truncate-1 font-semibold text-fg">{title}</span>{#if same}<span class="flex-none text-fg-3">+{same}</span>{/if}</span>{#if n}<span class="text-2xs text-danger tabular-nums" title="Waiting for you">{n}</span>{/if}</span>
  </button>
{/snippet}

<div class="flex min-h-0 min-w-0 flex-1 flex-col bg-canvas">
  <div class="min-h-0 flex-1 overflow-auto p-2.5">
    <div class="flex flex-wrap items-start gap-1.5">
      {#if !every}
        {#each groups as g (g[0])}{@render card(g[0], inbox, name(g[0]), g.length - 1, g.map(name).join('\n'))}{/each}
      {:else}
        {#each rv.inboxes as b (b.id)}{@render card(screen.c, b, b.name)}{/each}
      {/if}
    </div>
  </div>
</div>
