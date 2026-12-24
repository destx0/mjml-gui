<!--
  The projects screen: every project of the workspace folder with a picture of
  its first email, a search, and the shared library (its components, shown the
  same way). Before a folder is chosen, the welcome screen.
-->
<script lang="ts">
  import AppHeader from '../../../ui/kit/AppHeader.svelte';
  import Button from '../../../ui/kit/Button.svelte';
  import Icon from '../../../ui/kit/Icon.svelte';
  import SearchField from '../../../ui/kit/SearchField.svelte';
  import { floatingLayerOpen } from '../../../ui/kit/layers';
  import type { ProjectInfo } from '../../workspace';
  import type { MenuAnchor } from '../kit';
  import ProjectCard from './ProjectCard.svelte';
  import Welcome from './Welcome.svelte';
  import type { HomeState } from './state.svelte';

  type Props = {
    home: HomeState;
    /** The folder picker (Chromium); null where browsers have none. */
    onPickFolder: (() => void) | null;
    onReopen: () => void;
    onBrowserStorage: () => void;
    onFolderMenu: (anchor: HTMLElement) => void;
    onNew: () => void;
    onOpen: (id: string) => void;
    onOpenLibrary: () => void;
    onProjectMenu: (info: ProjectInfo, anchor: MenuAnchor) => void;
    thumbnail: (info: ProjectInfo) => { html: Promise<string>; release: () => void };
    onMenu: (anchor: HTMLElement) => void;
    library: {
      onNew: () => void;
      onOpen: (component: string) => void;
      onStyle: (path: string) => void;
      onMenu: (component: string, anchor: MenuAnchor) => void;
      onClose: () => void;
      thumbnail: (component: string) => { html: Promise<string>; release: () => void };
    };
  };
  let { home, onPickFolder, onReopen, onBrowserStorage, onFolderMenu, onNew, onOpen, onOpenLibrary, onProjectMenu, thumbnail, onMenu, library }: Props = $props();

  let query = $state('');
  let searchEl = $state<HTMLInputElement>();
  let folderEl = $state<HTMLElement>();
  let gridEl = $state<HTMLElement>();

  const words = $derived(query.trim().toLowerCase().split(/\s+/).filter(Boolean));
  const shown = $derived(
    (home.projects ?? []).filter((p) => {
      const text = `${p.name} ${p.emails.join(' ')}`.toLowerCase();
      return words.every((w) => text.includes(w));
    }),
  );

  const components = $derived((home.library?.components ?? []).filter((c) => words.every((w) => c.toLowerCase().includes(w))));
  const nameOf = (file: string) => file.replace(/\.mah$/, '');

  // A search is for one visit, to one of the two.
  const inLibrary = $derived(!!home.library);
  $effect(() => {
    void inLibrary;
    void home.shown;
    query = '';
  });

  /** Arrow keys walk the grid as it is laid out. */
  function move(key: string): boolean {
    const cards = Array.from(gridEl?.querySelectorAll<HTMLElement>('[data-card]') ?? []);
    if (!cards.length) return false;
    const at = cards.indexOf(document.activeElement as HTMLElement);
    if (at < 0) {
      if (key !== 'ArrowDown') return false;
      cards[0].focus();
      return true;
    }
    const columns = Math.max(1, cards.filter((c) => c.offsetTop === cards[0].offsetTop).length);
    const to = at + { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[key]!;
    if (to < 0 && key === 'ArrowUp') searchEl?.focus();
    else cards[Math.max(0, Math.min(cards.length - 1, to))].focus();
    return true;
  }

  function onKey(e: KeyboardEvent) {
    if (!home.shown || !home.folder || floatingLayerOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
    // Another full-screen page (Settings, Studio…) may lie over this one.
    const at = e.target as HTMLElement;
    if (at !== document.body && !at.closest?.('.mjws-home')) return;
    const typing = at === searchEl;
    if (e.key === '/' && !typing) {
      e.preventDefault();
      searchEl?.focus();
    } else if (typing && e.key === 'Enter' && home.library) components[0] && library.onOpen(components[0]);
    else if (typing && e.key === 'Enter' && shown[0]) onOpen(shown[0].id);
    else if (typing && e.key === 'Escape' && query) {
      e.preventDefault();
      query = '';
    } else if (e.key === 'Escape' && home.library) library.onClose();
    else if (/^Arrow(Up|Down)$/.test(e.key) || (/^Arrow/.test(e.key) && !typing)) move(e.key) && e.preventDefault();
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="ui mjws-home page-overlay" role="dialog" aria-label={home.library ? 'Shared library' : 'Projects'} hidden={!home.shown}>
  {#if home.shown}
    <AppHeader
      title={home.library ? 'Shared library' : 'Projects'}
      {onMenu}
      onHome={home.library ? library.onClose : undefined}
      onClose={home.library ? library.onClose : undefined}
      center={home.folder ? search : undefined}
      actions={home.library ? libraryActions : home.folder ? actions : undefined} />
    {#if !home.folder}
      <Welcome reopen={home.reopen} {onReopen} {onPickFolder} {onBrowserStorage} />
    {:else}
      <main class="overflow-auto bg-ground">
        <div class="mx-auto max-w-[1320px] px-8 pb-16 pt-8 max-sm:px-4">
          {#if home.library}
            {#if words.length && !components.length}
              <p class="py-16 text-center text-fg-3">No component matches “{query.trim()}”.</p>
            {/if}
            <div bind:this={gridEl} class="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-x-6 gap-y-8">
              {#if !home.library.components.length}{@render first('New component', 'Nothing shared yet', library.onNew)}{/if}
              {#each components as name (name)}
                <ProjectCard
                  info={{ id: name, name: nameOf(name), emails: [name], updatedAt: 0, library: true }}
                  detail="Component"
                  thumbnail={() => library.thumbnail(name)}
                  onOpen={() => library.onOpen(name)}
                  onMenu={(anchor) => library.onMenu(name, anchor)} />
              {/each}
            </div>
            {#if !words.length && home.library.styles.length}
              <div class="mt-10 flex flex-wrap items-center gap-1 border-t border-line pt-5">
                <span class="mr-2 font-semibold">Styles</span>
                {#each home.library.styles as path (path)}
                  <Button variant="ghost" icon="palette" title="Used by every project: {path}" onclick={() => library.onStyle(path)}>{path.replace(/^styles\//, '')}</Button>
                {/each}
              </div>
            {/if}
          {:else if home.error}
            <p class="text-fg-2">Couldn't read the folder: {home.error}</p>
          {:else if home.projects}
            {#if words.length && !shown.length}
              <p class="py-16 text-center text-fg-3">No project or email matches “{query.trim()}”.</p>
            {/if}
            <div bind:this={gridEl} class="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-x-6 gap-y-8">
              {#if home.creating && !words.length}
                <div role="status" data-creating>
                  <span class="grid aspect-[4/3] w-full place-items-center rounded-lg bg-hover text-fg-3">
                    <Icon name="reset" size={26} class="animate-spin" />
                  </span>
                  <span class="mt-2.5 block truncate-1 font-semibold" title={home.creating}>{home.creating}</span>
                  <span class="block text-xs text-fg-3">Creating…</span>
                </div>
              {:else if !home.projects.length}
                {@render first('New project', 'No projects yet', onNew)}
              {/if}
              {#each shown as info (info.id)}
                <ProjectCard {info} {thumbnail} onOpen={() => onOpen(info.id)} onMenu={(anchor) => onProjectMenu(info, anchor)} />
              {/each}
            </div>
            {#if !words.length}
              <button
                type="button"
                class="group mt-10 flex w-full items-center gap-3 border-t border-line pt-5 text-left"
                title="Components and stylesheets every project in this folder can use"
                onclick={onOpenLibrary}>
                <Icon name="component" size={18} class="text-primary" />
                <span class="font-semibold group-hover:text-primary">Shared library</span>
                <span class="text-fg-3">For every project</span>
              </button>
            {/if}
          {:else}
            <div role="status" aria-label="Reading the folder" class="grid place-items-center py-24 text-fg-3">
              <Icon name="reset" size={26} class="animate-spin" />
            </div>
          {/if}
        </div>
      </main>
    {/if}
  {/if}
</div>

{#if home.opening}
  <div class="ui page-overlay grid place-items-center bg-ground text-fg-2" role="status" data-opening>
    <span class="flex max-w-[80vw] items-center gap-3">
      <Icon name="reset" size={20} class="animate-spin text-fg-3" />
      <span class="truncate-1">Opening {home.opening}…</span>
    </span>
  </div>
{/if}

{#snippet search()}
  <SearchField bind:value={query} bind:el={searchEl} hint="/" placeholder={home.library ? 'Search components' : 'Search projects and emails'} aria-label={home.library ? 'Search components' : 'Search projects and emails'} />
{/snippet}

{#snippet first(name: string, detail: string, run: () => void)}
  <button type="button" data-card class="group block w-full rounded-lg text-left" onclick={run} disabled={!!home.creating}>
    <span class="grid aspect-[4/3] w-full place-items-center rounded-lg bg-hover text-fg-3 group-hover:bg-primary-soft group-hover:text-primary">
      <Icon name="plus" size={26} />
    </span>
    <span class="mt-2.5 block font-semibold">{name}</span>
    <span class="block text-xs text-fg-3">{detail}</span>
  </button>
{/snippet}

{#snippet libraryActions()}
  <Button variant="primary" icon="plus" onclick={library.onNew}>New component</Button>
{/snippet}

{#snippet actions()}
  <Button bind:el={folderEl} variant="ghost" icon="folder" title="Workspace folder" aria-haspopup="menu" class="max-w-56" onclick={() => folderEl && onFolderMenu(folderEl)}>
    <span class="truncate-1">{home.folder}</span>
  </Button>
  <Button variant="primary" icon="plus" disabled={!!home.creating} aria-busy={!!home.creating || undefined} onclick={onNew}>New project</Button>
{/snippet}
