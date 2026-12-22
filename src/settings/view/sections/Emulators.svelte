<!--
  The email clients the app previews: drag them (or their whole family) into
  order, switch off the ones nobody needs. Every client list follows.
-->
<script lang="ts">
  import { flip } from 'svelte/animate';
  import Button from '../../../ui/kit/Button.svelte';
  import Icon from '../../../ui/kit/Icon.svelte';
  import Switch from '../../../ui/kit/Switch.svelte';
  import { fromStore } from '../../../ui/kit/store';
  import { clientGroupIcon } from '../../../clientPreview/clientIcons';
  import {
    emulatorGroups,
    emulatorPrefs,
    emulatorsChanged,
    isEmulatorHidden,
    moved,
    onEmulators,
    orderEmulators,
    orderGroups,
    resetEmulators,
    setEmulatorsHidden,
  } from '../../../clientPreview/emulators';
  import { REAL_IDS, VARIANTS } from '../../../htmlTools/studio/types';
  import type { SectionContext } from '../../ui';
  import { toast } from '../../../workspace/ui/kit';
  import Group from '../Group.svelte';
  import Row from '../Row.svelte';
  import Settings from '../Settings.svelte';
  import OutlookWorker from './OutlookWorker.svelte';
  import { useSearch } from '../search.svelte';

  let { ctx }: { ctx: SectionContext } = $props();

  const search = useSearch();
  const store = fromStore(
    () => {
      emulatorPrefs();
      return { changed: emulatorsChanged(), groups: emulatorGroups(VARIANTS).map((g) => ({ ...g, items: g.items.map((v) => ({ v, hidden: isEmulatorHidden(v.id) })) })) };
    },
    onEmulators,
  );
  const shownCount = $derived(store.current.groups.reduce((n, g) => n + g.items.filter((i) => !i.hidden).length, 0));

  // While dragging: the order as it would be dropped, for the family or the clients in it.
  let drag = $state<{ in: string | null; id: string; order: string[] } | null>(null);
  const groups = $derived.by(() => {
    const now = drag;
    const list = store.current.groups;
    if (!now) return list;
    if (now.in === null) return now.order.map((id) => list.find((g) => g.group === id)!);
    return list.map((g) => (g.group === now.in ? { ...g, items: now.order.map((id) => g.items.find((i) => i.v.id === id)!) } : g));
  });
  let said = $state('');

  const place = (inGroup: string | null, order: string[], id: string, name: string) => {
    if (inGroup === null) orderGroups(order);
    else orderEmulators(order);
    said = `${name}: ${order.indexOf(id) + 1} of ${order.length}`;
  };

  const orderOf = (inGroup: string | null) => {
    const list = store.current.groups;
    return inGroup === null ? list.map((g) => g.group) : list.find((g) => g.group === inGroup)!.items.map((i) => i.v.id);
  };

  function startDrag(ev: PointerEvent, inGroup: string | null, id: string, name: string) {
    if (ev.button || search.active) return;
    const grip = ev.currentTarget as HTMLElement;
    const list = grip.closest<HTMLElement>(inGroup === null ? '[data-emu-groups]' : '[data-emu-items]');
    if (!list) return;
    ev.preventDefault();
    grip.focus();
    const start = orderOf(inGroup);
    const heights = new Map(start.map((k, i) => [k, (list.children[i] as HTMLElement).offsetHeight]));
    const others = start.filter((k) => k !== id);
    drag = { in: inGroup, id, order: start };
    const row = list.children[start.indexOf(id)] as HTMLElement;
    const held = ev.clientY - row.getBoundingClientRect().top;
    // It passes a neighbour once its top edge is past that one's middle. Counted
    // from the heights alone, so rows still sliding into place don't matter.
    const move = (e: PointerEvent) => {
      const y = e.clientY - held - list.getBoundingClientRect().top;
      let top = 0;
      let at = 0;
      while (at < others.length && y > top + heights.get(others[at])! / 2) top += heights.get(others[at++])!;
      const order = others.slice();
      order.splice(at, 0, id);
      if (drag && order.join() !== drag.order.join()) drag.order = order;
    };
    const end = (keep: boolean) => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', cancel);
      removeEventListener('keydown', esc, true);
      const done = drag;
      if (keep && done && done.order.join() !== start.join()) place(inGroup, done.order.slice(), id, name);
      drag = null;
    };
    const up = () => end(true);
    const cancel = () => end(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      end(false);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', cancel);
    addEventListener('keydown', esc, true);
  }

  function keyMove(ev: KeyboardEvent, inGroup: string | null, id: string, name: string) {
    const step = ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowUp' ? -1 : ev.key === 'Home' ? -99 : ev.key === 'End' ? 99 : 0;
    if (!step) return;
    ev.preventDefault();
    const grip = ev.currentTarget as HTMLElement;
    place(inGroup, moved(orderOf(inGroup), id, step), id, name);
    // Moving the row in the page drops its focus.
    requestAnimationFrame(() => grip.focus());
  }

  const on = (g: (typeof groups)[number]) => g.items.filter((i) => !i.hidden).length;
  const show = (ids: string[], on: boolean) => {
    if (!setEmulatorsHidden(VARIANTS, ids, !on)) toast('One emulator has to stay.');
  };
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const speed = { duration: still ? 0 : 140 };
</script>

<Group title="Order and visibility">
  {#snippet aside()}
    <span class="flex items-center gap-2 text-xs text-fg-3 tabular">
      {shownCount} of {VARIANTS.length} shown
      {#if store.current.changed}<Button onclick={resetEmulators}>Reset</Button>{/if}
    </span>
  {/snippet}
  <div data-emu-groups>
    {#each groups as g (g.group)}
      <div animate:flip={speed} class="pb-3 last:pb-0 {drag && drag.in === null && drag.id === g.group ? 'relative z-10 rounded-md bg-raised' : ''}">
        <div class="group/emu grid grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] items-center gap-x-2 py-1.5">
          {@render grip(null, g.group, g.group)}
          <span class="grid size-4 place-items-center [&_.emu-icon]:size-4">{@html clientGroupIcon(g.group, 'emu-icon')}</span>
          <span class="text-base font-medium text-fg">{g.group}</span>
          <span class="text-xs text-fg-3 tabular">{on(g)} of {g.items.length}</span>
          <Switch label="Show every {g.group} emulator" checked={on(g) > 0} onchange={(v) => show(g.items.map((i) => i.v.id), v)} />
        </div>
        <div data-emu-items class="pl-7">
          {#each g.items as { v, hidden } (v.id)}
            <div animate:flip={speed} class="group/emu rounded-md {drag?.id === v.id ? 'relative z-10 bg-raised' : ''}">
              <Row label={v.name} keywords="emulator client inbox {g.group} {v.short} order reorder hide show" changed={hidden} dim={hidden} dense id="emulator:{v.id}">
                {#snippet lead()}
                  <span class="flex items-center gap-2 {hidden ? 'opacity-55' : ''}">{@render grip(g.group, v.id, v.name)}<Icon name={v.device === 'phone' ? 'mobile' : 'desktop'} size={14} class="text-fg-3" /></span>
                {/snippet}
                <span class="text-xs text-fg-3 tabular" title={REAL_IDS[v.id] ? 'Drawn on the Windows worker' : v.dark ? 'Its dark mode is modeled too' : undefined}>{v.width} px</span>
                <Switch label="Show {v.name}" checked={!hidden} onchange={(next) => show([v.id], next)} />
              </Row>
            </div>
          {/each}
        </div>
      </div>
    {/each}
  </div>
  <div class="sr-only" aria-live="polite">{said}</div>
</Group>

<Settings section="emulators" group="Studio opens with" {ctx} />
<OutlookWorker {ctx} />

{#snippet grip(inGroup: string | null, id: string, name: string)}
  <button
    type="button"
    class="grid h-7 w-5 cursor-grab touch-none place-items-center rounded-sm text-fg-3 opacity-50 group-hover/emu:opacity-100 hover:text-fg focus-visible:opacity-100 active:cursor-grabbing disabled:invisible"
    disabled={search.active}
    title="Drag to reorder, or use ↑ and ↓"
    aria-label="Move {name}. Up and down arrow keys"
    onpointerdown={(e) => startDrag(e, inGroup, id, name)}
    onkeydown={(e) => keyMove(e, inGroup, id, name)}>
    <svg width="8" height="14" viewBox="0 0 8 14" fill="currentColor" aria-hidden="true"><circle cx="1.5" cy="2" r="1.2" /><circle cx="6.5" cy="2" r="1.2" /><circle cx="1.5" cy="7" r="1.2" /><circle cx="6.5" cy="7" r="1.2" /><circle cx="1.5" cy="12" r="1.2" /><circle cx="6.5" cy="12" r="1.2" /></svg>
  </button>
{/snippet}
