<!--
  The drawer beside the code: Files, Layers, Search, Changes, Graph. A rail of
  icons on one of its edges says which (`prefs.drawerRail`, its right-click menu).
-->
<script lang="ts">
  import type { UiIconName } from '../../../icons';
  import { plural } from '../../../core/dom';
  import Button from '../../../ui/kit/Button.svelte';
  import Icon from '../../../ui/kit/Icon.svelte';
  import IconButton from '../../../ui/kit/IconButton.svelte';
  import ChangesView from '../../../versions/ChangesView.svelte';
  import GraphView from '../../../versions/GraphView.svelte';
  import { supportsFolderPicker } from '../../folderSync';
  import { onPref, pref } from '../../../settings/preferences';
  import { RAIL_LABEL } from '../../../ui/railLabels';
  import { fitArt } from '../../../ui/footArt/room';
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
    { id: 'outline', icon: 'layers', label: 'Layers', title: 'Layers: the email’s sections, the sections you marked, #if and Outlook blocks; follows the code' },
    { id: 'search', icon: 'search', label: 'Search', title: 'Search and replace in every email (Ctrl+Shift+F); export them all in a zip' },
    { id: 'changes', icon: 'branch', label: 'Changes', title: 'Changes: save a version' },
    { id: 'graph', icon: 'history', label: 'Graph', title: 'Graph: versions and branches' },
  ];
  const view = $derived(prefs.drawerView);
  const art = fromStore(() => pref('studioArt') !== 'off', (fn) => onPref(['studioArt'], fn));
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
  const edge = $derived(prefs.drawerRail);
  const isRow = $derived(edge === 'top' || edge === 'bottom');
  function onkeydown(e: KeyboardEvent) {
    const tabs = Array.from((e.currentTarget as HTMLElement).parentElement!.querySelectorAll<HTMLElement>('[role="tab"]'));
    const at = tabs.indexOf(e.currentTarget as HTMLElement);
    const to = { [isRow ? 'ArrowLeft' : 'ArrowUp']: at - 1, [isRow ? 'ArrowRight' : 'ArrowDown']: at + 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    const next = tabs[(to + tabs.length) % tabs.length];
    next.focus();
    // The one shown already: a click would close the drawer.
    if (next.dataset.view !== view) act.drawerView(next.dataset.view as DrawerView);
  }
  const count = $derived([plural(ui.files.total, 'file'), ui.files.unsaved && `${ui.files.unsaved} unsaved`].filter(Boolean).join(' · '));
</script>

<aside class={['mhw-drawer min-h-0 min-w-0', prefs.left && 'border-r border-line']} hidden={!ui.drawerOn} data-drawer={view} data-edge={edge}>
  <div class="mhw-rail" role="toolbar" aria-label="Side panel" aria-orientation={isRow ? 'horizontal' : 'vertical'} data-rail>
    <!-- Another axis: dragged along that one. -->
    {#key isRow}
      <div class="mhw-rail-tabs" role="tablist" aria-label="Side panel" aria-orientation={isRow ? 'horizontal' : 'vertical'} {@attach (host: HTMLElement) => dragOrder(host, { axis: isRow ? 'x' : 'y', move })}>
        {#each listed as v (v.id)}
          <button
            type="button"
            role="tab"
            class="mhw-rail-tab"
            aria-selected={view === v.id}
            aria-label={v.label}
            tabindex={view === v.id ? 0 : -1}
            title={v.title}
            data-view={v.id}
            data-st={v.id}
            data-badge={v.id === 'changes' && ui.changes ? (ui.changes > 99 ? '99+' : ui.changes) : undefined}
            onclick={() => act.drawerView(v.id)}
            {onkeydown}>
            <Icon name={v.icon} size={16} />
            <span class={RAIL_LABEL} aria-hidden="true">{v.label}</span>
          </button>
        {/each}
      </div>
    {/key}
    <!-- The rail's far end, as in the editor: the menu, then close. -->
    <div class="mhw-rail-more">
      <span class="contents" {@attach (host: HTMLElement) => host.append(tabsDots('studio'))}></span>
      <button type="button" class="mj-tabs-dots" title="Hide this side panel" aria-label="Hide this side panel" data-drawer-close onclick={() => act.drawerView(view)}><Icon name="close" size={15} /></button>
    </div>
  </div>
  <div class="relative flex min-h-0 min-w-0 flex-1 flex-col" role="tabpanel" aria-label={VIEWS.find((v) => v.id === view)?.label}>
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

    <div class="relative flex min-h-0 flex-1 flex-col" hidden={view !== 'files'}>
      <div class="mhw-tree" {@attach ui.el('tree')}></div>
      <!-- Beside the tree's own filter, which leaves the room (--mhw-tree-tools). -->
      <div class="ui absolute right-1.5 top-2 z-1 flex gap-0.5" data-tree-tools>
        <IconButton size="sm" icon="plus" label="New email, add files, or add test data" aria-haspopup="menu" data-add onclick={(e) => act.addMenu(e.currentTarget as HTMLElement)} />
        {#if supportsFolderPicker()}
          <IconButton size="sm" icon="import" label="Open a folder: edit it here or in VS Code, Sync pulls changes, Save writes back" onclick={act.openFolder} />
        {/if}
      </div>
    </div>
    <div class="flex min-h-0 flex-1 flex-col" hidden={view !== 'outline'} {@attach holds(ui.parts.outline)}></div>
    <div class="flex min-h-0 flex-1 flex-col" hidden={view !== 'search'} {@attach holds(ui.parts.search)}></div>
    {#if ui.versions}
      <div class="min-h-0 flex-1 overflow-hidden" hidden={view !== 'changes'}><ChangesView versions={ui.versions} onhistory={act.showFile} /></div>
      <div class="min-h-0 flex-1 overflow-hidden" hidden={view !== 'graph'}><GraphView versions={ui.versions} /></div>
    {/if}
    {#if art.current}<div class="mhw-foot" aria-hidden="true" {@attach (el: HTMLElement) => fitArt(el.parentElement!, el)}></div>{/if}
  </div>
</aside>
