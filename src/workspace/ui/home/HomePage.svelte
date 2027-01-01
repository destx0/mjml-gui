<!--
  The projects screen: every project of the workspace folder with a picture of
  its first email, a search, and the shared library (its components, shown the
  same way). Before a folder is chosen, the welcome screen.
-->
<script lang="ts">
  import { flip } from 'svelte/animate';
  import { cubicOut } from 'svelte/easing';
  import { best, wordsOf } from '../../../core/fuzzy';
  import { nameWords } from '../../../mah/editor/blockWords';
  import AppHeader from '../../../ui/kit/AppHeader.svelte';
  import Button from '../../../ui/kit/Button.svelte';
  import Icon from '../../../ui/kit/Icon.svelte';
  import Scene from '../../../ui/kit/Scene.svelte';
  import EmptyState from '../../../ui/kit/EmptyState.svelte';
  import PageBody from '../../../ui/kit/PageBody.svelte';
  import SearchField from '../../../ui/kit/SearchField.svelte';
  import { floatingLayerOpen } from '../../../ui/kit/layers';
  import type { ProjectInfo } from '../../workspace';
  import type { OpenFile } from '../../session';
  import { type MenuAnchor, ago } from '../kit';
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
    onOpen: (id: string, file?: OpenFile) => void;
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

  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  let query = $state('');
  let searchEl = $state<HTMLInputElement>();
  let folderEl = $state<HTMLElement>();
  let gridEl = $state<HTMLElement>();

  const words = $derived(wordsOf(query));
  const shown = $derived(best(home.projects ?? [], query, (p) => ({ title: p.name, detail: p.emails.join(' ') })));

  const components = $derived(best(home.library?.components ?? [], query, (c) => ({ title: nameOf(c), keywords: nameWords(nameOf(c)) })));
  const nameOf = (file: string) => file.replace(/\.mah$/, '');

  /** On screen: also while the project picked in it opens. */
  const on = $derived(home.shown || !!home.leaving);

  // A search is for one visit, to one of the two.
  const inLibrary = $derived(!!home.library);
  $effect(() => {
    void inLibrary;
    void on;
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

<div class="ui mjws-home page-overlay" role="dialog" aria-label={home.library ? 'Shared library' : 'Projects'} hidden={!on} inert={!!home.leaving}>
  {#if on}
    <AppHeader
      title={home.library ? 'Shared library' : 'Projects'}
      icon={home.library ? 'component' : 'folder'}
      tabless={!home.library}
      {onMenu}
      onHome={home.library ? library.onClose : undefined}
      onClose={home.library ? library.onClose : undefined}
      center={home.folder ? search : undefined}
      actions={home.library ? libraryActions : home.folder ? actions : undefined} />
    {#if !home.folder}
      <Welcome reopen={home.reopen} {onReopen} {onPickFolder} {onBrowserStorage} />
    {:else}
      <PageBody column="mx-auto max-w-[1320px]">
          {#if home.library}
            {#if words.length && !components.length}
              {@render nothing(`No component matches “${query.trim()}”.`)}
            {/if}
            <div bind:this={gridEl} class="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-x-6 gap-y-8">
              {#if !home.library.components.length}{@render first('New component', 'Nothing shared yet', library.onNew, 'component')}{/if}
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
              {@render nothing(`No project or email matches “${query.trim()}”.`)}
            {/if}
            {#if home.recent.length > 1 && !words.length}
              <nav class="mj-kinds -mx-2 mb-7 flex h-11 flex-wrap gap-x-1 overflow-hidden" aria-label="Continue with">
                {#each home.recent.slice(0, 6) as file (`${file.project}/${file.kind}/${file.name}`)}
                  <button
                    type="button"
                    data-ds="row"
                    class="flex h-11 max-w-60 items-center gap-2.5 px-2 pr-3 text-left"
                    title="Continue with {nameOf(file.name)} in {file.projectName} (open {ago(file.at)})"
                    onclick={() => onOpen(file.project, { kind: file.kind, name: file.name })}>
                    <Icon name={file.kind === 'email' ? 'mail' : 'component'} size={18} />
                    <span class="min-w-0">
                      <span class="block truncate-1 text-xs font-medium">{nameOf(file.name)}</span>
                      <span class="block truncate-1 text-2xs text-fg-2">{file.projectName}</span>
                    </span>
                  </button>
                {/each}
              </nav>
            {/if}
            <div bind:this={gridEl} class="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-x-6 gap-y-8">
              {#if home.creating && !words.length}
                <div role="status" data-creating>
                  <span class="grid aspect-[4/3] w-full place-items-center rounded-lg bg-hover text-fg-3">
                    <Icon name="spinner" size={26} class="animate-spin" />
                  </span>
                  <span class="mt-2.5 block truncate-1 font-semibold" title={home.creating}>{home.creating}</span>
                  <span class="block text-2xs text-fg-2">Creating…</span>
                </div>
              {:else if !home.projects.length}
                {@render first('New project', 'No projects yet', onNew, 'folder')}
              {/if}
              {#each shown as info (info.id)}
                <div animate:flip={{ duration: still ? 0 : 220, easing: cubicOut }}><ProjectCard {info} {thumbnail} opening={home.leaving === info.id} onOpen={() => onOpen(info.id)} onMenu={(anchor) => onProjectMenu(info, anchor)} /></div>
              {/each}
            </div>
            {#if !words.length}
              <button
                type="button"
                class="group mt-10 flex w-full items-center gap-3 border-t border-line pb-2 pt-5 text-left"
                title="Components and stylesheets every project in this folder can use"
                onclick={onOpenLibrary}>
                <Icon name="component" size={18} class="text-(--mj-k-component)" />
                <span class="font-semibold transition-colors group-hover:text-primary">Shared library</span>
                <span class="text-fg-2">For every project</span>
              </button>
            {/if}
          {:else}
            <div role="status" aria-label="Reading the folder" class="mj-bones grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-x-6 gap-y-8">
              {#each [56, 72, 48, 64] as w (w)}
                <div>
                  <i class="mj-bone aspect-[4/3] w-full rounded-lg"></i>
                  <i class="mj-bone mt-3.5 h-2.5" style:width="{w}%"></i>
                  <i class="mj-bone mt-2.5 h-2 w-2/5 opacity-60"></i>
                </div>
              {/each}
            </div>
          {/if}
      </PageBody>
    {/if}
  {/if}
</div>

{#snippet search()}
  <SearchField bind:value={query} bind:el={searchEl} hint="/" placeholder={home.library ? 'Search components' : 'Search projects'} aria-label={home.library ? 'Search components' : 'Search projects and emails'} />
{/snippet}

{#snippet nothing(text: string)}
  <EmptyState scene="search" title={text}>
    <Button onclick={() => ((query = ''), searchEl?.focus())}>Clear the search</Button>
  </EmptyState>
{/snippet}

{#snippet first(name: string, detail: string, run: () => void, scene: 'folder' | 'component')}
  <button type="button" data-card class="cute group block w-full rounded-lg text-left" onclick={run} disabled={!!home.creating}>
    <span class="grid aspect-[4/3] w-full place-items-center rounded-lg bg-hover transition-colors group-hover:bg-primary-soft">
      <Scene name={scene} />
    </span>
    <span class="mt-2.5 block font-semibold">{name}</span>
    <span class="block text-2xs text-fg-2">{detail}</span>
  </button>
{/snippet}

{#snippet libraryActions()}
  <Button variant="primary" icon="plus" onclick={library.onNew}>New component</Button>
{/snippet}

{#snippet actions()}
  <Button bind:el={folderEl} variant="ghost" icon="folder" title="Workspace folder" aria-haspopup="menu" class="max-w-56 max-[900px]:max-w-32 max-[640px]:max-w-24" onclick={() => folderEl && onFolderMenu(folderEl)}>
    <span class="truncate-1 max-[640px]:sr-only">{home.folder}</span>
  </Button>
  <Button variant="primary" icon="plus" disabled={!!home.creating} aria-busy={!!home.creating || undefined} onclick={onNew}><span class="max-[640px]:sr-only">New project</span></Button>
{/snippet}
