<!-- A panel's 3-dot menu: every tab, to open it, to show or hide it, and to put it elsewhere. -->
<script lang="ts">
  import { tick } from 'svelte';
  import Button from '../kit/Button.svelte';
  import Icon from '../kit/Icon.svelte';
  import { fromStore } from '../kit/store';
  import { dragOrder } from './dragOrder';
  import { type TabBarId, type TabInfo, inOrder, moveTab, showTab, tabStore } from './tabOrder';

  type Props = { bar: TabBarId; tabs: TabInfo[]; active: string; go: (id: string) => void; anchor: DOMRect; onclose: () => void };
  let { bar, tabs, active, go, anchor, onclose }: Props = $props();

  // svelte-ignore state_referenced_locally (one menu is about one bar)
  const store = tabStore(bar);
  const now = fromStore(store.get, store.subscribe);
  const ids = $derived(tabs.map((t) => t.id));
  const listed = $derived(inOrder(now.current, ids).map((id) => tabs.find((t) => t.id === id)!));
  const changed = $derived(now.current.order.length > 0 || now.current.hidden.length > 0);
  let el = $state<HTMLElement>();
  let size = $state({ w: 224, h: 200 });
  // Under its button; above it at the bottom of the window.
  const top = $derived(anchor.bottom + 4 + size.h > innerHeight - 8 ? Math.max(8, anchor.top - 4 - size.h) : anchor.bottom + 4);
  const left = $derived(Math.max(8, Math.min(anchor.left, innerWidth - size.w - 8)));

  const isOn = (id: string) => !now.current.hidden.includes(id);
  const flip = (id: string) => store.set(showTab(now.current, id, !isOn(id)));
  const open = (id: string) => {
    onclose();
    go(id);
  };
  async function onkeydown(e: KeyboardEvent, id: string) {
    if (e.key === ' ') {
      e.preventDefault();
      return flip(id);
    }
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    e.stopPropagation();
    store.set(moveTab(now.current, ids, id, inOrder(now.current, ids).indexOf(id) + (e.key === 'ArrowUp' ? -1 : 1)));
    await tick();
    el?.querySelector<HTMLElement>(`[data-st="${id}"] [role]`)?.focus();
  }
</script>

<svelte:document
  onpointerdowncapture={(e) => !el?.contains(e.target as Node) && onclose()}
  onkeydowncapture={(e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    onclose();
  }} />
<svelte:window onblur={onclose} onresize={onclose} />

<div
  bind:this={el}
  role="menu"
  aria-label="Tabs of this panel"
  class="ui fixed z-1000 w-56 rounded-lg bg-popover text-xs shadow-pop outline-1 outline-line-2"
  style:left={`${left}px`}
  style:top={`${top}px`}
  data-tabs-menu
  {@attach (node: HTMLElement) => {
    size = { w: node.offsetWidth || 224, h: node.offsetHeight || 200 };
    node.querySelector<HTMLElement>('[role="menuitemcheckbox"]')?.focus({ focusVisible: false } as FocusOptions);
  }}>
  <div class="p-1" {@attach (host: HTMLElement) => dragOrder(host, { axis: 'y', move: (id, index) => store.set(moveTab(now.current, ids, id, index)) })}>
    {#each listed as t (t.id)}
      {const on = $derived(isOn(t.id))}
      <div class="group flex h-7 items-center rounded-md hover:bg-hover has-focus-visible:bg-hover data-dragged:bg-active" data-st={t.id}>
        <svg viewBox="0 0 16 16" class="ml-1 size-3.5 flex-none cursor-grab text-fg-3 opacity-50 group-hover:opacity-100" aria-hidden="true">{#each [4, 8, 12] as y (y)}<circle cx="6" cy={y} r="1.1" fill="currentColor" /><circle cx="10" cy={y} r="1.1" fill="currentColor" />{/each}</svg>
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={on}
          title="Open it · drag (or Alt+↑/↓) to move · Space: show or hide"
          class={['truncate-1 h-full min-w-0 flex-1 px-1.5 text-left focus-visible:outline-none!', !on && 'text-fg-3', t.id === active && 'font-semibold']}
          onclick={() => open(t.id)}
          onkeydown={(e) => onkeydown(e, t.id)}>{t.label}</button>
        <button type="button" tabindex="-1" aria-label={`${on ? 'Hide' : 'Show'} ${t.label}`} title={on ? 'Hide this tab' : 'Show this tab'} data-check={on} class="grid h-full w-8 flex-none place-items-center" onclick={() => flip(t.id)}>
          <span class={['grid size-3.5 place-items-center rounded-[4px] outline-1 -outline-offset-1', on ? 'bg-primary text-primary-foreground outline-primary' : 'outline-line-2']}>{#if on}<Icon name="check" size={11} />{/if}</span>
        </button>
      </div>
    {/each}
  </div>
  <div class="flex h-8 items-center border-t border-line pl-2.5 pr-1 text-2xs text-fg-3">
    <span class="flex-1">Drag to move</span>
    {#if changed}<Button variant="ghost" size="sm" title="Every tab back in its place, all shown" data-reset onclick={() => store.set({ order: [], hidden: [] })}>Reset</Button>{/if}
  </div>
</div>
