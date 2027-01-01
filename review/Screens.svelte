<!-- A template's emails side by side: every case in one inbox (those that look alike as one), or one case in every inbox. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Segmented from '../src/ui/kit/Segmented.svelte';
  import Select from '../src/ui/kit/Select.svelte';
  import Switch from '../src/ui/kit/Switch.svelte';
  import Row from './Row.svelte';
  import Screen from './Screen.svelte';
  import Side from './Side.svelte';
  import { B, C, T, alikeCases, folderOf, placesOf } from './logic';
  import type { Prefs } from './prefs';
  import type { At, Problem, Review } from './types';

  type Props = { rv: Review; problems: Problem[]; screen: At; onscreen: (at: At) => void; onopen: (at: At) => void; prefs: Prefs; set: (p: Partial<Prefs>) => void; /** How the review stands, on top of the sidebar. */ top: Snippet<[boolean]> };
  let { rv, problems, screen, onscreen, onopen, prefs, set, top }: Props = $props();

  let by = $state<'cases' | 'inboxes'>('cases');
  const inbox = $derived(rv.inboxes.find((b) => b.id === screen.client) ?? rv.inboxes[0]);
  const groups = $derived(prefs.alike ? alikeCases(rv, screen.t, inbox.id) : rv.templates[screen.t].cases.map((_, c) => [c]));
  const waiting = (c: number, client: string) => problems.filter((p) => folderOf(p) === 'you' && placesOf(p).some((a) => a[T] === screen.t && a[C] === c && a[B] === client)).length;
  const wide = $derived({ s: [110, 170], m: [165, 250], l: [250, 400] }[prefs.thumbs]);
  const tall = $derived({ s: 150, m: 230, l: 360 }[prefs.thumbs]);
  const name = (c: number) => rv.templates[screen.t].cases[c];
</script>

{#snippet card(c: number, b: Review['inboxes'][number], title: string, more: string)}
  {const w = $derived(b.width < 560 ? wide[0] : wide[1])}
  {const n = $derived(waiting(c, b.id))}
  <button type="button" class="block rounded-lg p-1.5 text-left hover:bg-hover" onclick={() => onopen({ ...screen, c, client: b.id })}>
    <Screen id={rv.id} round={rv.round} screen={{ ...screen, c, client: b.id }} inbox={b} dark={prefs.dark} zoom={w / b.width} {prefs} crop={tall} height={rv.cells[`${screen.t},${c}`]?.s?.[b.id]?.[1]} />
    <span class="mt-1.5 flex items-baseline gap-2 text-xs" style="width:{w}px"><span class="truncate-1 flex-1 font-semibold text-fg">{title}</span>{#if n}<span class="text-2xs text-danger tabular-nums" title="Waiting for you">{n}</span>{/if}</span>
    {#if more}<span class="line-clamp-2 block text-2xs text-fg-3" style="width:{w}px">{more}</span>{/if}
  </button>
{/snippet}

{#snippet templates(cls: string)}<Select label="Template" class={cls} value={String(screen.t)} options={rv.templates.map((t, i) => ({ value: String(i), label: t.name }))} onchange={(v) => onscreen({ ...screen, t: Number(v), c: Math.min(screen.c, rv.templates[Number(v)].cases.length - 1) })} />{/snippet}
{#snippet what()}<Segmented size="sm" label="Show" value={by} options={[{ value: 'cases', label: 'All cases' }, { value: 'inboxes', label: 'All inboxes' }]} onchange={(v) => (by = v)} />{/snippet}
{#snippet one(cls: string)}
  {#if by === 'cases'}<Select label="Inbox" class={cls} value={inbox.id} options={rv.inboxes.map((b) => ({ value: b.id, label: b.name }))} onchange={(v) => onscreen({ ...screen, client: v })} />
  {:else}<Select label="Test case" class={cls} value={String(screen.c)} options={rv.templates[screen.t].cases.map((c, i) => ({ value: String(i), label: c }))} onchange={(v) => onscreen({ ...screen, c: Number(v) })} />{/if}
{/snippet}

<div class="flex min-h-0 min-w-0 flex-1 flex-col bg-canvas">
  {#if !prefs.side}<div class="flex flex-none flex-wrap items-center gap-1.5 px-3 pt-2">{#if rv.templates.length > 1}{@render templates('max-w-44')}{/if}{@render what()}{@render one('max-w-44')}</div>{/if}
  <div class="min-h-0 flex-1 overflow-auto p-2.5">
    <div class="flex flex-wrap items-start gap-1.5">
      {#if by === 'cases'}
        {#each groups as g (g[0])}{@render card(g[0], inbox, name(g[0]), g.length > 1 ? `and ${g.slice(1, 4).map(name).join(', ')}${g.length > 4 ? `, ${g.length - 4} more` : ''}` : '')}{/each}
      {:else}
        {#each rv.inboxes as b (b.id)}{@render card(screen.c, b, b.name, '')}{/each}
      {/if}
    </div>
  </div>
</div>
{#if prefs.side}
  <Side>
    {@render top(false)}
    <section aria-label="Shown">
      {#if rv.templates.length > 1}<Row label="Template">{@render templates('w-full')}</Row>{/if}
      <Row label="Show">{@render what()}</Row>
      <Row label={by === 'cases' ? 'Inbox' : 'Case'}>{@render one('w-full')}</Row>
      {#if by === 'cases'}<Row label="Group" title="Cases that look the same are shown once"><Switch label="Cases that look the same are shown once" checked={prefs.alike} onchange={(on) => set({ alike: on })} /></Row>{/if}
      <Row label="Dark mode" title="D"><Switch label="Dark mode" checked={prefs.dark} onchange={(on) => set({ dark: on })} /></Row>
    </section>
  </Side>
{/if}
