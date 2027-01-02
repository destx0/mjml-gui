<!-- The inboxes and the tools: one inbox or all of them, and which ones. In a card over the preview (ClientsCard) or a panel at its right (ClientsDock). -->
<script lang="ts">
  import { type MenuItem, SEP, context, tidy, titled } from '../../../core/contextMenu';
  import { DARK_TIP, IMAGES_TIP } from '../../../clientPreview/clients';
  import { clientGroupIcon } from '../../../clientPreview/clientIcons';
  import Icon from '../../../ui/kit/Icon.svelte';
  import IconButton from '../../../ui/kit/IconButton.svelte';
  import Segmented from '../../../ui/kit/Segmented.svelte';
  import { commandInfo } from '../../../palette/catalog';
  import { chordText, keysFor } from '../../../palette/keys';
  import type { StudioUi } from '../ui.svelte';
  import ToolsList from './ToolsList.svelte';
  import XrayList from './XrayList.svelte';

  let { ui }: { ui: StudioUi } = $props();
  // svelte-ignore state_referenced_locally (the same while Studio is open)
  const { act, prefs, settings, clientsAt: at } = ui;

  const one = $derived(settings.view === 'one');
  const groups = $derived([...new Set(ui.clients.map((c) => c.group))]);
  const open = $derived.by(() => {
    const own = ui.clients.find((c) => c.id === settings.current)?.group;
    // A brand looked at without changing the preview, until another client is picked.
    const g = at.browsed?.from === settings.current ? at.browsed.group : own;
    return g && groups.includes(g) ? g : groups[0];
  });
  const listed = $derived(ui.clients.filter((c) => c.group === open));
  const tickedIn = (group: string) => ui.clients.filter((c) => c.group === group && c.ticked).length;
  const browse = (group: string) => (at.browsed = { group, from: settings.current });

  const keys = chordText(keysFor('studio.clientsPlace', commandInfo('studio.clientsPlace')?.keys)[0] || '');
  const placeLabel = $derived(
    `${prefs.clientsPlace !== 'right' ? 'Dock to right' : ui.clientsDock === null ? 'Keep as a pop-up (this window has no room to dock it; a wider one will)' : 'Undock to pop-up'}${keys ? ` (${keys})` : ''}`,
  );

  const menuFor = (c: (typeof ui.clients)[number]): MenuItem[] =>
    tidy([
      titled(c.name, 'inbox'),
      { label: 'Show only this one', icon: 'eye', run: () => (settings.view === 'one' || act.view('one'), act.client(c.id)) },
      !one && { label: c.ticked ? 'Leave out of All' : 'Show in All', icon: 'check', run: () => act.client(c.id) },
      { label: one ? 'Every inbox side by side' : 'One inbox at a time', icon: 'grid', run: () => act.view(one ? 'all' : 'one') },
      SEP,
      { label: 'Render again', icon: 'reset', disabled: !ui.ready, run: act.rerender },
      { label: 'Dark mode', icon: 'moon', checked: settings.dark || undefined, run: act.toggleDark },
      { label: 'Images off', icon: 'tImage', checked: ui.noPictures || undefined, run: act.toggleImages },
      SEP,
      { label: prefs.clientsPlace === 'right' ? 'Undock to pop-up' : 'Dock to right', icon: prefs.clientsPlace === 'right' ? 'external' : 'panelRight', hint: keys || undefined, run: () => act.toggleClientsPlace() },
      { label: 'Order and hide inboxes…', icon: 'settings', run: () => act.emulatorSettings() },
    ]);

  let tabs = $state<HTMLElement>();
  function onTabKey(e: KeyboardEvent, i: number) {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + groups.length) % groups.length;
    browse(groups[next]);
    (tabs?.children[next] as HTMLElement | undefined)?.focus();
  }
</script>

<div class="flex flex-none items-center gap-0.5 px-2 pt-2">
  <Segmented
    label="Preview"
    size="sm"
    options={[
      { value: 'one', label: 'One', title: 'One inbox at a time' },
      { value: 'all', label: 'All', title: 'Every ticked inbox side by side' },
    ]}
    value={settings.view}
    onchange={act.view} />
  <span class="flex-1"></span>
  <IconButton size="sm" icon="reset" label="Render again (real renders skip their cache). With test data: this case now, then every other case" disabled={!ui.ready} onclick={act.rerender} />
  <IconButton size="sm" icon="moon" label={DARK_TIP} aria-pressed={settings.dark} data-dark onclick={act.toggleDark} />
  <IconButton size="sm" icon="tImage" label={IMAGES_TIP} aria-pressed={ui.noPictures} data-images onclick={act.toggleImages} />
  <IconButton size="sm" icon={prefs.clientsPlace === 'right' ? 'external' : 'panelRight'} label={placeLabel} data-clients-place onclick={act.toggleClientsPlace} />
</div>

<div class="flex-none p-2">
  <div bind:this={tabs} role="tablist" aria-label="Inboxes" class="grid auto-cols-fr grid-flow-col" data-ds="seg">
    {#each groups as g, i (g)}
      {const n = $derived(tickedIn(g))}
      <button
        type="button"
        role="tab"
        aria-label={g}
        aria-selected={g === open}
        tabindex={g === open ? 0 : -1}
        title={one ? g : `${g}: ${n} of ${ui.clients.filter((c) => c.group === g).length} shown`}
        class={['grid h-(--ds-ctl) place-items-center', !one && !n && 'opacity-40 grayscale']}
        onclick={() => browse(g)}
        onkeydown={(e) => onTabKey(e, i)}>{@html clientGroupIcon(g, 'block size-3.5 object-contain')}</button>
    {/each}
  </div>

  <div class="flex items-center gap-1.5 px-1.5 pb-0.5 pt-2 text-2xs text-fg-3">
    <span class="flex-1" data-ds="label">{open}</span>
    {#if !one}<span class="tabular font-normal">{tickedIn(open)} of {listed.length}</span>{/if}
    <button type="button" class="-mr-1 grid size-5 place-items-center rounded-sm hover:bg-hover hover:text-fg" title="Order and hide emulators" aria-label="Order and hide emulators" onclick={() => act.emulatorSettings()}><Icon name="settings" size={12} /></button>
  </div>
  <div role={one ? 'radiogroup' : 'group'} aria-label={open}>
    {#each listed as c (c.id)}
      {const on = $derived(one ? c.id === settings.current : c.ticked)}
      <button
        type="button"
        role={one ? 'radio' : 'checkbox'}
        aria-checked={on}
        title={c.title}
        data-client={c.id}
        {@attach context(() => menuFor(c))}
        class={['flex h-6.5 w-full items-center gap-2 rounded-md px-1.5', one && on ? 'bg-(--ds-row-on) font-medium text-(--ds-row-on-ink) shadow-(--ds-row-on-shadow)' : 'text-fg-2 hover:bg-hover hover:text-fg']}
        onclick={() => act.client(c.id)}>
        {#if !one}
          <span class={['grid size-3.5 flex-none place-items-center rounded-sm', on ? 'bg-primary text-primary-foreground' : 'text-transparent inset-ring-[1.5px] inset-ring-fg-3']}><Icon name="check" size={10} /></span>
        {/if}
        <span class="truncate-1 min-w-0 flex-1">{c.name}</span>
        {#if c.failed}<Icon name="alert" size={12} class="text-danger" />{/if}
      </button>
    {/each}
  </div>

  {#if listed.some((c) => c.real)}
    <div class="mt-2 flex min-h-6 items-center gap-1.5 border-t border-line px-1.5 pt-1.5 text-2xs text-fg-3" title={ui.worker.title} data-worker>
      <i class={['mjcp-dot', ui.worker.state === 'on' && 'is-on', ui.worker.state === 'off' && 'is-off']} role="img" aria-label={ui.worker.text}></i>
      <span class={['truncate-1 min-w-0 flex-1', ui.worker.busy && 'opacity-60']}>Windows · {ui.worker.text}</span>
      {#if ui.worker.state !== 'on'}<IconButton size="sm" icon="settings" label="Start or set up the worker" onclick={() => act.emulatorSettings('outlookWorker')} />{/if}
      <IconButton size="sm" icon="reset" label="Check the Windows worker now" onclick={act.checkWorker} />
    </div>
  {/if}
</div>
<XrayList {ui} />
<ToolsList {ui} />
