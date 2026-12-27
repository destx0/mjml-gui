<!-- Down the side: the stretches of the history, the one being read opened to its versions. -->
<script lang="ts">
  import { tick } from 'svelte';
  import NavRow from '../../ui/kit/NavRow.svelte';
  import PageRail from '../../ui/kit/PageRail.svelte';
  import { eraDates, releaseId, shortDate } from '../search';
  import type { Era } from '../types';

  let { eras, active, onshow }: { eras: Era[]; active: string; onshow: (id: string) => void } = $props();

  let nav = $state<HTMLElement | null>(null);
  const open = $derived(eras.find((e) => e.releases.some((r) => releaseId(r) === active)) || eras[0]);

  // The one being read stays in sight.
  $effect(() => {
    void active;
    void tick().then(() => nav?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest' }));
  });
</script>

<PageRail as="nav" bind:el={nav} label="Versions" class="pb-6 max-[900px]:hidden">
  {#each eras as era (era.id)}
    <div class="mb-1">
      <NavRow tall data-era={era.id} aria-expanded={era === open} title={era.summary} onclick={() => onshow(releaseId(era.releases[0]))}>
        <span class="min-w-0 flex-1">
          <span class={['truncate-1 block font-medium', era === open && 'text-fg']}>{era.title}</span>
          <span class="tabular block text-2xs">{eraDates(era)}</span>
        </span>
      </NavRow>
      {#if era === open}
        <ul class="mb-3 mt-0.5 list-none">
          {#each era.releases as r (releaseId(r))}
            <li>
              <NavRow
                href="#{releaseId(r)}"
                current={releaseId(r) === active}
                title={r.title}
                class="gap-1.5"
                onclick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                  e.preventDefault();
                  onshow(releaseId(r));
                }}>
                <span class={['tabular w-13 flex-none text-2xs', !r.early && 'font-mono']}>{r.early ? shortDate(r.date) : r.version}</span>
                <span class="truncate-1 min-w-0">{r.title.replace(/`/g, '')}</span>
              </NavRow>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {/each}
</PageRail>
