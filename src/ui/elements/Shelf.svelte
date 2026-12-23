<!--
  Only the groups, what this email already uses and a few quick ones. Pointing
  at a group opens a wide shelf over the canvas; a click keeps it open.
-->
<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import Icon from '../kit/Icon.svelte';
  import Element from './Element.svelte';
  import { GROUPS, type ElementItem, type GroupId } from './catalog';
  import { ownKeys, portal } from './portal';
  import type { Previews } from './preview';
  import { specimen } from './specimens';

  type Props = { items: ElementItem[]; previews: Previews; drawn: number; used: ReadonlyMap<string, number>; recent: string[]; open: boolean };
  let { items, previews, drawn, used, recent, open = $bindable() }: Props = $props();

  const ICONS: Record<GroupId, string> = { content: 'h2', layout: 'row-1-2', code: 'raw', sections: 'sections', cards: 'cards', parts: 'parts', library: 'library', ready: 'ready' };
  /** Until enough were used, these fill the row. */
  const USUAL = ['p', 'btn', 'img', 'h2', 'row-2', 'list', 'hr', 'spacer'];

  const groups = $derived(GROUPS.map((g) => ({ ...g, items: items.filter((i) => i.group === g.id) })).filter((g) => g.items.length));
  let shown = $state<GroupId | null>(null);
  let pinned = false;
  const group = $derived(open && shown ? groups.find((g) => g.id === shown) : undefined);

  const inEmail = $derived(
    items
      .filter((i) => i.component && used.get(i.component.path))
      .sort((a, b) => used.get(b.component!.path)! - used.get(a.component!.path)! || a.label.localeCompare(b.label))
      .slice(0, 8),
  );
  const quick = $derived.by(() => {
    const known = [...recent, ...USUAL.map((k) => `mahb-${k}`)].map((id) => items.find((i) => i.id === id)).filter((i) => i && !i.component) as ElementItem[];
    return known.filter((i, n) => known.indexOf(i) === n).slice(0, 8);
  });

  let list = $state<HTMLElement>();
  let place = $state({ right: 0, top: 0, bottom: 0, width: 420 });
  function show(id: GroupId) {
    const panel = (list?.closest('.mjf-right') ?? list)?.getBoundingClientRect();
    if (panel) place = { right: window.innerWidth - panel.left, top: panel.top, bottom: window.innerHeight - panel.bottom, width: Math.min(420, Math.max(240, panel.left - 16)) };
    shown = id;
    open = true;
  }

  let timer: ReturnType<typeof setTimeout>;
  const later = (fn: () => void, ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(fn, ms);
  };
  /** Moving left, to the shelf, passes over other groups: those wait until the pointer rests. */
  function point(e: PointerEvent, id: GroupId) {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    if (open && shown === id) return clearTimeout(timer);
    const leaving = open && e.movementX < 0 && Math.abs(e.movementX) >= Math.abs(e.movementY) * 0.5;
    later(() => ((pinned = false), show(id)), leaving ? 260 : 90);
  }
  const stay = () => clearTimeout(timer);
  const leave = () => (pinned ? clearTimeout(timer) : later(() => (open = false), 320));

  function press(e: MouseEvent, id: GroupId) {
    clearTimeout(timer);
    if (open && shown === id && pinned) return void (open = false);
    pinned = true;
    show(id);
    // From the keyboard: on into the shelf.
    if (!e.detail) setTimeout(() => document.querySelector<HTMLElement>('[data-shelf] [data-mah-block]')?.focus());
  }

  const watch: Attachment = () => {
    const outside = (e: Event) => {
      const el = e.target as HTMLElement | null;
      if (!el?.closest?.('[data-shelf], [data-elements]')) open = false;
    };
    // The canvas is a frame: pressing in it only takes the focus from here.
    const away = () => (open = false);
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      open = false;
      list?.querySelector<HTMLElement>(`[data-shelf-group="${shown}"]`)?.focus();
    };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('blur', away);
    window.addEventListener('resize', away);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('blur', away);
      window.removeEventListener('resize', away);
      window.removeEventListener('keydown', key, true);
    };
  };
  $effect(() => () => clearTimeout(timer));
</script>

<div class="px-1.5 pt-0.5" bind:this={list} role="group" aria-label="Groups" onpointerleave={leave}>
  {#each groups as g (g.id)}
    <button
      type="button"
      class={['flex h-8 w-full items-center gap-2 rounded-md px-1.5 text-left', group?.id === g.id ? 'bg-active' : 'hover:bg-hover']}
      aria-expanded={group?.id === g.id}
      data-shelf-group={g.id}
      onpointermove={(e) => point(e, g.id)}
      onclick={(e) => press(e, g.id)}>
      <span class={['h-[21px] w-[30px] flex-none [&>svg]:size-full', group?.id === g.id ? 'text-primary' : 'text-fg-2']}>{@html specimen(ICONS[g.id])}</span>
      <span class="flex-1">{g.label}</span>
      <Icon name="chevron" size={11} class="rotate-90 text-fg-3" />
    </button>
  {/each}
</div>
{#if inEmail.length}
  <h3 class="px-3 pb-1 pt-3 font-semibold">In this email</h3>
  <div class="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] px-2">
    {#each inEmail as item (item.id)}<Element {item} {previews} {drawn} look="row" />{/each}
  </div>
{/if}
<h3 class="px-3 pb-1 pt-3 font-semibold" title="What you added last">Quick add</h3>
<div class="grid grid-cols-[repeat(auto-fill,minmax(56px,1fr))] px-2">
  {#each quick as item (item.id)}<Element {item} {previews} {drawn} look="tile" />{/each}
</div>

{#if group}
  <div
    class="ui fixed z-[20] overflow-y-auto bg-chrome pb-3 text-2xs shadow-pop"
    data-shelf
    role="group"
    aria-label={group.label}
    style:right="{place.right}px"
    style:top="{place.top}px"
    style:bottom="{place.bottom}px"
    style:width="{place.width}px"
    onpointerenter={stay}
    onpointerleave={leave}
    {@attach portal}
    {@attach ownKeys}
    {@attach watch}>
    <h3 class="px-4 pb-2 pt-3 text-base font-semibold" title={group.title}>{group.label}</h3>
    {#key group.id}
      {#if group.items[0].component}
        <div class="columns-2 gap-3.5 px-4">
          {#each group.items as item (item.id)}<Element {item} {previews} {drawn} look="picture" full told max={230} />{/each}
        </div>
      {:else}
        <div class="grid grid-cols-3 gap-1.5 px-4">
          {#each group.items as item (item.id)}<Element {item} {previews} {drawn} look="block" full />{/each}
        </div>
      {/if}
    {/key}
  </div>
{/if}
