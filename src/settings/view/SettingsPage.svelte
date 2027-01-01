<!--
  /settings: the shared header with search, a few pages on the left, the
  page's sections on the right. Every change applies at once (no Save).
  "/" searches every section; Esc clears the search, then closes.
-->
<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import AppHeader from '../../ui/kit/AppHeader.svelte';
  import Button from '../../ui/kit/Button.svelte';
  import EmptyState from '../../ui/kit/EmptyState.svelte';
  import NavRow from '../../ui/kit/NavRow.svelte';
  import PageBody from '../../ui/kit/PageBody.svelte';
  import PageRail from '../../ui/kit/PageRail.svelte';
  import { floatingLayerOpen } from '../../ui/kit/layers';
  import SearchField from '../../ui/kit/SearchField.svelte';
  import { fromStore } from '../../ui/kit/store';
  import { keyOverrides, onKeys } from '../../palette/keys';
  import { changedSettings, onSettings } from '../schema';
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
  search.forgive();
  provideSearch(search);
  let searchEl = $state<HTMLInputElement>();
  let main = $state<HTMLElement | null>();

  const pages = [...new Set(SETTINGS_SECTIONS.map((s) => s.group))].map((title) => ({ title, sections: SETTINGS_SECTIONS.filter((s) => s.group === title) }));
  const page = $derived(pages.find((p) => p.sections.some((s) => s.id === active)) || pages[0]);

  /** A section further down its page. */
  async function showActive() {
    if (page.sections[0].id === active) return;
    await tick();
    main?.querySelector(`[data-settings-section="${active}"]`)?.scrollIntoView?.();
  }
  onMount(() => void showActive());

  export function select(id: SettingsSectionId, notify = true) {
    active = isSettingsSection(id) ? id : 'general';
    search.query = '';
    search.changedOnly = false;
    main?.scrollTo?.({ top: 0 });
    void showActive();
    notify && onSectionChange?.(active);
  }

  /** Goes to one setting (from the command palette) and lights its row for a moment. */
  export async function reveal(id: string) {
    await tick();
    // A section may still be reading what it shows (a saved key, a folder).
    for (let i = 0; i < 20; i++) {
      const row = main?.querySelector<HTMLElement>(`[data-setting-id="${CSS.escape(id)}"]`);
      if (row && !row.hidden) {
        row.scrollIntoView({ block: 'center' });
        row.classList.remove('setting-flash');
        void row.offsetWidth;
        row.classList.add('setting-flash');
        row.querySelector<HTMLElement>('input, button[role="switch"], [role="radio"][aria-checked="true"], button')?.focus({ preventScroll: true });
        return;
      }
      await new Promise((done) => setTimeout(done, 50));
    }
  }
  export function showChanged() {
    search.query = '';
    search.changedOnly = true;
    main?.scrollTo?.({ top: 0 });
  }

  const count = () => changedSettings().length + Object.keys(keyOverrides()).length;
  const changed = fromStore(count, (fn) => {
    const offs = [onSettings(fn), onKeys(fn)];
    return () => offs.forEach((off) => off());
  });

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (floatingLayerOpen()) return;
      if (search.active) {
        e.stopPropagation();
        search.query = '';
        search.changedOnly = false;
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
  <AppHeader title="Settings" icon="settings" tabless {onHome} {onMenu} onClose={ctx.close}>
    {#snippet center()}
      <SearchField bind:el={searchEl} bind:value={search.query} hint="/" placeholder="Search settings" aria-label="Search settings" />
    {/snippet}
    {#snippet actions()}
      {#if changed.current || search.changedOnly}
        <Button variant="ghost" aria-pressed={search.changedOnly} title="Only the settings that aren’t at their default" onclick={() => (search.changedOnly = !search.changedOnly)}>
          Changed <span class="tabular text-fg-3">{changed.current}</span>
        </Button>
      {/if}
    {/snippet}
  </AppHeader>

  <div class="flex min-h-0 max-[640px]:flex-col">
    <PageRail as="nav" label="Settings categories" class="mj-kinds flex flex-col gap-0.5">
      {#each pages as p (p.title)}
        <NavRow icon={p.sections[0].icon} current={!search.active && p === page && 'page'} data-section={p.sections[0].id} onclick={() => select(p.sections[0].id)}>{p.title}</NavRow>
      {/each}
    </PageRail>

    <PageBody bind:el={main} column="mx-auto max-w-[720px] pb-28">
      {#if search.active}
        {#each SETTINGS_SECTIONS as s (s.id)}
          <SectionBody spec={s} {ctx} />
        {/each}
        {#if search.count === 0}
          {const words = $derived(search.query.trim())}
          <EmptyState scene={words ? 'search' : 'defaults'} title={words ? `No settings match “${words}”` : 'Everything is at its default'} text={words ? 'Try another word for it.' : undefined}>
            <Button onclick={() => ((search.query = ''), (search.changedOnly = false))}>Show every setting</Button>
          </EmptyState>
        {/if}
      {:else}
        {#key page.title}
          {#each page.sections as s (s.id)}<SectionBody spec={s} {ctx} />{/each}
        {/key}
      {/if}
    </PageBody>
  </div>
</div>

<style>
  :global(.setting-flash) {
    animation: setting-flash 1.8s ease-out;
  }
  @keyframes -global-setting-flash {
    0%,
    40% {
      background: var(--mj-accent-soft);
      box-shadow: 0 0 0 10px var(--mj-accent-soft);
      border-radius: var(--ds-r-in);
    }
  }
</style>
