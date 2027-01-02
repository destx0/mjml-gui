<!--
  Where a problem is: test cases down, inboxes across, and every square goes
  there. Folded it is the line on top. Cases that are all alike are one row.
-->
<script lang="ts">
  import { clientGroupIcon } from '../src/clientPreview/clientIcons';
  import Icon from '../src/ui/kit/Icon.svelte';
  import { STAND, plural } from './logic';
  import { type MapRow, cellText, inboxGroups, mapOf, mapText, templatesIn } from './map';
  import type { At, Problem, Review } from './types';

  type Props = { rv: Review; p: Problem; screen: At; /** All inboxes of the case are shown: no square is the one. */ every: boolean; open: boolean; ontoggle: () => void; onat: (at: At) => void };
  let { rv, p, screen, every, open, ontoggle, onat }: Props = $props();

  const FILL = { bad: 'bg-danger/40', good: 'bg-success/35', warn: 'bg-warn/35', plan: 'bg-override/35', none: 'bg-hover' } as const;
  const FEW = 6;
  const groups = $derived(inboxGroups(rv));
  const ends = $derived(new Set(groups.slice(1).map((g) => g.list[0].id)));
  const templates = $derived(templatesIn(rv, p));
  const map = $derived(mapOf(rv, p, screen.t));
  const names = $derived(rv.templates[screen.t].cases);
  let all = $state(false);
  const rows = $derived.by((): MapRow[] => {
    if (all) return map.rows;
    if (map.same) return [map.same];
    const some = map.rows.slice(0, map.has > FEW + 1 ? FEW : map.has);
    // The one that is looked at is always there.
    const here = map.rows.find((r) => r.cases[0] === screen.c);
    return !here || some.includes(here) ? some : [...some, here];
  });
  const isHere = (r: MapRow, client: string) => !every && r.cases.includes(screen.c) && client === screen.client;
  const caseOf = (r: MapRow) => (r.cases.includes(screen.c) ? screen.c : r.cases[0]);
  const go = (r: MapRow, client: string) => onat({ ...screen, c: caseOf(r), client });
  /** A case by its name: in the inbox one is in, or the first that has it. */
  const goRow = (r: MapRow) => go(r, (r.cells.find((c) => c.inbox.id === screen.client && c.n) ?? r.cells.find((c) => c.n) ?? { inbox: { id: screen.client } }).inbox.id);
  function goTemplate(t: number) {
    const m = mapOf(rv, p, t);
    const r = m.rows[0];
    onat({ t, c: r.cases[0], client: (r.cells.find((c) => c.inbox.id === screen.client && c.n) ?? r.cells.find((c) => c.n) ?? r.cells[0]).inbox.id });
  }

  const label = (r: MapRow) => (r.cases.length > 1 ? `All ${r.cases.length} cases` : names[r.cases[0]]);

  let grid = $state<HTMLElement>();
  const tabbed = $derived(rows.some((r) => r.cells.some((c) => isHere(r, c.inbox.id))));
  /** The arrows go from square to square. */
  function onkeydown(e: KeyboardEvent) {
    const by = ({ ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] } as Record<string, number[]>)[e.key];
    const from = (e.target as HTMLElement).dataset.at?.split(',').map(Number);
    if (!by || !from || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    const [y, x] = [from[0] + by[0], from[1] + by[1]];
    const to = grid?.querySelector<HTMLElement>(`[data-at="${y},${x}"]`);
    if (!to) return;
    to.focus();
    go(rows[y], rows[y].cells[x].inbox.id);
  }
</script>

<section aria-label="Where it is">
  <h3 class="-mx-1"><button type="button" class="flex h-6 w-full items-center gap-1 rounded-sm px-1 text-left text-2xs text-fg-2 hover:bg-hover hover:text-fg" aria-expanded={open} title={open ? 'Fold the map' : 'Show which cases and inboxes, on a map'} onclick={ontoggle}><Icon name={open ? 'chevron' : 'chevronRight'} size={12} class="flex-none" /><span class="truncate-1">{mapText(rv, p)}</span></button></h3>
  {#if open}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div bind:this={grid} class="map mt-1 text-2xs" style="--n:{rv.inboxes.length}" {onkeydown}>
      <span></span>
      {#each groups as g (g.name)}
        {const icon = $derived(clientGroupIcon(g.name, 'block size-3.5 object-contain'))}
        <span class={['grid h-4.5 place-items-center text-fg-3', g !== groups[0] && 'apart']} style="grid-column:span {g.list.length}" title={g.name}>{#if icon}{@html icon}{:else}<span class="truncate-1">{g.name.slice(0, 2)}</span>{/if}</span>
      {/each}
      <span></span>
      {#each groups.flatMap((g) => g.list) as b (b.id)}<span class={['grid h-3.5 place-items-center', ends.has(b.id) && 'apart', !every && b.id === screen.client ? 'text-fg' : 'text-fg-3']} title={b.name}><svg width={b.device === 'phone' ? 7 : 13} height="11" viewBox="0 0 {b.device === 'phone' ? 7 : 13} 11" fill="none" stroke="currentColor" aria-hidden="true">{#if b.device === 'phone'}<rect x=".5" y=".5" width="6" height="10" rx="1.5" />{:else}<rect x=".5" y=".5" width="12" height="7.5" rx="1" /><path d="M4 10.5h5" />{/if}</svg></span>{/each}

      {#if templates.length > 1}
        {#each templates as x (x.t)}
          <button type="button" class="wide flex h-6 min-w-0 items-center gap-2 rounded-sm text-left text-fg-3 hover:text-fg aria-[current]:font-semibold aria-[current]:text-fg" aria-current={x.t === screen.t ? 'true' : undefined} title={rv.templates[x.t].path} onclick={() => x.t !== screen.t && goTemplate(x.t)}><span class="truncate-1">{rv.templates[x.t].name}</span><span class="flex-none font-normal text-fg-3 tabular-nums" title="Cases that have it">{x.cases.length} of {rv.templates[x.t].cases.length}</span></button>
          {#if x.t === screen.t}{@render table()}{/if}
        {/each}
        {#if !templates.some((x) => x.t === screen.t)}<span class="wide text-fg-3">Not in {rv.templates[screen.t].name}</span>{/if}
      {:else}{@render table()}{/if}
    </div>
  {/if}
</section>

{#snippet table()}
  {#each rows as r, y (r.cases.length > 1 ? 'all' : r.cases[0])}
    <button type="button" class={['truncate-1 h-5 min-w-0 pr-1 text-left hover:text-fg hover:underline', r.cases.includes(screen.c) ? 'text-fg' : 'text-fg-2', r.cases.includes(screen.c) && r.cases.length === 1 && 'font-semibold', templates.length > 1 && 'pl-2.5']} title={label(r)} onclick={() => goRow(r)}>{label(r)}</button>
    {#each r.cells as c, x (c.inbox.id)}
      {const on = $derived(isHere(r, c.inbox.id))}
      {const says = $derived(`${label(r)}, ${c.inbox.name}: ${cellText(c)}`)}
      <button
        type="button"
        data-at="{y},{x}"
        tabindex={on || (!tabbed && !x && !y) ? 0 : -1}
        aria-current={on ? 'true' : undefined}
        aria-label={says}
        title="{label(r)}, {c.inbox.name}&#10;{cellText(c)}"
        class={['cell grid h-5 min-w-0 place-items-center rounded-sm text-fg tabular-nums hover:brightness-125', FILL[STAND[c.stand].tone], ends.has(c.inbox.id) && 'apart']}
        onclick={() => go(r, c.inbox.id)}>{c.stand === 'fixed' ? '✓' : c.n || ''}</button>
    {/each}
  {/each}
  {#if map.same || all || rows.length < map.rows.length}<button type="button" class={['wide h-5.5 text-left text-fg-3 hover:text-fg hover:underline', templates.length > 1 && 'pl-2.5']} onclick={() => (all = !all)}>{all ? 'Fewer' : map.same ? 'One by one' : `Show all ${plural(map.rows.length, 'case')}`}</button>{/if}
{/snippet}

<style>
  .map {
    display: grid;
    grid-template-columns: minmax(64px, 1fr) repeat(var(--n), minmax(9px, 19px));
    gap: 2px;
    align-items: center;
  }
  .wide {
    grid-column: 1 / -1;
  }
  /* Another brand begins. */
  .apart {
    margin-left: 2px;
  }
  .cell[aria-current] {
    outline: 2px solid var(--color-fg);
    outline-offset: 0;
    z-index: 1;
    font-weight: 600;
  }
</style>
