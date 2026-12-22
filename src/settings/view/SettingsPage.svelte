<!--
  /settings: the shared header with search, categories on the left, the
  section's settings on the right. Every change applies at once (no Save).
  "/" searches every section; Esc clears the search, then closes.
-->
<script lang="ts">
  import { tick, untrack } from 'svelte';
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
  provideSearch(search);
  let searchEl = $state<HTMLInputElement>();
  let main = $state<HTMLElement>();

  const groups = [...new Set(SETTINGS_SECTIONS.map((s) => s.group))];
  const spec = $derived(SETTINGS_SECTIONS.find((s) => s.id === active) || SETTINGS_SECTIONS[0]);

  export function select(id: SettingsSectionId, notify = true) {
    active = isSettingsSection(id) ? id : 'general';
    search.query = '';
    search.changedOnly = false;
    main?.scrollTo?.({ top: 0 });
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
  <AppHeader title="Settings" {onHome} {onMenu} onClose={ctx.close}>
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
            <p class="py-16 text-center text-base text-fg-3" data-empty>{search.query.trim() ? `No settings match “${search.query.trim()}”.` : 'Everything is at its default.'}</p>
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
