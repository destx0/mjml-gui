<!--
  Who gets it: chips in a field with suggestions as you type, the remembered
  people to tick, and the open file's own recipients one click away.
-->
<script lang="ts">
  import { type MenuItem, SEP, context, tidy, titled } from '../../core/contextMenu';
  import Button from '../../ui/kit/Button.svelte';
  import Icon from '../../ui/kit/Icon.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import { isEmail } from '../../sendTest';
  import type { Recipients, Suggestion } from '../recipients.svelte';
  import type { SendItem } from '../item.svelte';
  import type { Snippet } from 'svelte';
  import Tick from './Tick.svelte';

  type Props = { recipients: Recipients; item: SendItem; /** Beside the field: Send. */ children: Snippet };
  let { recipients: r, item, children }: Props = $props();

  let input = $state<HTMLInputElement>();
  /** The list is open: for what's typed, or (arrow down) for everyone. */
  let listing = $state<'' | 'typed' | 'all'>('');
  let at = $state(0);
  const q = $derived(r.typed.trim().toLowerCase());
  const matches = $derived(listing && (q || listing === 'all') ? r.suggest(q, item.people.map((a) => a.address)) : []);
  const active = $derived(Math.min(at, matches.length - 1));

  const savedOn = $derived(r.saved.filter(r.has).length);
  /** The file's own people, not picked and not remembered. */
  const hints = $derived.by(() => {
    const known = new Set([...r.to, ...r.saved].map((a) => a.toLowerCase()));
    const cc = new Set(item.compiled?.cc);
    return item.people
      .filter((a) => !known.has(a.address.toLowerCase()) && known.add(a.address.toLowerCase()))
      .slice(0, 4)
      .map((a) => ({ address: a.address, why: cc.has(a) ? 'In the file’s Cc' : 'In the file’s To' }));
  });

  export const focus = () => input?.focus();

  function commit() {
    listing = '';
    return r.commit();
  }
  function pick(s: Suggestion) {
    r.typed = '';
    listing = '';
    r.add(s.address);
    input?.focus();
  }
  function onkeydown(e: KeyboardEvent) {
    const open = matches.length > 0;
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'ArrowDown' || (open && e.key === 'ArrowUp')) {
      e.preventDefault();
      if (!open) [listing, at] = ['all', 0];
      else at = e.key === 'ArrowDown' ? (active + 1) % matches.length : active <= 0 ? matches.length - 1 : active - 1;
      return;
    }
    if (open && e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      listing = '';
      return;
    }
    if (open && active >= 0 && (e.key === 'Enter' || e.key === 'Tab') && !mod) {
      e.preventDefault();
      return pick(matches[active]);
    }
    // A space ends an address, but not a name being typed (“Jane Doe <…>”, or searching “jane d”).
    const ends = ['Enter', ',', ';', 'Tab'].includes(e.key) || (e.key === ' ' && isEmail(r.typed));
    if (ends && r.typed.trim() && !(e.key === 'Enter' && mod)) {
      if (e.key !== 'Tab') e.preventDefault();
      commit();
      return;
    }
    if (e.key === 'Backspace' && !r.typed && r.to.length) r.to = r.to.slice(0, -1);
  }
  function oninput() {
    listing = 'typed';
    // A whole address typed: Enter takes it as it is.
    at = isEmail(q) ? -1 : 0;
  }
  const show = (node: HTMLElement) => node.scrollIntoView?.({ block: 'nearest' });

  const personMenu = (addr: string): MenuItem[] =>
    tidy([
      titled(addr, 'mail'),
      r.has(addr) ? { label: 'Don’t send to them', icon: 'close', run: () => r.remove(addr) } : { label: 'Send to them', icon: 'check', run: () => r.add(addr) },
      { label: 'Copy address', icon: 'copy', run: () => navigator.clipboard?.writeText(addr) },
      SEP,
      r.saved.includes(addr) && { label: 'Forget this address', icon: 'trash', danger: true, run: () => (r.forget(addr), r.remove(addr)) },
    ]);
</script>

{#snippet marked(text: string)}
  {const i = $derived(q ? text.toLowerCase().indexOf(q) : -1)}
  {#if i < 0}{text}{:else}{text.slice(0, i)}<mark class="bg-transparent text-primary">{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}{/if}
{/snippet}

<div class="relative flex items-start gap-2.5">
  <label for="send-to" class="w-5 flex-none pt-1.5 text-fg-3">To</label>
  <!-- svelte-ignore a11y_no_static_element_interactions (a click beside the text goes to the input) -->
  <div
    class="flex min-h-8 min-w-0 flex-1 cursor-text flex-wrap items-center gap-1 rounded-md bg-field p-1 focus-within:shadow-[inset_0_0_0_1px_var(--mj-accent)]"
    data-to
    onmousedown={(e) => e.target === e.currentTarget && (e.preventDefault(), input?.focus())}>
    {#each r.to as addr (addr)}
      {const ok = $derived(isEmail(addr))}
      <span class={['inline-flex h-6 max-w-full items-center rounded-full pl-2 pr-0.5', ok ? 'bg-raised-2' : 'bg-[var(--mj-override-soft)] text-danger']} title={ok ? r.label(addr) : 'Not a valid email address'} data-chip={addr} {@attach context(() => personMenu(addr))}>
        <span class="truncate-1">{addr}</span>
        <button type="button" class="grid size-5 flex-none place-items-center rounded-full text-fg-3 hover:bg-active hover:text-fg" title={`Remove ${addr}`} aria-label={`Remove ${addr}`} onclick={() => (r.remove(addr), input?.focus())}><Icon name="close" size={10} /></button>
      </span>
    {/each}
    <input
      bind:this={input}
      bind:value={r.typed}
      id="send-to"
      type="text"
      inputmode="email"
      autocomplete="off"
      role="combobox"
      aria-autocomplete="list"
      aria-controls="send-suggest"
      aria-expanded={matches.length > 0}
      aria-activedescendant={matches.length && active >= 0 ? `send-opt-${active}` : undefined}
      placeholder={r.to.length ? '' : 'Add addresses'}
      class="h-6 min-w-36 flex-1 px-1 outline-none!"
      {onkeydown}
      {oninput}
      onpaste={() => setTimeout(commit)}
      onblur={commit} />
  </div>
  {@render children()}

  {#if matches.length}
    <div id="send-suggest" role="listbox" aria-label="Remembered recipients" class="absolute bottom-full left-7.5 z-10 mb-1.5 max-h-72 w-105 max-w-[calc(100%-30px)] overflow-auto rounded-lg bg-popover p-1 shadow-pop outline-1 outline-line-2" data-suggest>
      {#each matches as m, n (m.address)}
        <!-- svelte-ignore a11y_click_events_have_key_events (the field handles the keys) -->
        <div
          id={`send-opt-${n}`}
          role="option"
          tabindex="-1"
          aria-selected={n === active}
          class={['group flex min-h-8 cursor-pointer items-center gap-2 rounded-md py-1 pl-2.5 pr-1', n === active && 'bg-active']}
          {@attach n === active && show}
          onmousedown={(e) => e.preventDefault()}
          onmousemove={() => (at = n)}
          onclick={() => pick(m)}>
          <span class="min-w-0 flex-1">
            {#if m.name}<span class="truncate-1 block font-semibold">{@render marked(m.name)}</span>{/if}
            <span class={['truncate-1 block', m.name ? 'text-2xs text-fg-3' : 'text-fg-2']}>{@render marked(m.address)}</span>
          </span>
          {#if m.recent}
            <IconButton size="sm" icon="close" label={`Forget ${m.address}`} tabindex={-1} class={['size-6 group-hover:opacity-100', n !== active && 'opacity-0']} data-forget onclick={(e) => (e.stopPropagation(), r.forget(m.address))} />
          {:else}
            <span class="flex-none pr-1.5 text-2xs text-fg-3">In the file</span>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</div>

{#if r.saved.length}
  <div class="-m-1 ml-6.5 flex max-h-24 flex-wrap items-center gap-x-3 gap-y-0.5 overflow-auto p-1" role="group" aria-label="Saved recipients" data-people>
    {#each r.saved as addr (addr)}
      {const on = $derived(r.has(addr))}
      <span class="group inline-flex h-6 max-w-full items-center" data-person={addr} {@attach context(() => personMenu(addr))}>
        <button type="button" role="checkbox" aria-checked={on} aria-label={`Send to ${addr}`} title={r.label(addr)} class={['group/tick inline-flex h-full min-w-0 items-center gap-1.5', on ? 'text-fg' : 'text-fg-2 hover:text-fg']} onclick={() => r.toggle(addr)}>
          <Tick {on} />
          <span class="truncate-1 max-w-56">{addr}</span>
        </button>
        <button type="button" class="grid size-5 flex-none place-items-center rounded-sm text-fg-3 opacity-0 hover:bg-active hover:text-fg focus-visible:opacity-100 group-hover:opacity-100" title={`Forget ${addr}`} aria-label={`Forget ${addr}`} data-forget onclick={() => (r.forget(addr), r.remove(addr))}><Icon name="close" size={10} /></button>
      </span>
    {/each}
    {#if r.saved.length > 1}
      <span class="inline-flex">
        {#if savedOn < r.saved.length}<Button variant="ghost" size="sm" title="Tick everyone in your saved list" data-all onclick={() => r.add(...r.saved)}>All</Button>{/if}
        {#if savedOn}<Button variant="ghost" size="sm" title="Untick everyone in your saved list" data-none onclick={() => r.remove(...r.saved)}>Clear</Button>{/if}
      </span>
    {/if}
  </div>
{/if}
{#if hints.length}
  <div class="ml-7.5 flex flex-wrap gap-1" data-hints>
    {#each hints as h (h.address)}
      <Button variant="ghost" size="sm" icon="plus" title={`${r.nameOf(h.address) ? `${r.nameOf(h.address)}. ` : ''}${h.why}. Click to add.`} onclick={() => r.add(h.address)}>{h.address}</Button>
    {/each}
  </div>
{/if}
