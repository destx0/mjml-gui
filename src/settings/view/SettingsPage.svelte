<!--
  /settings: the shared header with search, categories on the left, the
  section's settings on the right. Every change applies at once (no Save).
  "/" searches every section; Esc clears the search, then closes.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import AppHeader from '../../ui/kit/AppHeader.svelte';
  import Icon from '../../ui/kit/Icon.svelte';
  import { floatingLayerOpen } from '../../ui/kit/layers';
  import SearchField from '../../ui/kit/SearchField.svelte';
  import { SETTINGS_SECTIONS, isSettingsSection } from '../sections';
  import type { SectionContext, SettingsSectionId } from '../ui';
  import { SettingsSearch, provideSearch } from './search.svelte';
  import SectionBody from './SectionBody.svelte';

  type Props = {
    ctx: SectionContext;
    section: SettingsSectionId;
    onMenu?: (anchor: HTMLElement) => void;
    onHome?: () => void;
    onSectionChange?: (section: SettingsSectionId) => void;
  };
  let { ctx, section: initial, onMenu, onHome, onSectionChange }: Props = $props();

  let active = $state<SettingsSectionId>(untrack(() => initial));
  const search = new SettingsSearch();
  provideSearch(search);
  let searchEl = $state<HTMLInputElement>();
  let main = $state<HTMLElement>();

  const groups = [...new Set(SETTINGS_SECTIONS.map((s) => s.group))];
  const spec = $derived(SETTINGS_SECTIONS.find((s) => s.id === active) || SETTINGS_SECTIONS[0]);

  export function select(id: SettingsSectionId, notify = true) {
    active = isSettingsSection(id) ? id : 'general';
    search.query = '';
    main?.scrollTo?.({ top: 0 });
    notify && onSectionChange?.(active);
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (floatingLayerOpen()) return;
      if (search.query) {
        e.stopPropagation();
        search.query = '';
        return;
      }
      e.stopPropagation();
      ctx.close();
    } else if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]')) return;
      e.preventDefault();
      searchEl?.focus();
    }
  };
</script>

<svelte:document onkeydowncapture={onKey} />

<div class="ui page-overlay" role="region" aria-label="Settings" data-page="settings">
  <AppHeader title="Settings" {onHome} {onMenu} onClose={ctx.close}>
    {#snippet center()}
      <SearchField bind:el={searchEl} bind:value={search.query} hint="/" placeholder="Search settings" aria-label="Search settings" class="max-w-[420px]" />
    {/snippet}
  </AppHeader>

  <div class="grid min-h-0 grid-cols-[232px_minmax(0,1fr)]">
    <nav class="overflow-y-auto border-r border-line-2 bg-chrome px-2 pb-4 pt-3" aria-label="Settings categories">
      {#each groups as group (group)}
        <div class="px-2 pb-1 pt-4 text-xs font-medium text-fg-3 first:pt-1">{group}</div>
        {#each SETTINGS_SECTIONS.filter((s) => s.group === group) as s (s.id)}
          <button
            type="button"
            data-section={s.id}
            aria-current={!search.active && s.id === active ? 'page' : undefined}
            class="flex h-7 w-full items-center gap-2.5 rounded-md px-2 text-left text-sm text-fg-2 transition-colors duration-100 hover:bg-hover hover:text-fg aria-[current=page]:bg-active aria-[current=page]:font-medium aria-[current=page]:text-fg"
            onclick={() => select(s.id)}>
            <Icon name={s.icon} size={15} class="text-fg-3" />
            {s.title}
          </button>
        {/each}
      {/each}
    </nav>

    <main bind:this={main} class="overflow-y-auto bg-ground">
      <div class="mx-auto max-w-[700px] px-10 pb-28 pt-9">
        {#if search.active}
          {#each SETTINGS_SECTIONS as s (s.id)}
            <SectionBody spec={s} {ctx} heading="h2" />
          {/each}
          {#if search.count === 0}
            <p class="py-16 text-center text-base text-fg-3" data-empty>No settings match “{search.query.trim()}”.</p>
          {/if}
        {:else}
          {#key spec.id}
            <SectionBody {spec} {ctx} heading="h1" />
          {/key}
        {/if}
      </div>
    </main>
  </div>
</div>
