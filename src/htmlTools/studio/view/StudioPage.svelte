<!--
  Studio: any email's HTML, its previews in every client, the files beside it.

    header:  mahMail / Studio        folder / file ⌕      Sync Saved Clients Send ⧉ ↓ ✕
    left:    the drawer (files, layers, search, versions) and the code
    middle:  the previews, with the inboxes and tools in a card over them
    right:   or in a panel beside them
    bottom:  a status bar split the same way
-->
<script lang="ts">
  import { keyHint as mod, plural } from '../../../core/dom';
  import { openPalette } from '../../../core/palette';
  import AppHeader from '../../../ui/kit/AppHeader.svelte';
  import Button from '../../../ui/kit/Button.svelte';
  import Icon from '../../../ui/kit/Icon.svelte';
  import IconButton from '../../../ui/kit/IconButton.svelte';
  import type { StudioSend } from '../send.svelte';
  import { CLS } from '../types';
  import type { StudioUi } from '../ui.svelte';
  import CodeHead from './CodeHead.svelte';
  import { clientsDock, leftWidth, paneRange } from '../panes';
  import ClientsDock from './ClientsDock.svelte';
  import Drawer from './Drawer.svelte';
  import Preview from './Preview.svelte';
  import SendDialog from './SendDialog.svelte';
  import Splitter from './Splitter.svelte';
  import StatusBar from './StatusBar.svelte';

  let { ui, send }: { ui: StudioUi; send: StudioSend } = $props();
  // svelte-ignore state_referenced_locally (the same while Studio is open)
  const { act, prefs } = ui;

  /** Nothing open: no code to show. */
  const codeOn = $derived(prefs.left && !ui.empty);
  /** The code on the whole page (Space+Tab). */
  const codeFull = $derived(codeOn && prefs.codeFull);
  const leftOn = $derived(codeOn || ui.drawerOn);
  /** As wide as it was left, in a window with room for it: the preview stays large enough to read. */
  const leftW = $derived(leftWidth(ui, ui.room));
  /** The inboxes' panel, also while the code is over it all; 0: none. */
  const dockW = $derived(clientsDock(ui, ui.room) ?? 0);
  const docked = $derived(ui.clientsDock !== null);
  const columns = $derived(leftOn ? `${leftW}px minmax(0, 1fr)` : 'auto minmax(0, 1fr)');
</script>

<svelte:window bind:innerWidth={ui.room} />

<div class={CLS} role="dialog" aria-label="Studio" {@attach ui.el('root')}>
  <div class="ui contents" data-top>
    <AppHeader title="Studio" icon="studio" onHome={act.home} onMenu={act.appMenu} onClose={act.close} closeLabel="Close" centerFit centerYields>
      {#snippet center()}
        <button type="button" class="flex h-(--mj-bar-h) min-w-0 items-center gap-1.5 px-2.5 text-xs hover:bg-hover" title={`Go to file (${mod('P')})`} data-file onclick={() => openPalette('')}>
          {#if ui.file}
            {#if ui.file.dir}<span class="truncate-1 min-w-0 shrink-[9] text-fg-3">{ui.file.dir}</span><span class="text-fg-3 opacity-50">/</span>{/if}
            {#if ui.file.dirty}<span class="size-1.5 flex-none rounded-full bg-primary" title="Unsaved"></span>{/if}
            <span class="truncate-1 min-w-0 font-semibold">{ui.file.name}</span>
          {:else}
            <span class="whitespace-nowrap text-fg-3">No file open</span>
          {/if}
          <Icon name="search" size={12} class="text-fg-3" />
        </button>
      {/snippet}
      {#snippet actions()}
        {#if ui.folder}
          <Button variant="ghost" size="sm" icon="reset" title="Pull changes made outside (VS Code…) from the folder" disabled={ui.syncing} onclick={act.sync}><span class="max-[1100px]:sr-only">Sync</span></Button>
          <Button
            variant="ghost"
            size="sm"
            class="mj-done"
            icon={ui.save === 'saved' ? 'check' : undefined}
            title={ui.save === 'saving' ? 'Writing changes to disk…' : ui.save === 'dirty' ? `Write changes to disk now (${mod('S')}; auto-saves automatically)` : `All changes saved to ${ui.folder} (${mod('S')})`}
            disabled={ui.save === 'saved'}
            onclick={act.save}>{ui.save === 'saving' ? 'Saving…' : ui.save === 'dirty' ? 'Save' : 'Saved'}</Button>
          {#if ui.branch !== null}
            <Button
              variant="ghost"
              size="sm"
              icon="branch"
              title={ui.changes ? `Save a version on ${ui.branch}: ${plural(ui.changes, 'file')} changed (${mod('Shift+S')})` : `Everything is in the last version on ${ui.branch}`}
              disabled={!ui.changes}
              data-version-save
              onclick={act.saveVersion}><span class="max-[1100px]:sr-only">Version</span>{#if ui.changes}<span class="tabular text-warn">{ui.changes}</span>{/if}</Button>
          {/if}
        {/if}
        <Button variant="ghost" size="sm" icon="mail" title="Show or hide inboxes and tools" aria-expanded={prefs.right && !codeFull} class="aria-expanded:bg-secondary aria-expanded:text-foreground" data-clients onclick={act.toggleRight}><span class="max-[1100px]:sr-only">Inboxes</span></Button>
        {#if ui.canSend}<Button variant="ghost" size="sm" icon="send" title="Send a test of the output" aria-haspopup="dialog" aria-expanded={!!send.to} disabled={!ui.ready} data-send onclick={act.send}><span class="max-[1100px]:sr-only">Send</span></Button>{/if}
        <IconButton size="sm" class="mj-done" icon={ui.copied ? 'check' : 'copy'} label="Copy the output (tools applied)" disabled={!ui.ready} onclick={act.copyOutput} />
        <IconButton size="sm" icon="external" label="Make a review page: one file others comment on and approve" disabled={!ui.ready} onclick={act.shareReview} data-review />
        <IconButton size="sm" icon="import" label="Download the output (tools applied)" disabled={!ui.ready} onclick={act.downloadOutput} />
      {/snippet}
    </AppHeader>
  </div>

  <div class="relative grid min-h-0" style:grid-template-columns={`${leftOn && !codeFull ? columns : 'minmax(0, 1fr)'}${docked ? ` ${dockW}px` : ''}`}>
    <section
      class="grid min-h-0 min-w-0 border-r border-line bg-chrome"
      style:grid-template-columns={codeOn && ui.drawerOn ? `${prefs.drawerW}px minmax(0, 1fr)` : 'minmax(0, 1fr)'}
      aria-label="Code"
      hidden={!leftOn}>
      <Drawer {ui} />
      <div class="flex min-h-0 min-w-0 flex-col" hidden={!codeOn} data-code>
        <CodeHead {ui} />
        <div class="mhw-code-body" hidden={ui.caseShown} {@attach ui.el('code')}></div>
        <div class="min-h-0 flex-1 overflow-hidden" hidden={!ui.caseShown} data-case-view {@attach ui.el('caseView')}></div>
      </div>
    </section>
    <!-- Under the full-page code it keeps its size and scroll: back at once, nothing drawn again. -->
    <Preview {ui} under={codeFull ? { left: leftW, right: dockW } : null} />
    {#if docked}<ClientsDock {ui} />{/if}
    {#if codeOn && !codeFull}<Splitter at={leftW} label="Resize the code" range={paneRange(ui, 'left', ui.room)} onmove={(from, dx) => act.resize('left', from, dx)} ondone={(reset) => act.resized('left', reset)} />{/if}
    {#if ui.drawerOn}
      <Splitter at={prefs.drawerW} label="Resize the files" range={paneRange(ui, 'drawer', ui.room)} onmove={(from, dx) => act.resize('drawer', from, dx)} ondone={(reset) => act.resized('drawer', reset)} />
    {/if}
    {#if docked}<Splitter right at={dockW} label="Resize the inboxes" range={paneRange(ui, 'clients', ui.room)} onmove={(from, by) => act.resize('clients', from, by)} ondone={(reset) => act.resized('clients', reset)} />{/if}
  </div>

  <StatusBar {ui} {columns} />
  {#if send.to}<SendDialog {send} to={send.to} />{/if}
  {#if ui.dragging}
    <div class="ui pointer-events-none fixed inset-3 z-980 grid place-items-center rounded-lg border-2 border-dashed border-primary bg-[color-mix(in_srgb,var(--mj-canvas)_78%,transparent)] text-md font-semibold" data-drop>Drop HTML or Velocity files to open, or XML data</div>
  {/if}
</div>
