<!-- The drawer beside the code: Files, Layers, Search, Changes, Graph. -->
<script lang="ts">
  import type { UiIconName } from '../../../icons';
  import { plural } from '../../../core/dom';
  import Button from '../../../ui/kit/Button.svelte';
  import Icon from '../../../ui/kit/Icon.svelte';
  import IconButton from '../../../ui/kit/IconButton.svelte';
  import ChangesView from '../../../versions/ChangesView.svelte';
  import GraphView from '../../../versions/GraphView.svelte';
  import { supportsFolderPicker } from '../../folderSync';
  import { fromStore } from '../../../ui/kit/store';
  import { provideTabs, tabsDots } from '../../../ui/tabs';
  import { dragOrder } from '../../../ui/tabs/dragOrder';
  import { inOrder, moveTab, tabStore } from '../../../ui/tabs/tabOrder';
  import type { DrawerView } from '../types';
  import { holds, type StudioUi } from '../ui.svelte';

  let { ui }: { ui: StudioUi } = $props();
  // svelte-ignore state_referenced_locally (the same while Studio is open)
  const { act, prefs } = ui;

  const VIEWS: Array<{ id: DrawerView; icon: UiIconName; label: string; title: string }> = [
    { id: 'files', icon: 'folder', label: 'Files', title: 'Files' },
    { id: 'outline', icon: 'layers', label: 'Layers', title: 'Layers: the email’s sections, your own #region sections, #if and Outlook blocks; follows the code' },
    { id: 'search', icon: 'search', label: 'Search', title: 'Search and replace in every email (Ctrl+Shift+F); export them all in a zip' },
    { id: 'changes', icon: 'branch', label: 'Changes', title: 'Changes: save a version' },
    { id: 'graph', icon: 'history', label: 'Graph', title: 'Graph: versions and branches' },
  ];
  const view = $derived(prefs.drawerView);
  const store = tabStore('studio');
  const saved = fromStore(store.get, store.subscribe);
  const ids = VIEWS.map((v) => v.id as string);
  const listed = $derived(inOrder(saved.current, ids).map((id) => VIEWS.find((v) => v.id === id)!).filter((v) => v.id === view || !saved.current.hidden.includes(v.id)));
  /** Among those on screen → among all. */
  const move = (id: string, index: number) => {
    const next = listed.filter((v) => v.id !== id)[index];
    const rest = inOrder(saved.current, ids).filter((x) => x !== id);
    store.set(moveTab(saved.current, ids, id, next ? rest.indexOf(next.id) : rest.length));
  };
  $effect(() => provideTabs('studio', { tabs: () => VIEWS, active: () => prefs.drawerView, go: (id) => (id === prefs.drawerView && ui.drawerOn) || act.drawerView(id as DrawerView) }));
  const count = $derived([plural(ui.files.total, 'file'), ui.files.unsaved && `${ui.files.unsaved} unsaved`].filter(Boolean).join(' · '));
</script>

<aside class={['flex min-h-0 min-w-0 flex-col bg-canvas', prefs.left && 'border-r border-line']} hidden={!ui.drawerOn} data-drawer={view}>
  <div class="ui flex h-[34px] flex-none items-center gap-1 border-b border-line px-1.5">
    <div class="mj-slide flex flex-none gap-px [--mj-slide:var(--mj-active)]" role="tablist" aria-label="Side panel" {@attach (host: HTMLElement) => dragOrder(host, { axis: 'x', move })}>
      {#each listed as v (v.id)}
        <button
          type="button"
          role="tab"
          aria-selected={view === v.id}
          aria-label={v.label}
          title={v.title}
          data-view={v.id}
          data-st={v.id}
          data-badge={v.id === 'changes' && ui.changes ? (ui.changes > 99 ? '99+' : ui.changes) : undefined}
          class={[
            'relative grid size-6 place-items-center rounded-md hover:bg-hover',
            view === v.id ? 'bg-active text-primary' : 'text-fg-3 hover:text-fg',
            'data-badge:after:absolute data-badge:after:-right-0.5 data-badge:after:-top-px data-badge:after:h-3 data-badge:after:min-w-3 data-badge:after:rounded-full data-badge:after:bg-primary data-badge:after:px-[3px] data-badge:after:text-center data-badge:after:text-[8px]/3 data-badge:after:font-bold data-badge:after:text-primary-foreground data-badge:after:content-[attr(data-badge)]',
          ]}
          onclick={() => act.drawerView(v.id)}>
          <Icon name={v.icon} size={14} />
        </button>
      {/each}
    </div>
    <span class="contents" {@attach (host: HTMLElement) => host.append(tabsDots('studio'))}></span>
    <span class="truncate-1 min-w-0 flex-1 pr-1 text-right text-2xs font-semibold text-fg-2">{view === 'files' ? '' : VIEWS.find((v) => v.id === view)?.label}</span>
    {#if view === 'files'}
      <IconButton size="sm" icon="plus" label="New email, add files, or add test data" aria-haspopup="menu" data-add onclick={(e) => act.addMenu(e.currentTarget as HTMLElement)} />
      {#if supportsFolderPicker()}
        <IconButton size="sm" icon="import" label="Open a folder: edit it here or in VS Code, Sync pulls changes, Save writes back" onclick={act.openFolder} />
      {/if}
    {/if}
  </div>

  {#if view === 'files'}
    {#if ui.pending}
      <div class="ui flex-none px-2 pt-1.5">
        <Button size="sm" icon="folder" class="w-full justify-start" title="Allow access to the folder you had open" onclick={act.reconnect}><span class="truncate-1">Reopen {ui.pending}</span></Button>
      </div>
    {/if}
    {#if ui.folder || ui.files.total}
      <div class="ui flex h-7 flex-none items-center gap-2 pl-3 pr-1.5 text-2xs text-fg-3" data-files>
        {#if ui.folder}
          <span class="truncate-1 min-w-0 font-semibold text-fg-2" title={`Folder: ${ui.folder} · ${plural(ui.files.inFolder, 'file')}`}>{ui.folder}</span>
        {/if}
        <span class="tabular flex-1 whitespace-nowrap">{count}</span>
        {#if ui.folder}
          <IconButton size="sm" icon="close" label="Close the folder (files on disk stay as they are)" onclick={act.closeFolder} />
        {/if}
      </div>
    {/if}
  {/if}

  <div class="mhw-tree" hidden={view !== 'files'} {@attach ui.el('tree')}></div>
  <div class="flex min-h-0 flex-1 flex-col" hidden={view !== 'outline'} {@attach holds(ui.parts.outline)}></div>
  <div class="flex min-h-0 flex-1 flex-col" hidden={view !== 'search'} {@attach holds(ui.parts.search)}></div>
  {#if ui.versions}
    <div class="min-h-0 flex-1 overflow-hidden" hidden={view !== 'changes'}><ChangesView versions={ui.versions} onhistory={act.showFile} /></div>
    <div class="min-h-0 flex-1 overflow-hidden" hidden={view !== 'graph'}><GraphView versions={ui.versions} /></div>
  {/if}
</aside>
