<!-- Down the side: the stretches of the history, the one being read opened to its versions. -->
<script lang="ts">
  import { tick } from 'svelte';
  import { eraDates, releaseId, shortDate } from '../search';
  import type { Era } from '../types';

  let { eras, active, onshow }: { eras: Era[]; active: string; onshow: (id: string) => void } = $props();

  let nav = $state<HTMLElement>();
  const open = $derived(eras.find((e) => e.releases.some((r) => releaseId(r) === active)) || eras[0]);

  // The one being read stays in sight.
  $effect(() => {
    void active;
    void tick().then(() => nav?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest' }));
  });
</script>

<nav bind:this={nav} aria-label="Versions" class="min-h-0 overflow-y-auto border-r border-line-2 bg-chrome px-2 pb-6 pt-3 max-[900px]:hidden">
  {#each eras as era (era.id)}
    <div class="mb-1">
      <button
        type="button"
        data-era={era.id}
        aria-expanded={era === open}
        title={era.summary}
        class="block w-full rounded-md px-2.5 py-1.5 text-left hover:bg-hover"
        onclick={() => onshow(releaseId(era.releases[0]))}>
        <span class="truncate-1 block font-medium {era === open ? 'text-fg' : 'text-fg-2'}">{era.title}</span>
        <span class="tabular block text-2xs text-fg-2">{eraDates(era)}</span>
      </button>
      {#if era === open}
        <ul class="mb-3 mt-0.5 list-none">
          {#each era.releases as r (releaseId(r))}
            <li>
              <a
                href="#{releaseId(r)}"
                aria-current={releaseId(r) === active ? 'true' : undefined}
                title={r.title}
                class="grid h-7 grid-cols-[52px_minmax(0,1fr)] items-center gap-1.5 rounded-md px-2.5 text-fg-2! no-underline! hover:bg-hover hover:text-fg! aria-[current=true]:bg-active aria-[current=true]:text-fg!"
                onclick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                  e.preventDefault();
                  onshow(releaseId(r));
                }}>
                <span class="tabular text-2xs {r.early ? '' : 'font-mono'}">{r.early ? shortDate(r.date) : r.version}</span>
                <span class="truncate-1 text-xs">{r.title.replace(/`/g, '')}</span>
              </a>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {/each}
</nav>
