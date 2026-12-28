<!--
  /compatibility: search every HTML / CSS feature caniemail tracks, filter by
  verdict, type, or what fails in one inbox (click its icon), and read the
  verdict for your inboxes. "This email" lists what the open email uses that
  may break.
-->
<script lang="ts">
  import { context, titled } from '../../core/contextMenu';
  import { tick, untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import AppHeader from '../../ui/kit/AppHeader.svelte';
  import Button from '../../ui/kit/Button.svelte';
  import Icon from '../../ui/kit/Icon.svelte';
  import PageBody from '../../ui/kit/PageBody.svelte';
  import PageRail from '../../ui/kit/PageRail.svelte';
  import SearchField from '../../ui/kit/SearchField.svelte';
  import Segmented from '../../ui/kit/Segmented.svelte';
  import Select from '../../ui/kit/Select.svelte';
  import Switch from '../../ui/kit/Switch.svelte';
  import * as Popover from '$lib/components/ui/popover';
  import { floatingLayerOpen } from '../../ui/kit/layers';
  import { fromStore } from '../../ui/kit/store';
  import { onPref } from '../../settings/preferences';
  import type { CompatData, CompatFeature, Tier } from '../data';
  import { KEY_FAMILIES, TIERS, breaksIn, caniemailUrl, compatData, familyName, loadCompat, searchFeatures, targetsFor, verdict } from '../data';
  import type { IssueGroup } from '../diagnose';
  import { compatSettings, onCompatSettings, toggleCompatFamily } from '../settings';
  import FamilyIcon from './FamilyIcon.svelte';
  import FamilyMarks from './FamilyMarks.svelte';
  import FeatureDetail from './FeatureDetail.svelte';
  import { CATEGORY_LABEL, type Category, type GuideOpen, type GuideState, type GuideTab, sortKey } from './order';

  type Props = {
    /** Where the page starts (remembered filters, plus the route's place). */
    start: GuideState & { slug: string };
    /** The open email's issues (recomputed when the inboxes change). */
    issues: () => IssueGroup[];
    onPlace: (place: { slug: string; tab: GuideTab; query: string }) => void;
    onRemember: (state: GuideState) => void;
    onClose: () => void;
    onMenu?: (anchor: HTMLElement) => void;
    onHome?: () => void;
  };
  let { start, issues, onPlace, onRemember, onClose, onMenu, onHome }: Props = $props();

  const init = untrack(() => start);
  let input = $state(init.query);
  let query = $state(init.query);
  let category = $state<Category>(init.category);
  let tier = $state<Tier | ''>(init.tier);
  let breaks = $state(init.breaks);
  let tab = $state<GuideTab>(init.tab);
  let slug = $state(init.slug);
  /** A feature the user chose (not the first result shown by default). */
  let picked = $state(!!init.slug);
  /** Narrow screens show the list or one feature. */
  let showDetail = $state(!!init.slug);
  let inboxesOpen = $state(false);

  let data = $state.raw<CompatData | null>(compatData());
  let failed = $state(false);
  const settings = fromStore(compatSettings, onCompatSettings);
  const families = $derived(settings.current.families);
  const targets = $derived(targetsFor(families));
  const narrow = new MediaQuery('max-width: 760px', false);

  let searchEl = $state<HTMLInputElement>();
  let listEl = $state<HTMLElement>();
  let detailEl = $state<HTMLElement | null>();

  /** Rows drawn above and below those on screen. */
  const SPARE = 8;
  let rowH = $state(51);
  let scrollTop = $state(0);
  let listH = $state(0);

  if (!compatData())
    loadCompat()
      .then((d) => {
        data = d;
        arrive();
      })
      .catch(() => (failed = true));

  // Typing settles for 120ms before the list follows.
  $effect(() => {
    const q = input;
    if (q === untrack(() => query)) return;
    const t = setTimeout(() => {
      query = q;
      slug = '';
      picked = false;
      toTop();
    }, 120);
    return () => clearTimeout(t);
  });

  const groups = $derived.by(() => {
    void families;
    return data ? issues() : [];
  });
  const hitCount = (f: CompatFeature) => (tab === 'email' ? shownGroups.find((x) => x.feature.slug === f.slug)?.hits.length || 0 : 0);
  const emailCount = $derived(groups.filter((g) => g.severity !== 'hint').length);

  const matches = (f: CompatFeature) => {
    if (category !== 'all' && f.category !== category) return false;
    if (tier && verdict(f, targets).tier !== tier) return false;
    if (breaks && !breaksIn(f, breaks, targetsFor([breaks]))) return false;
    return true;
  };
  const sorted = $derived(data ? data.features.slice().sort((a, b) => sortKey(a).localeCompare(sortKey(b))) : []);
  const shownGroups = $derived.by(() => {
    if (tab !== 'email') return [];
    const q = query.trim();
    const pool = q ? new Set(searchFeatures(q).map((f) => f.slug)) : null;
    return groups.filter((g) => (!pool || pool.has(g.feature.slug)) && matches(g.feature));
  });
  const shown = $derived(tab === 'email' ? shownGroups.map((g) => g.feature) : (query.trim() ? searchFeatures(query) : sorted).filter(matches));
  const current = $derived(shown.find((f) => f.slug === slug) ?? (narrow.current ? undefined : shown[0]));
  const filtered = $derived(category !== 'all' || !!tier || !!breaks);

  // Only the rows on screen are drawn, and the chosen one: it keeps the focus while the list is scrolled.
  const from = $derived(Math.max(0, Math.min(Math.floor(scrollTop / rowH), shown.length - 1) - SPARE));
  const to = $derived(Math.min(shown.length, Math.floor(scrollTop / rowH) + Math.ceil((listH || 720) / rowH) + SPARE));
  const rows = $derived.by(() => {
    const out = shown.slice(from, to).map((f, i) => ({ f, at: from + i }));
    const at = current ? shown.indexOf(current) : -1;
    if (current && at < from) out.unshift({ f: current, at });
    else if (current && at >= to) out.push({ f: current, at });
    return out;
  });
  const measureRow = () => (rowH = listEl?.querySelector<HTMLElement>('[role="option"]')?.offsetHeight || untrack(() => rowH));
  $effect(() => {
    void shown;
    measureRow();
  });
  // Once the new sizes are in the page (ui/uiPrefs.ts).
  $effect(() => onPref(['spacing'], () => void tick().then(measureRow)));

  const countText = $derived.by(() => {
    if (!data) return '';
    if (tab === 'email') return shown.length ? `${shown.length} feature${shown.length === 1 ? '' : 's'} to look at` : '';
    return shown.length === data.features.length ? `${shown.length} features` : `${shown.length} of ${data.features.length}`;
  });

  // The route follows the page; filters outlive it.
  $effect(() => {
    const place = { slug: picked && (!data || current?.slug === slug) ? slug : '', tab, query: query.trim() };
    untrack(() => onPlace(place));
  });
  $effect(() => {
    const s = { query, category, tier, breaks, tab };
    untrack(() => onRemember(s));
  });
  $effect(() => {
    void current?.slug;
    detailEl?.scrollTo?.({ top: 0 });
  });

  function toTop() {
    scrollTop = 0;
    listEl?.scrollTo?.({ top: 0 });
  }

  /** The chosen row on screen (it is always drawn). */
  async function showRow(block: 'center' | 'nearest', focus = false) {
    await tick();
    const row = listEl?.querySelector<HTMLElement>('[aria-selected="true"]');
    row?.scrollIntoView?.({ block });
    if (listEl) scrollTop = listEl.scrollTop;
    focus && row?.focus({ preventScroll: true });
  }

  const clearFilters = () => ((tier = ''), (category = 'all'), (breaks = ''));

  /** A link to a feature shows it, whatever was filtered or searched before. */
  function arrive() {
    if (!data?.features.some((f) => f.slug === slug)) return;
    const hidden = () => !shown.some((f) => f.slug === slug);
    if (hidden()) {
      clearFilters();
      input = query = '';
    }
    if (hidden()) tab = 'features';
    void showRow('center');
  }
  arrive();

  /** The app's router moved within the page (back / forward). */
  export function go(opts: GuideOpen) {
    if (opts.query !== undefined && opts.query !== query) input = query = opts.query;
    tab = opts.tab ?? (opts.slug ? 'features' : tab);
    slug = opts.slug || '';
    picked = showDetail = !!opts.slug;
    if (slug) arrive();
    else toTop();
  }

  function pick(f: CompatFeature, focus = false) {
    slug = f.slug;
    picked = true;
    showDetail = true;
    void showRow('nearest', focus);
  }

  /** Narrow screens: from the feature back to the list, where it was. */
  function backToList() {
    showDetail = false;
    void showRow('nearest');
  }

  function setTab(next: GuideTab) {
    tab = next;
    slug = '';
    picked = false;
    toTop();
  }

  const move = (by: number, focus: boolean) => {
    if (!shown.length) return;
    const i = current ? shown.indexOf(current) : -1;
    pick(shown[Math.max(0, Math.min(shown.length - 1, i + by))], focus);
  };

  const onKey = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    const inList = !!(target && listEl?.contains(target));
    if (e.key === 'Escape') {
      if (inboxesOpen || floatingLayerOpen()) return;
      e.preventDefault();
      e.stopPropagation();
      if (narrow.current && showDetail) backToList();
      // First what was typed, as in the release log.
      else if (input) {
        input = '';
        searchEl?.focus();
      }
      else onClose();
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (target === searchEl || inList)) {
      e.preventDefault();
      move(e.key === 'ArrowDown' ? 1 : -1, inList);
    } else if (inList && ['PageDown', 'PageUp', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      const page = Math.max(1, Math.floor(listH / rowH) - 1);
      move({ PageDown: page, PageUp: -page, Home: -shown.length }[e.key] ?? shown.length, true);
    } else if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !target?.closest?.('input, textarea, select, [contenteditable]')) {
      e.preventDefault();
      searchEl?.focus();
    }
  };

  $effect(() => {
    searchEl?.focus();
  });

  const inboxesLabel = $derived(families.length === KEY_FAMILIES.length ? 'Main inboxes' : families.map(familyName).join(', '));
  const tierOptions = [{ value: '' as Tier | '', label: 'Any verdict' }, ...TIERS.filter((t) => t.key !== 'unknown').map((t) => ({ value: t.key as Tier | '', label: t.short }))];
  const categoryOptions = (Object.keys(CATEGORY_LABEL) as Category[]).map((c) => ({ value: c, label: CATEGORY_LABEL[c] }));
</script>

<svelte:document onkeydowncapture={onKey} />

<div class="ui page-overlay grid-cols-[minmax(0,1fr)]" data-page="compat" role="dialog" aria-label="Compatibility" data-detail-open={showDetail || undefined}>
  <AppHeader title="Compatibility" icon="guide" {onHome} {onMenu} {onClose}>
    {#snippet center()}
      <SearchField bind:el={searchEl} bind:value={input} hint="/" aria-label="Search features" placeholder="Search gap, <video>, rem" />
    {/snippet}
    {#snippet actions()}
      <Popover.Root bind:open={inboxesOpen}>
        <Popover.Trigger>
          {#snippet child({ props })}
            <Button {...props} variant="ghost" title="Which inboxes the verdicts are for">
              <Icon name="inbox" size={15} />
              <span class="max-w-[220px] truncate-1 max-[640px]:sr-only">{inboxesLabel}</span>
              <Icon name="chevron" size={13} class="text-fg-3" />
            </Button>
          {/snippet}
        </Popover.Trigger>
        <Popover.Content align="end" class="w-64 gap-0 p-1.5" aria-label="Your inboxes">
          <p class="px-2 pb-1.5 pt-1 text-2xs text-fg-2">Verdicts and code markers use these.</p>
          {#each KEY_FAMILIES as fam (fam)}
            <div class="flex items-center justify-between px-2" data-ds="row">
              <span class="flex items-center gap-2.5 {families.includes(fam) ? 'text-fg' : 'text-fg-2'}">
                <FamilyIcon family={fam} size={18} class={families.includes(fam) ? '' : 'opacity-50 grayscale'} />{familyName(fam)}
              </span>
              <Switch checked={families.includes(fam)} disabled={families.includes(fam) && families.length === 1} label={familyName(fam)} onchange={() => toggleCompatFamily(fam)} />
            </div>
          {/each}
        </Popover.Content>
      </Popover.Root>
    {/snippet}
  </AppHeader>

  <div class="flex min-h-0">
    <PageRail label="Features" width="list" class="flex flex-col overflow-hidden p-0 max-[760px]:w-full max-[760px]:border-r-0 {showDetail ? 'max-[760px]:hidden' : ''}">
      <div class="grid gap-2 p-2 pb-1">
        <Segmented
          stretch
          label="Show"
          value={tab}
          onchange={setTab}
          options={[
            { value: 'features', label: 'All features' },
            { value: 'email', label: `This email${data ? ` (${emailCount})` : ''}`, title: 'What this email uses that may break in your inboxes' },
          ]} />
        <div class="grid grid-cols-2 gap-1.5">
          <Select label="Verdict" value={tier} options={tierOptions} onchange={(v) => ((tier = v), showRow('nearest'))} class="w-full" />
          <Select label="Type" value={category} options={categoryOptions} onchange={(v) => ((category = v), showRow('nearest'))} class="w-full" />
        </div>
      </div>

      <div class="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-line pl-4.5 pr-2 text-2xs text-fg-3 tabular">
        <span class="flex min-w-0 items-center gap-1.5">
          <span class="truncate-1">{countText}</span>
          {#if breaks}
            <button type="button" class="inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-danger/15 pl-2 pr-1.5 font-medium text-danger" title="Show every inbox again" onclick={() => ((breaks = ''), showRow('nearest'))}>
              fail in {familyName(breaks)}<Icon name="close" size={11} />
            </button>
          {:else if filtered}
            <button type="button" class="shrink-0 text-primary hover:underline" onclick={() => (clearFilters(), showRow('nearest'))}>Clear</button>
          {/if}
        </span>
        {#if data}
          <span class="inline-flex shrink-0" role="group" aria-label="Only features that fail in">
            {#each families as fam (fam)}
              <button
                type="button"
                class="grid size-6 place-items-center rounded-md hover:bg-hover aria-pressed:bg-danger/25 {breaks && breaks !== fam ? 'opacity-40 hover:opacity-100' : ''}"
                aria-label="Only features that fail in {familyName(fam)}"
                aria-pressed={breaks === fam}
                title={breaks === fam ? 'Show every inbox again' : `Only features that fail in ${familyName(fam)}`}
                onclick={() => ((breaks = breaks === fam ? '' : fam), showRow('nearest'))}><FamilyIcon family={fam} size={16} /></button>
            {/each}
          </span>
        {/if}
      </div>

      <div bind:this={listEl} bind:clientHeight={listH} onscroll={(e) => (scrollTop = e.currentTarget.scrollTop)} class="min-h-0 flex-1 overflow-auto p-2 pb-4" role="listbox" aria-label="Features">
        {#if failed}
          <p class="px-3 py-5 text-fg-3">Couldn’t load the support data. Check the connection and open the page again.</p>
        {:else if !data}
          <p class="px-3 py-5 text-fg-3">Loading…</p>
        {:else}
          {#if shown.length}
            <div class="relative" role="presentation" style:height="{shown.length * rowH}px">
              {#each rows as { f, at } (f.slug)}
                <button
                  type="button"
                  role="option"
                  aria-selected={f === current}
                  aria-posinset={at + 1}
                  aria-setsize={shown.length}
                  data-slug={f.slug}
                  data-ds="row"
                  tabindex={f === current ? 0 : -1}
                  style:top="{at * rowH}px"
                  class="absolute grid w-full scroll-my-1.5 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-2.5 py-1.5 text-left"
                  onclick={() => pick(f)}
                  {@attach context(() => [
                    titled(f.title, 'guide'),
                    { label: 'Show it', icon: 'info', run: () => pick(f) },
                    { label: 'Open on caniemail.com', icon: 'link', run: () => void window.open(caniemailUrl(f.slug), '_blank', 'noopener') },
                    { label: 'Copy its name', icon: 'copy', run: () => navigator.clipboard?.writeText(f.title) },
                  ])}>
                  <span class="min-w-0">
                    <span class="truncate-1 block">{f.title}{#if hitCount(f) > 1}<span class="text-fg-3 tabular"> · {hitCount(f)}×</span>{/if}</span>
                    <span class="truncate-1 block text-2xs text-fg-3">{(f.description || CATEGORY_LABEL[f.category] || '').replace(/`/g, '')}</span>
                  </span>
                  <FamilyMarks feature={f} {families} />
                </button>
              {/each}
            </div>
          {:else}
            <p class="px-3 py-5 text-fg-3">
              {tab === 'email' && !query.trim() && !filtered ? 'Nothing in this email breaks in your inboxes.' : 'Nothing matches. Try another word or fewer filters.'}
            </p>
          {/if}
        {/if}
      </div>
    </PageRail>

    <PageBody bind:el={detailEl} data-detail class={showDetail ? '' : 'max-[760px]:hidden'}>
      {#if current}
        {#if narrow.current}
          <Button variant="ghost" icon="arrowLeft" class="-ml-2 mb-3" onclick={backToList}>All results</Button>
        {/if}
        <FeatureDetail feature={current} {families} {targets} group={groups.find((g) => g.feature.slug === current.slug)} />
      {/if}
    </PageBody>
  </div>
</div>
