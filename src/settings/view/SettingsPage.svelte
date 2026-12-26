<!--
  /settings: the shared header with search, a few pages on the left, the
  page's sections on the right. Every change applies at once (no Save).
  "/" searches every section; Esc clears the search, then closes.
-->
<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import AppHeader from '../../ui/kit/AppHeader.svelte';
  import Button from '../../ui/kit/Button.svelte';
  import Icon from '../../ui/kit/Icon.svelte';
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
  let main = $state<HTMLElement>();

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
  <AppHeader title="Settings" icon="settings" {onHome} {onMenu} onClose={ctx.close}>
    {#snippet center()}
      <SearchField bind:el={searchEl} bind:value={search.query} hint="/" placeholder="Search settings" aria-label="Search settings" class="max-w-[420px]" />
    {/snippet}
    {#snippet actions()}
      {#if changed.current || search.changedOnly}
        <Button variant="ghost" aria-pressed={search.changedOnly} class="aria-pressed:bg-accent aria-pressed:text-foreground" title="Only the settings that aren’t at their default" onclick={() => (search.changedOnly = !search.changedOnly)}>
          Changed <span class="tabular text-fg-3">{changed.current}</span>
        </Button>
      {/if}
    {/snippet}
  </AppHeader>

  <div class="grid min-h-0 grid-cols-[212px_minmax(0,1fr)]">
    <nav class="mj-slide mj-kinds overflow-y-auto [--mj-slide:var(--mj-active)] border-r border-line-2 bg-chrome px-2 pb-4 pt-3" aria-label="Settings categories">
      {#each pages as p (p.title)}
        <button
          type="button"
          data-section={p.sections[0].id}
          aria-current={!search.active && p === page ? 'page' : undefined}
          class="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-sm text-fg-2 transition-colors duration-100 hover:bg-hover hover:text-fg aria-[current=page]:bg-active aria-[current=page]:font-medium aria-[current=page]:text-fg"
          onclick={() => select(p.sections[0].id)}>
          <Icon name={p.sections[0].icon} size={15} class="text-fg-3" />
          {p.title}
        </button>
      {/each}
    </nav>

    <main bind:this={main} class="overflow-y-auto bg-ground">
      <div class="mx-auto max-w-[700px] px-10 pb-28 pt-7">
        {#if search.active}
          {#each SETTINGS_SECTIONS as s (s.id)}
            <SectionBody spec={s} {ctx} />
          {/each}
          {#if search.count === 0}
            <p class="py-16 text-center text-base text-fg-3" data-empty>{search.query.trim() ? `No settings match “${search.query.trim()}”.` : 'Everything is at its default.'}</p>
          {/if}
        {:else}
          {#key page.title}
            {#each page.sections as s (s.id)}<SectionBody spec={s} {ctx} />{/each}
          {/key}
        {/if}
      </div>
    </main>
  </div>
</div>

<style>
  :global(.setting-flash) {
    animation: setting-flash 1.8s ease-out;
  }
  @keyframes -global-setting-flash {
    0%,
    40% {
      background: var(--mj-accent-soft, rgb(128 128 128 / 0.16));
      box-shadow: 0 0 0 10px var(--mj-accent-soft, rgb(128 128 128 / 0.16));
      border-radius: 4px;
    }
  }
</style>
