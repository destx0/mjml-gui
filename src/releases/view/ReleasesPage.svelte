<!--
  /releases: what every version brought, newest first.

    header:  mahMail / Release log  v1.74.0 · search · ✕
    left:    the stretches of the history and their versions (a list to pick from when narrow)
    right:   All · Features · Improvements · Fixes, then the releases

  "/" searches, J and K go to the next and previous one, Esc clears the search, then closes.
-->
<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { APP_VERSION } from '../../core/version';
  import AppHeader from '../../ui/kit/AppHeader.svelte';
  import Button from '../../ui/kit/Button.svelte';
  import { floatingLayerOpen } from '../../ui/kit/layers';
  import Scene from '../../ui/kit/Scene.svelte';
  import SearchField from '../../ui/kit/SearchField.svelte';
  import Segmented from '../../ui/kit/Segmented.svelte';
  import Select from '../../ui/kit/Select.svelte';
  import { ERAS, RELEASES } from '../data';
  import { provideReleasesPlace } from '../palette';
  import { KINDS, type Filter, countOf, eraDates, filterEras, releaseId } from '../search';
  import ReleaseEntry from './ReleaseEntry.svelte';
  import Timeline from './Timeline.svelte';

  type Props = { onClose: () => void; onMenu?: (anchor: HTMLElement) => void; onHome?: () => void };
  let { onClose, onMenu, onHome }: Props = $props();

  let input = $state('');
  let query = $state('');
  let filter = $state<Filter>('all');
  let active = $state(releaseId(RELEASES[0]));
  let searchEl = $state<HTMLInputElement>();
  let main = $state<HTMLElement>();

  const eras = $derived(filterEras(ERAS, query, filter));
  const shown = $derived(eras.flatMap((e) => e.releases));
  const ids = $derived(shown.map(releaseId));
  const narrowed = $derived(!!query.trim() || filter !== 'all');
  const openEra = $derived(eras.find((e) => e.releases.some((r) => releaseId(r) === active)) || eras[0]);
  const countText = $derived(narrowed ? `${shown.length} of ${RELEASES.length} releases` : `${RELEASES.length} releases`);
  const filters: { value: Filter; label: string; title: string }[] = [
    { value: 'all', label: 'All', title: 'Everything that changed' },
    ...KINDS.map((k) => ({ value: k.id, label: k.plural, title: `Only ${k.plural.toLowerCase()} (${countOf(RELEASES, k.id)})` })),
  ];

  const toTop = () => {
    main?.scrollTo?.({ top: 0 });
    active = ids[0] || '';
  };
  // Typing settles for a moment before the list follows.
  $effect(() => {
    const q = input;
    const t = setTimeout(() => {
      if (q === query) return;
      query = q;
      void tick().then(toTop);
    }, 100);
    return () => clearTimeout(t);
  });
  function pickFilter(next: Filter) {
    filter = next;
    void tick().then(toTop);
  }
  function clear() {
    input = query = '';
    filter = 'all';
    void tick().then(toTop);
    searchEl?.focus();
  }

  /** Where the last jump ended: near the end of the list the release can't reach the top, and still is the one shown. */
  let landed = -1;
  function onScroll() {
    if (!main || main.scrollTop === landed) return;
    landed = -1;
    const line = main.getBoundingClientRect().top + 96;
    let at = ids[0] || '';
    for (const el of main.querySelectorAll<HTMLElement>('article')) {
      if (el.getBoundingClientRect().top > line) break;
      at = el.id;
    }
    const end = main.scrollTop + main.clientHeight >= main.scrollHeight - 2;
    active = end && main.scrollTop > 0 ? ids[ids.length - 1] : at;
  }

  /** Goes to a release and puts it in the address. */
  async function show(id: string) {
    if (!RELEASES.some((r) => releaseId(r) === id)) return;
    if (!ids.includes(id)) {
      input = query = '';
      filter = 'all';
      await tick();
    }
    active = id;
    document.getElementById(id)?.scrollIntoView?.({ block: 'start' });
    if (main) landed = main.scrollTop;
    history.replaceState(history.state, '', `${location.pathname}${location.search}#${id}`);
  }
  const step = (dir: number) => {
    const next = ids[Math.max(0, Math.min(ids.length - 1, ids.indexOf(active) + dir))];
    next && void show(next);
  };
  const showAddress = () => {
    const id = decodeURIComponent(location.hash.slice(1));
    id && void show(id);
    return !!id;
  };

  onMount(() => {
    showAddress();
    searchEl?.focus({ preventScroll: true });
    return provideReleasesPlace({ show, close: onClose });
  });

  const onKey = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
    if (e.key === 'Escape') {
      if (floatingLayerOpen()) return;
      e.preventDefault();
      e.stopPropagation();
      if (input || filter !== 'all') clear();
      else onClose();
    } else if (target === searchEl && plain && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      e.preventDefault();
      main?.querySelector<HTMLElement>(`[id="${active}"] a, article a`)?.focus();
    } else if (!plain || target?.closest?.('input, textarea, select, [contenteditable], [role="menu"], [role="listbox"]')) return;
    else if (e.key === '/') {
      e.preventDefault();
      searchEl?.focus();
    } else if (e.key === 'j' || e.key === 'k') {
      e.preventDefault();
      step(e.key === 'j' ? 1 : -1);
    }
  };
</script>

<svelte:document onkeydowncapture={onKey} />
<svelte:window onhashchange={showAddress} />

<div class="ui page-overlay" role="region" aria-label="Release log" data-page="releases">
  <AppHeader title="Release log" icon="release" {onHome} {onMenu} {onClose}>
    {#snippet crumb()}
      <span class="tabular rounded-md bg-raised px-1.5 py-0.5 font-mono text-2xs text-fg-2" title="The version you have" data-version>v{APP_VERSION}</span>
    {/snippet}
    {#snippet center()}
      <SearchField bind:el={searchEl} bind:value={input} hint="/" placeholder="Search releases: Outlook, drag, 1.60" aria-label="Search releases" class="max-w-[420px]" />
    {/snippet}
  </AppHeader>

  <div class="grid min-h-0 grid-cols-[264px_minmax(0,1fr)] max-[900px]:grid-cols-1">
    <Timeline {eras} {active} onshow={show} />

    <div class="grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)] bg-ground">
      <div class="border-b border-line-2 bg-chrome px-10 max-[760px]:px-4">
        <div class="mx-auto flex min-h-11 max-w-[880px] flex-wrap items-center gap-x-4 gap-y-2 py-2">
          <Segmented label="Show" value={filter} options={filters} onchange={pickFilter} />
          {#if eras.length}
            <Select label="Go to" class="hidden max-[900px]:flex" value={openEra.id} options={eras.map((e) => ({ value: e.id, label: e.title }))} onchange={(id) => void show(releaseId(eras.find((e) => e.id === id)!.releases[0]))} />
          {/if}
          <span class="tabular ml-auto text-xs text-fg-2" role="status" title="J goes to the next one, K to the one before" data-count>{countText}</span>
        </div>
      </div>

      <main bind:this={main} class="min-w-0 overflow-y-auto px-10 max-[760px]:px-4" onscroll={onScroll}>
        <div class="mx-auto max-w-[880px] pb-32">
          {#each eras as era (era.id)}
            <section aria-labelledby="era-{era.id}">
              <header class="pb-7 pt-10">
                <h2 id="era-{era.id}" class="text-2xl font-semibold tracking-tighter text-balance text-fg">{era.title}</h2>
                <p class="tabular mt-1 text-xs text-fg-2">{eraDates(era)}</p>
                {#if !narrowed}<p class="mt-2 max-w-[68ch] text-md text-pretty text-fg-2">{era.summary.replace(/`/g, '')}</p>{/if}
              </header>
              {#each era.releases as release (releaseId(release))}
                <ReleaseEntry {release} {query} onshow={show} />
              {/each}
            </section>
          {:else}
            <div class="flex flex-col items-center gap-3 py-20 text-center" data-empty>
              <Scene name="search" />
              <p class="text-md text-fg-2">No release mentions “{query.trim()}”{filter === 'all' ? '' : ` in its ${KINDS.find((k) => k.id === filter)!.plural.toLowerCase()}`}.</p>
              <Button onclick={clear}>Show every release</Button>
            </div>
          {/each}
        </div>
      </main>
    </div>
  </div>
</div>
