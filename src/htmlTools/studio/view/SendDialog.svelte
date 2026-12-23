<!-- Send a test: everyone sent to before, ticked or not; more are added at the top. -->
<script lang="ts">
  import { keyHint as mod } from '../../../core/dom';
  import type { Recipients } from '../../../send/recipients.svelte';
  import Tick from '../../../send/view/Tick.svelte';
  import { isEmail } from '../../../sendTest';
  import Button from '../../../ui/kit/Button.svelte';
  import Icon from '../../../ui/kit/Icon.svelte';
  import IconButton from '../../../ui/kit/IconButton.svelte';
  import { floatingLayerOpen } from '../../../ui/kit/layers';
  import TextInput from '../../../ui/kit/TextInput.svelte';
  import type { StudioSend } from '../send.svelte';

  let { send, to: r }: { send: StudioSend; to: Recipients } = $props();

  const picked = $derived(send.people.filter(r.has).length);
  const shownOn = $derived(send.shown.filter(r.has).length);
  const all = $derived(send.shown.length > 0 && shownOn === send.shown.length ? true : shownOn ? 'mixed' : false);
  const q = $derived(r.typed.trim());
  /** Who Send goes to: the ticked, and a whole address still in the field. */
  const count = $derived(picked + (isEmail(q) && !r.has(q) ? 1 : 0));
  const hint = $derived(!send.people.length ? 'No addresses yet. Type one above and press Enter.' : isEmail(q) ? `Press Enter to add ${q}` : 'No address matches.');

  let dialog = $state<HTMLElement>();
  const toggleAll = () => (all === true ? r.remove(...send.shown) : r.add(...send.shown));

  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void send.send();
    } else if (e.key === 'Tab') {
      const f = Array.from(dialog!.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"]), input'));
      const [first, last] = [f[0], f[f.length - 1]];
      const at = document.activeElement;
      if (e.shiftKey ? at === first : at === last) (e.preventDefault(), (e.shiftKey ? last : first).focus());
    }
  }
  function onInputKey(e: KeyboardEvent) {
    if (e.key !== 'Enter' || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    q ? send.add() : void send.send();
  }
  const focusField = (node: HTMLElement) => {
    const before = document.activeElement as HTMLElement | null;
    node.querySelector('input')?.focus();
    return () => before?.isConnected && before.focus();
  };
  const escape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || floatingLayerOpen()) return;
    e.preventDefault();
    e.stopPropagation();
    send.close();
  };
</script>

<svelte:document onkeydowncapture={escape} />

<!-- svelte-ignore a11y_no_static_element_interactions (Escape and Close do the same) -->
<div class="ui fixed inset-0 z-60 flex items-start justify-center bg-[rgb(14_17_19/0.55)] px-4 pb-4 pt-[12vh] text-xs" data-send-dialog onpointerdown={(e) => e.target === e.currentTarget && send.close()}>
  <div bind:this={dialog} role="dialog" aria-modal="true" aria-labelledby="mhw-send-title" tabindex="-1" class="flex max-h-[76vh] w-full max-w-130 flex-col rounded-xl bg-popover shadow-pop outline-1 outline-line-2" {onkeydown} {@attach focusField}>
    <div class="flex items-start gap-3 pb-3 pl-4.5 pr-3 pt-4">
      <div class="min-w-0 flex-1">
        <h2 id="mhw-send-title" class="text-md font-semibold">Send a test</h2>
        <p class="truncate-1 text-fg-2" title={send.subject} data-subject>{send.subject}</p>
      </div>
      <IconButton icon="close" label="Close (Esc)" onclick={send.close} />
    </div>
    <div class="flex gap-2 px-4.5 pb-2">
      <TextInput
        class="flex-1"
        bind:value={r.typed}
        placeholder="Add an address, or find one"
        aria-label="Add or find an address"
        autocomplete="off"
        inputmode="email"
        spellcheck="false"
        oninput={() => (send.error = '')}
        onpaste={() => setTimeout(() => /[,;\s]/.test(r.typed.trim()) && send.add())}
        onkeydown={onInputKey} />
      <Button icon="plus" title="Add the address (Enter). Paste several, separated by commas, to add them all." disabled={!q} onclick={send.add}>Add</Button>
    </div>
    {#if send.error}<p class="px-4.5 pb-2 text-danger" role="alert">{send.error}</p>{/if}

    {#if send.shown.length}
      <button type="button" role="checkbox" aria-checked={all} class="group/tick mx-2 flex h-8 flex-none items-center gap-2.5 rounded-md px-2.5 text-fg-2 hover:text-fg" data-all onclick={toggleAll}>
        <Tick on={all} />
        <span class="flex-1">{q ? 'Select all shown' : 'Select all'}</span>
        {#if picked}<span class="tabular text-fg-3">{picked} selected</span>{/if}
      </button>
    {/if}
    <div class="min-h-32 flex-1 overflow-y-auto border-t border-line p-2" role="group" aria-label="Recipients">
      {#each send.shown as addr (addr.toLowerCase())}
        {const on = $derived(r.has(addr))}
        {const name = $derived(r.nameOf(addr))}
        <div class="group flex items-center rounded-md hover:bg-hover" data-person={addr}>
          <button type="button" role="checkbox" aria-checked={on} aria-label={r.label(addr)} class="group/tick flex min-h-9 min-w-0 flex-1 items-center gap-2.5 px-2.5 py-1" onclick={() => ((send.error = ''), r.toggle(addr))}>
            <Tick {on} />
            <span class="min-w-0 flex-1">
              {#if name}<span class="truncate-1 block font-medium">{name}</span>{/if}
              <span class={['truncate-1 block', name && 'text-2xs text-fg-2']}>{addr}</span>
            </span>
          </button>
          <button type="button" class="mr-1.5 grid size-6 flex-none place-items-center rounded-sm text-fg-3 opacity-0 hover:bg-active hover:text-fg focus-visible:opacity-100 group-hover:opacity-100" title={`Forget ${addr}`} aria-label={`Forget ${addr}`} data-forget onclick={() => send.forget(addr)}><Icon name="close" size={12} /></button>
        </div>
      {:else}
        <p class="px-3 py-7 text-center text-fg-3" data-hint>{hint}</p>
      {/each}
    </div>
    <div class="flex items-center gap-2 border-t border-line py-3 pl-4.5 pr-3">
      <span class="truncate-1 min-w-0 flex-1 text-fg-3">{send.from && `From ${send.from}`}</span>
      <Button variant="ghost" onclick={send.close}>Cancel</Button>
      <Button variant="primary" icon="send" title={`Send the output to the ticked addresses (${mod('Enter')})`} disabled={send.sending || !count} data-go onclick={send.send}>{send.sending ? 'Sending…' : count ? `Send to ${count}` : 'Send'}</Button>
    </div>
  </div>
</div>
