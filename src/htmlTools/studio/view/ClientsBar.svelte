<!-- The bar over the preview: a brand icon each, the brand's clients in a menu, one client or all of them. -->
<script lang="ts">
  import { clientGroupIcon } from '../../../clientPreview/clientIcons';
  import Icon from '../../../ui/kit/Icon.svelte';
  import IconButton from '../../../ui/kit/IconButton.svelte';
  import Segmented from '../../../ui/kit/Segmented.svelte';
  import type { StudioUi } from '../ui.svelte';
  import BarMenu from './BarMenu.svelte';

  let { ui }: { ui: StudioUi } = $props();
  // svelte-ignore state_referenced_locally (the same while Studio is open)
  const { act, prefs, settings } = ui;

  const one = $derived(settings.view === 'one');
  const groups = $derived([...new Set(ui.clients.map((c) => c.group))]);
  /** Side by side: the brand whose clients are listed to tick. */
  let browsed = $state.raw<{ group: string; from: string } | null>(null);
  const open = $derived.by(() => {
    const own = ui.clients.find((c) => c.id === settings.current)?.group;
    const g = browsed?.from === settings.current ? browsed.group : own;
    return g && groups.includes(g) ? g : groups[0];
  });
  const listed = $derived(ui.clients.filter((c) => c.group === open));
  const current = $derived(listed.find((c) => c.id === settings.current));
  const tickedIn = (group: string) => ui.clients.filter((c) => c.group === group && c.ticked).length;
  /** One client at a time: a brand shows its first client. Side by side: its clients to tick. */
  const browse = (group: string) => {
    if (group === open) return;
    const first = one && ui.clients.find((c) => c.group === group);
    browsed = { group, from: settings.current };
    if (first) act.client(first.id);
  };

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

<div
  role="toolbar"
  aria-label="Clients"
  hidden={!prefs.right || ui.empty}
  data-clients-bar
  class="ui relative z-12 flex h-[34px] flex-none items-center gap-1.5 border-b border-line bg-chrome px-2 text-xs">
  <div bind:this={tabs} role="tablist" aria-label="Email clients" class="flex flex-none gap-0.5">
    {#each groups as g, i (g)}
      {const n = $derived(tickedIn(g))}
      <button
        type="button"
        role="tab"
        aria-label={g}
        aria-selected={g === open}
        tabindex={g === open ? 0 : -1}
        title={one ? g : `${g}: ${n} of ${ui.clients.filter((c) => c.group === g).length} shown`}
        class={['grid h-6.5 w-7.5 place-items-center rounded-md', g === open ? 'bg-raised-2 text-fg' : 'text-fg-2 hover:bg-hover', !one && !n && 'opacity-40 grayscale']}
        onclick={() => browse(g)}
        onkeydown={(e) => onTabKey(e, i)}>{@html clientGroupIcon(g, 'block size-4 object-contain')}</button>
    {/each}
  </div>
  <BarMenu title={`${open} clients`} data-client-menu>
    {#snippet label()}<span class="truncate-1 min-w-0">{one ? (current?.name ?? open) : `${tickedIn(open)} of ${listed.length}`}</span>{/snippet}
    <div role={one ? 'radiogroup' : 'group'} aria-label={open}>
      {#each listed as c (c.id)}
        {const on = $derived(one ? c.id === settings.current : c.ticked)}
        <button
          type="button"
          role={one ? 'radio' : 'checkbox'}
          aria-checked={on}
          title={c.title}
          data-client={c.id}
          class={['flex h-7 w-full items-center gap-2 rounded-md px-2', one && on ? 'bg-primary-soft font-medium text-fg' : 'text-fg-2 hover:bg-hover hover:text-fg']}
          onclick={() => act.client(c.id)}>
          {#if !one}
            <span class={['grid size-3.5 flex-none place-items-center rounded-sm', on ? 'bg-primary text-primary-foreground' : 'text-transparent shadow-[inset_0_0_0_1.5px_var(--mj-fg-3)]']}><Icon name="check" size={10} /></span>
          {/if}
          <span class="truncate-1 min-w-0 flex-1 text-left">{c.name}</span>
          {#if c.failed}<Icon name="alert" size={12} class="text-danger" />{/if}
        </button>
      {/each}
    </div>
    <div class="mt-1 border-t border-line pt-1">
      {#if listed.some((c) => c.real)}
        <div class="flex min-h-7 items-center gap-1.5 px-2 text-fg-3" title={ui.worker.title} data-worker>
          <i class={['mjcp-dot', ui.worker.state === 'on' && 'is-on', ui.worker.state === 'off' && 'is-off']} role="img" aria-label={ui.worker.text}></i>
          <span class={['truncate-1 min-w-0 flex-1', ui.worker.busy && 'opacity-60']}>Windows · {ui.worker.text}</span>
          {#if ui.worker.state !== 'on'}<IconButton size="sm" icon="settings" label="Start or set up the worker" onclick={() => act.emulatorSettings('outlookWorker')} />{/if}
          <IconButton size="sm" icon="reset" label="Check the Windows worker now" onclick={act.checkWorker} />
        </div>
      {/if}
      <button type="button" class="flex h-7 w-full items-center gap-2 rounded-md px-2 text-fg-2 hover:bg-hover hover:text-fg" onclick={() => act.emulatorSettings()}><Icon name="settings" size={13} />Choose clients…</button>
    </div>
  </BarMenu>
  <span class="flex-1"></span>
  <IconButton size="sm" icon="reset" label="Render again (real renders skip their cache). With test data: this case now, then every other case" disabled={!ui.ready} onclick={act.rerender} />
  <IconButton size="sm" icon="moon" label="Dark mode, where the client’s dark mode is modeled" aria-pressed={settings.dark} data-dark onclick={act.toggleDark} />
  <Segmented
    label="Preview"
    size="sm"
    options={[
      { value: 'one', label: 'One', title: 'One client at a time' },
      { value: 'all', label: 'All', title: 'Every ticked client side by side' },
    ]}
    value={settings.view}
    onchange={act.view} />
</div>
