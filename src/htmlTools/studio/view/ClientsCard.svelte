<!-- The card over the preview: one client or all of them, which ones, and the tools. -->
<script lang="ts">
  import { type MenuItem, SEP, context, tidy, titled } from '../../../core/contextMenu';
  import { clientGroupIcon } from '../../../clientPreview/clientIcons';
  import Icon from '../../../ui/kit/Icon.svelte';
  import IconButton from '../../../ui/kit/IconButton.svelte';
  import Segmented from '../../../ui/kit/Segmented.svelte';
  import type { StudioUi } from '../ui.svelte';
  import ToolsList from './ToolsList.svelte';

  let { ui }: { ui: StudioUi } = $props();
  // svelte-ignore state_referenced_locally (the same while Studio is open)
  const { act, prefs, settings } = ui;

  const one = $derived(settings.view === 'one');
  const groups = $derived([...new Set(ui.clients.map((c) => c.group))]);
  /** A brand looked at without changing the preview, until another client is picked. */
  let browsed = $state.raw<{ group: string; from: string } | null>(null);
  const open = $derived.by(() => {
    const own = ui.clients.find((c) => c.id === settings.current)?.group;
    const g = browsed?.from === settings.current ? browsed.group : own;
    return g && groups.includes(g) ? g : groups[0];
  });
  const listed = $derived(ui.clients.filter((c) => c.group === open));
  const tickedIn = (group: string) => ui.clients.filter((c) => c.group === group && c.ticked).length;
  const browse = (group: string) => (browsed = { group, from: settings.current });

  const menuFor = (c: (typeof ui.clients)[number]): MenuItem[] =>
    tidy([
      titled(c.name, 'inbox'),
      { label: 'Show only this one', icon: 'eye', run: () => (settings.view === 'one' || act.view('one'), act.client(c.id)) },
      !one && { label: c.ticked ? 'Leave out of All' : 'Show in All', icon: 'check', run: () => act.client(c.id) },
      { label: one ? 'Every client side by side' : 'One client at a time', icon: 'grid', run: () => act.view(one ? 'all' : 'one') },
      SEP,
      { label: 'Render again', icon: 'reset', disabled: !ui.ready, run: act.rerender },
      { label: 'Dark mode', icon: 'moon', checked: settings.dark || undefined, run: act.toggleDark },
      SEP,
      { label: 'Order and hide clients…', icon: 'settings', run: () => act.emulatorSettings() },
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

<aside
  aria-label="Clients and tools"
  hidden={!prefs.right || ui.empty}
  data-clients-card
  class="ui absolute right-4 top-2.5 z-12 flex max-h-[calc(100%-60px-var(--mhw-insp-h,0px))] w-(--mhw-card-w) origin-top-right flex-col overflow-y-auto rounded-lg border border-line-2 bg-chrome text-xs shadow-pop motion-safe:animate-[mhw-card-in_.14s_ease-out]">
  <div class="flex flex-none items-center gap-0.5 px-2 pt-2">
    <Segmented
      label="Preview"
      size="sm"
      options={[
        { value: 'one', label: 'One', title: 'One client at a time' },
        { value: 'all', label: 'All', title: 'Every ticked client side by side' },
      ]}
      value={settings.view}
      onchange={act.view} />
    <span class="flex-1"></span>
    <IconButton size="sm" icon="reset" label="Render again (real renders skip their cache). With test data: this case now, then every other case" disabled={!ui.ready} onclick={act.rerender} />
    <IconButton size="sm" icon="moon" label="Dark mode, where the client’s dark mode is modeled" aria-pressed={settings.dark} data-dark onclick={act.toggleDark} />
  </div>

  <div class="flex-none p-2">
    <div bind:this={tabs} role="tablist" aria-label="Email clients" class="grid auto-cols-fr grid-flow-col gap-0.5 rounded-md bg-raised p-0.5">
      {#each groups as g, i (g)}
        {const n = $derived(tickedIn(g))}
        <button
          type="button"
          role="tab"
          aria-label={g}
          aria-selected={g === open}
          tabindex={g === open ? 0 : -1}
          title={one ? g : `${g}: ${n} of ${ui.clients.filter((c) => c.group === g).length} shown`}
          class={['grid h-7 place-items-center rounded-sm', g === open ? 'bg-raised-2 text-fg' : 'text-fg-2 hover:bg-hover', !one && !n && 'opacity-40 grayscale']}
          onclick={() => browse(g)}
          onkeydown={(e) => onTabKey(e, i)}>{@html clientGroupIcon(g, 'block size-3.5 object-contain')}</button>
      {/each}
    </div>

    <div class="flex items-center gap-1.5 px-1.5 pb-0.5 pt-2 text-2xs font-semibold text-fg-3">
      <span class="flex-1">{open}</span>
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
          class={['flex h-6.5 w-full items-center gap-2 rounded-md px-1.5', one && on ? 'bg-primary-soft font-medium text-fg' : 'text-fg-2 hover:bg-hover hover:text-fg']}
          onclick={() => act.client(c.id)}>
          {#if !one}
            <span class={['grid size-3.5 flex-none place-items-center rounded-sm', on ? 'bg-primary text-primary-foreground' : 'text-transparent shadow-[inset_0_0_0_1.5px_var(--mj-fg-3)]']}><Icon name="check" size={10} /></span>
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
  <ToolsList {ui} />
</aside>
