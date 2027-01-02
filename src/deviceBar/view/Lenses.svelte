<!-- How the canvas is seen: as an inbox draws it, and in dark mode. -->
<script lang="ts">
  import type { Editor } from 'grapesjs';
  import { cmdClientPreview, lastClientId, setClientPreview } from '../../clientPreview';
  import { IMAGES_TIP, whyLight } from '../../clientPreview/clients';
  import { setPicturesOff } from '../../clientPreview/pictures';
  import Clients from '../../clientPreview/view/Clients.svelte';
  import { cmdSettings } from '../../core/contracts';
  import { setDarkPreview } from '../../darkMode';
  import { BAR_LABEL } from '../../ui/barLabels';
  import Icon from '../../ui/kit/Icon.svelte';
  import Menu from '../../ui/kit/Menu.svelte';
  import MenuRow from '../../ui/kit/MenuRow.svelte';
  import { viewportOf } from '../viewport';

  let { editor }: { editor: Editor } = $props();

  const view = $derived(viewportOf(editor));
  const now = $derived(view.current);
  const client = $derived(now.client);

  let button: HTMLElement | undefined = $state();
  let open = $state(false);
  const pick = (run: () => void) => () => {
    open = false;
    run();
  };

  const darkTip = $derived.by(() => {
    if (client && !client.dark) return `${whyLight(client)}.`;
    if (client) return now.dark ? `${client.name} in dark mode${client.simulated ? ', simulated' : ''}. Click for light.` : `Draw ${client.name}’s dark mode${client.simulated ? ' (simulated)' : ''}`;
    if (now.dark) return 'Dark mode preview is on. Click to turn off.';
    if (now.scheme === 'light dark') return 'Preview dark mode (the email’s dark colors)';
    if (now.scheme === 'light') return 'Dark mode: this email asks inboxes to keep it light';
    return 'Preview dark mode, roughly as inboxes darken this email. Pick your own dark colors in Design (nothing selected) → Dark mode.';
  });
  const toggle = 'flex h-6 min-w-6 items-center justify-center gap-1.5 rounded-md px-1.5 hover:bg-(--ds-row-hover) hover:text-fg aria-expanded:bg-(--ds-row-hover) aria-expanded:text-fg aria-pressed:bg-(--ds-row-on) aria-pressed:text-(--ds-rail-on-ink)';
</script>

<div class="ui flex h-full min-w-0 items-center gap-0.5 text-2xs font-medium whitespace-nowrap text-fg-2 select-none" role="toolbar" aria-label="Preview lenses">
  <button
    bind:this={button}
    type="button"
    class={toggle}
    data-viewport="client"
    aria-label={client ? client.name : 'Inboxes'}
    aria-pressed={!!client}
    aria-haspopup="menu"
    aria-expanded={open}
    title={client
      ? `${client.name}: the email as this inbox draws it (read-only, redrawn as you edit). Pick another inbox, or Editable canvas to edit.`
      : 'Preview the email in Outlook, Gmail, Apple Mail, Yahoo or AOL, as each inbox draws it'}
    onclick={() => (open = !open)}>
    <Icon name="mail" size={13} /><span class="max-w-[150px] truncate-1 max-[980px]:hidden">{client ? client.name : 'Inboxes'}</span>
  </button>
  <button type="button" class={toggle} data-viewport="dark" aria-label="Dark mode" aria-pressed={now.dark} title={darkTip} onclick={() => setDarkPreview(editor, !now.dark)}><Icon name="moon" size={13} /><span class={BAR_LABEL} aria-hidden="true">Dark</span></button>
  {#if client}
    <button type="button" class={toggle} data-viewport="images" aria-label="Images off" aria-pressed={now.noPictures} title={IMAGES_TIP} onclick={() => setPicturesOff(!now.noPictures)}><Icon name="tImage" size={13} /><span class={BAR_LABEL} aria-hidden="true">Images off</span></button>
  {/if}
</div>

<Menu bind:open anchor={button} label="Inbox previews" class="w-57">
  <MenuRow icon="outline" label="Editable canvas" title="Back to editing (Esc)" checked={!client} onclick={pick(() => setClientPreview(editor, null))} />
  <div class="py-0.5"><Clients menu current={client?.id ?? null} onpick={(v, keep) => ((open = keep), setClientPreview(editor, v.id))} /></div>
  <hr class="mx-1.5 my-1 h-px border-0 bg-line-2" />
  <MenuRow icon="fullscreen" label="Full screen" title="One inbox at a time, with what it changed" onclick={pick(() => editor.runCommand(cmdClientPreview, { layout: 'one', id: client?.id || lastClientId() }))} />
  <MenuRow icon="grid" label="Compare all inboxes" title="Every inbox side by side" onclick={pick(() => editor.runCommand(cmdClientPreview, { layout: 'grid' }))} />
  <MenuRow icon="settings" label="Choose inboxes…" title="Which inboxes are listed, and how Classic Outlook is drawn" onclick={pick(() => editor.runCommand(cmdSettings, { section: 'emulators' }))} />
</Menu>
