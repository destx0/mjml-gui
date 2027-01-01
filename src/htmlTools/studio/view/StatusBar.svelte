<!--
  The bar along the bottom, split as the panes above it are. Right-click it
  for its menu; its items also drag from one place to another.
-->
<script lang="ts">
  import { kb, plural } from '../../../core/dom';
  import { keepBarLabelsFit } from '../../../ui/barLabels';
  import Icon from '../../../ui/kit/Icon.svelte';
  import { commandInfo } from '../../../palette/catalog';
  import { chordText, keysFor } from '../../../palette/keys';
  import { ZONES, layoutOf, loadLayout, moveItem, saveLayout, type SavedLayout, type StatusItemId, type StatusZone } from '../../statusBar';
  import { clipBytes } from '../types';
  import { holds, type StudioUi } from '../ui.svelte';
  import { dropAt } from '../../../ui/tabs/dropAt';
  import StatusButton from '../../../ui/kit/StatusButton.svelte';
  import StatusMenu from './StatusMenu.svelte';

  let { ui, columns }: { ui: StudioUi; columns: string } = $props();
  // svelte-ignore state_referenced_locally (the same while Studio is open)
  const { act, prefs } = ui;

  const fullKeys = chordText(keysFor('code.full', commandInfo('code.full')?.keys)[0] || '');

  const xrayKeys = chordText(keysFor('studio.xray', commandInfo('studio.xray')?.keys)[0] || '');

  let saved = $state.raw(loadLayout());
  const layout = $derived(layoutOf(saved));
  const change = (next: SavedLayout) => (saved = saveLayout(next));

  let menu = $state.raw<{ x: number; y: number } | null>(null);
  let dragging = $state<StatusItemId | ''>('');
  let bar = $state<HTMLElement>();
  /** Where a drop would land, px from the bar's left. */
  let caret = $state(-1);
  const inBar = (part: 'code' | 'view') => ZONES.filter((z) => z.id.startsWith(part));
  /** Words that give way when there's little room. */
  const GIVES: StatusItemId[] = ['folder', 'messages', 'client', 'changes'];
  /** …and what goes altogether rather than shrink to a sliver: under the files alone, and under a sliver of a preview. */
  const GOES: Partial<Record<StatusItemId, string>> = {
    ...Object.fromEntries(['folder', 'messages', 'size', 'compat'].map((id) => [id, '@max-[320px]/code:hidden'])),
    ...Object.fromEntries(['client', 'changes'].map((id) => [id, '@max-[520px]/view:hidden'])),
  };

  function over(e: DragEvent & { currentTarget: HTMLElement }, z: HTMLElement) {
    if (!dragging) return;
    e.preventDefault();
    const { before, last } = dropAt(z, e.clientX, 'x', dragging);
    const r = z.getBoundingClientRect();
    const x = before ? before.getBoundingClientRect().left - 4 : last ? last.getBoundingClientRect().right + 3 : r.left + r.width / 2;
    caret = Math.round(x - bar!.getBoundingClientRect().left);
  }
  function dropped(e: DragEvent, z: HTMLElement, zone: StatusZone) {
    if (!dragging) return;
    e.preventDefault();
    change(moveItem(saved, dragging, zone, dropAt(z, e.clientX, 'x', dragging).index));
    dragging = '';
  }
  $effect(() => {
    if (!dragging) caret = -1;
  });

  const out = $derived(ui.size?.output ?? null);
  const level = $derived(out === null ? '' : out > clipBytes() ? 'text-danger' : out > 85 * 1024 ? 'text-warn' : 'text-fg-2');
  const tracking = $derived(ui.versions?.state.tracking ?? null);
  const changed = $derived.by(() => {
    const s = ui.summary;
    if (!s) return '';
    return s.issues ? (s.changes ? plural(s.changes, 'change') : '') : s.text;
  });
</script>

{#snippet item(id: StatusItemId, before: StatusItemId | undefined)}
  {#if id === 'code'}
    <StatusButton icon="panelLeft" title={fullKeys ? `Show or hide the code (${fullKeys}: code or canvas on the whole page)` : 'Show or hide the code'} aria-pressed={prefs.left} onclick={act.toggleLeft}>Code</StatusButton>
  {:else if id === 'files'}
    <StatusButton icon="layers" title="Show or hide the files" aria-pressed={ui.drawerOn} onclick={act.toggleDrawer}>Files</StatusButton>
  {:else if id === 'folder'}
    {#if ui.folder}<span class="truncate-1" title={`Folder: ${ui.folder}`}>{ui.folder}</span>{/if}
  {:else if id === 'branch'}
    {#if ui.branch !== null}
      <StatusButton icon="branch" title={`Branch: ${ui.branch}. Switch, create, merge or delete branches${ui.changes ? `\n${plural(ui.changes, 'file')} changed since the last version` : ''}${tracking?.ahead ? `\n${plural(tracking.ahead, 'version')} not on ${tracking.name} yet` : ''}`} aria-haspopup="menu" onclick={(e) => act.branches(e.currentTarget)}><span class="truncate-1 @max-[320px]/code:max-w-16">{ui.branch}</span>{#if ui.changes}<span class="tabular text-warn">{ui.changes}</span>{/if}{#if tracking?.ahead}<span class="tabular">↑{tracking.ahead}</span>{/if}<Icon name="chevron" size={11} /></StatusButton>
    {:else if ui.folder && ui.versions?.state.missing?.run}
      <StatusButton icon="branch" title={ui.versions.state.missing.title ?? ui.versions.state.missing.text} onclick={() => ui.versions?.state.missing?.run?.()}><span class="@max-[320px]/code:sr-only">Start versions</span></StatusButton>
    {/if}
  {:else if id === 'messages'}
    {#if ui.message.text}<span class={['truncate-1', ui.message.state === 'error' && 'text-danger']} title={ui.message.text} role="status" data-message>{ui.message.text}</span>{/if}
  {:else if id === 'size'}
    {#if ui.size}
      <span class="flex items-center gap-1.5" title={out === null ? 'Input size' : out > clipBytes() ? 'Input → output · over 102 KB: Gmail clips this email behind “View entire message”' : 'Input → output size · Gmail clips at 102 KB'}>
        {kb(ui.size.input)}{#if out !== null}<span>→</span><span class={level}>{kb(out)}</span>{/if}
      </span>
    {/if}
  {:else if id === 'case'}
    {const c = $derived(ui.case)}
    {#if c === 'add'}
      <StatusButton title="Values for the email’s Velocity: written by hand or from an XML file" class="text-fg" data-case-label onclick={act.revealCase}>Add test data</StatusButton>
    {:else if c}
      <span class="flex min-w-0 max-w-75 items-center @max-[640px]/view:max-w-44">
        <StatusButton title="Previous case" aria-label="Previous case" class="text-fg-2" disabled={c.of < 2} onclick={() => act.stepCase(-1)}><Icon name="chevron" size={12} class="rotate-90" /></StatusButton>
        <button type="button" class="flex h-5 min-w-0 items-center gap-1.5 rounded-sm px-1 font-medium text-fg hover:bg-hover" title={c.title} data-case-label onclick={act.revealCase}>
          <span class={['truncate-1', c.failed && 'text-danger']} data-case-name>{c.name}</span>
          <span class="font-normal text-fg-3" data-case-n>{c.at + 1}/{c.of}</span>
        </button>
        <StatusButton title="Next case" aria-label="Next case" class="text-fg-2" disabled={c.of < 2} data-next-case onclick={() => act.stepCase(1)}><Icon name="chevron" size={12} class="-rotate-90" /></StatusButton>
        <StatusButton icon="data" word="Data" lit title="This case’s data: every value the template gets (again: back to the code)" aria-pressed={ui.pane === 'case'} data-case-data onclick={act.caseData} />
      </span>
    {/if}
  {:else if id === 'client'}
    <span class="truncate-1" title={ui.client.title}>
      {ui.client.text}
      {#if ui.client.media}<span class="text-primary">{ui.client.media}</span>{/if}
      {#if ui.client.own !== null}<button type="button" class="size-4.5 rounded-sm text-center text-fg-3 hover:bg-hover hover:text-fg" title={`Back to the inbox’s own width, ${ui.client.own}px`} aria-label={`Back to the inbox’s own width, ${ui.client.own}px`} onclick={act.resetWidth}>↺</button>{/if}
    </span>
  {:else if id === 'changes'}
    {#if changed}
      <span class={['truncate-1', ui.summary?.level === 'error' && 'text-danger']} title={ui.summary?.title}>{#if before === 'client'}<span class="mr-1.5 text-fg-3" aria-hidden="true">·</span>{/if}<span data-summary>{changed}</span></span>
    {/if}
  {:else if id === 'problems'}
    {#if ui.summary?.issues}<StatusButton icon="alert" title="Problems the inbox found" onclick={act.findings}>{ui.summary.issues}</StatusButton>{/if}
  {:else if id === 'width'}
    {#if ui.gripsOn}<StatusButton icon="ruler" word="Width" lit title="Width grips on the preview’s sides: drag to try the email narrower or wider, its @media breakpoints as guides (click: show or hide)" aria-pressed={prefs.widthRuler} onclick={act.widthRuler} />{/if}
  {:else if id === 'xray'}
    {#if ui.gripsOn}<StatusButton icon="sides" word="X-ray" lit title={`X-ray: distances, sizes, fonts, colours and corners on the preview${xrayKeys ? ` (${xrayKeys})` : ''}`} aria-pressed={prefs.xray} onclick={act.xray} />{/if}
  {:else if id === 'sync'}
    <StatusButton icon="link" word="Sync" lit title={ui.syncPaused && prefs.scrollSync ? 'Scroll sync is paused while the Inspector is open (click: on anyway)' : 'Scroll sync: the code and the preview scroll together (click: on or off)'} aria-pressed={ui.scrollsTogether} onclick={act.scrollSync} />
  {:else if id === 'zoom'}
    {#if ui.zoom}
      <span class="flex items-center" role="group" aria-label="Zoom" data-zoom>
        <StatusButton icon="minus" title="Zoom out" disabled={!ui.zoom.out} onclick={() => act.zoom(-1)} />
        <button type="button" class={['tabular h-5 min-w-9.5 rounded-sm px-0.5 text-center hover:bg-hover hover:text-fg', !ui.zoom.fit && 'text-fg-2']} title={ui.zoom.title} data-fit={ui.zoom.fit || undefined} onclick={act.resetZoom}>{ui.zoom.label}</button>
        <StatusButton icon="plus" title="Zoom in" disabled={!ui.zoom.in} onclick={() => act.zoom(1)} />
      </span>
    {/if}
  {/if}
{/snippet}

{#snippet zone(z: StatusZone, cls: string)}
  <div
    class={['flex min-w-0 items-center gap-1.5 overflow-hidden', cls, dragging && 'min-h-4.5 min-w-11 self-center rounded-sm outline-1 -outline-offset-1 outline-dashed outline-line-2']}
    role="group"
    data-zone={z}
    ondragover={(e) => over(e, e.currentTarget)}
    ondrop={(e) => dropped(e, e.currentTarget, z)}>
    {#each layout[z] as id, i (id)}
      <!-- Hidden by you, or nothing in it right now: no gap either. -->
      <!-- svelte-ignore a11y_no_static_element_interactions (dragging also works from the menu's keyboard) -->
      <div
        class={[
          'flex min-w-0 items-center gap-1 not-has-[>:not([hidden]):not(:empty)]:hidden',
          GIVES.includes(id) ? 'flex-initial' : 'flex-none',
          GOES[id],
          dragging === id && 'opacity-45',
        ]}
        hidden={saved.hidden.includes(id)}
        draggable="true"
        data-st={id}
        ondragstart={(e) => ((dragging = id), e.dataTransfer?.setData('text/plain', id))}
        ondragend={() => (dragging = '')}
        {@attach id === 'compat' || id === 'errors' || id === 'inspect' ? holds(ui.parts[id]) : undefined}>
        {@render item(id, layout[z][i - 1])}
      </div>
    {/each}
  </div>
{/snippet}

<footer
  bind:this={bar}
  class={['ui tabular relative items-stretch border-t border-line bg-chrome text-2xs text-fg-3', ui.narrow ? 'flex overflow-x-auto [scrollbar-width:none] *:flex-none' : 'grid']}
  style:grid-template-columns={columns}
  {@attach (el) => keepBarLabelsFit(el, [...el.querySelectorAll<HTMLElement>('[data-zone]')].reverse())}
  aria-label="Status bar (right-click to arrange)"
  data-status-bar
  oncontextmenu={(e) => {
    e.preventDefault();
    menu = { x: e.clientX, y: e.clientY };
  }}>
  <div class={['grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-1.5 px-2', (prefs.left && !ui.empty) || ui.drawerOn ? ['border-r border-line', !ui.narrow && '@container/code'] : 'max-w-[40vw]']}>
    {#each inBar('code') as z (z.id)}{@render zone(z.id, z.id === 'codeR' ? 'justify-end' : '')}{/each}
  </div>
  <div class={['grid min-w-0 grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(max-content,1fr)] gap-1.5 px-2', !ui.narrow && '@container/view']}>
    {#each inBar('view') as z (z.id)}{@render zone(z.id, z.id === 'viewR' ? 'justify-end' : z.id === 'viewC' ? 'justify-center text-fg-2' : '')}{/each}
  </div>
  {#if caret >= 0}<i class="pointer-events-none absolute inset-y-1 w-0.5 rounded-full bg-primary" style:left={`${caret}px`}></i>{/if}
</footer>
{#if menu}<StatusMenu at={menu} {saved} onchange={change} bind:dragging onclose={() => (menu = null)} />{/if}
