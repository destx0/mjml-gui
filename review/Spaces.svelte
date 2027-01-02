<!--
  The sessions, along the bottom of the list as Zen has its spaces: one click
  from one to another. What is over is a dot, the last one first. On the left
  all of them in one list.
-->
<script lang="ts">
  import { context } from '../src/core/contextMenu';
  import Icon from '../src/ui/kit/Icon.svelte';
  import { ICONS, type Space, spaceOf } from './spaces';
  import { folderOf } from './logic';
  import { home, putBack, saysOf, whoText } from './home.svelte';
  import type { Prefs } from './prefs';
  import { ago } from './words';

  type Props = { id: string; prefs: Prefs; onreview: (id: string) => void; onarchive: (id: string) => void; onall: () => void; onfail: (text: string) => void };
  let { id, prefs, onreview, onarchive, onall, onfail }: Props = $props();

  const DOTS = 14;
  const there = $derived(home.spaces(id));
  const me = $derived(home.of(home.base(id)));
  const isHere = (s: Space) => !home.all && !!me && s.key === spaceOf(me);
  const unread = (s: Space) => s.list.reduce((n, b) => n + b.news + b.problems.filter((p) => p.unread && folderOf(p) === 'you').length, 0);
  const waits = (s: Space) => s.list.some((b) => b.problems.some((p) => folderOf(p) === 'you'));
  const about = (s: Space) => [s.name, ...new Set(s.list.map((b) => saysOf(b, prefs, home.now).text)), unread(s) && `${unread(s)} unread`, whoText(s.list[0]), s.list[0].project].filter(Boolean).join('\n');
  function go(s: Space) {
    home.showAll(false);
    home.walk(id, null);
    if (!s.list.some((b) => b.id === id)) onreview(home.entryOf(s));
  }
  /** The one that is open can be seen. */
  const seen = (on: boolean) => (el: HTMLElement) => void (on && el.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  const SPOT = 'relative grid h-7 flex-none place-items-center rounded-md outline-none transition-[opacity,background-color] duration-150 hover:bg-hover hover:opacity-100! focus-visible:ring-2 focus-visible:ring-primary';
</script>

<nav aria-label="Sessions" class="flex h-9 flex-none items-center border-t border-line px-1.5">
  <button type="button" class={[SPOT, 'w-7', home.all ? 'bg-active' : 'opacity-60']} aria-pressed={home.all} title="Every session in one list" aria-label="Every session" onclick={() => home.showAll(!home.all)}><Icon name="grid" size={15} /></button>
  <div class="strip flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto px-1" onwheel={(e) => e.deltaY && !e.shiftKey && (e.currentTarget.scrollLeft += e.deltaY)}>
    {#each there.open as s (s.key)}
      {const n = $derived(unread(s))}
      <button
        type="button"
        class={[SPOT, 'w-7', isHere(s) ? 'bg-active' : waits(s) ? 'opacity-85' : 'opacity-45']}
        aria-current={isHere(s) ? 'true' : undefined}
        aria-label={s.name}
        title={about(s)}
        {@attach seen(isHere(s))}
        {@attach context(() => [
          { label: s.name, title: true },
          { label: 'Icon', icon: s.icon, items: () => ICONS.map((icon, i) => ({ label: `Icon ${i + 1}`, icon, checked: icon === s.icon, run: () => home.setIcon(s.key, icon) })) },
          { label: 'Archive', icon: 'folder', run: () => s.list.forEach((b) => onarchive(b.id)) },
        ])}
        onclick={() => go(s)}><Icon name={s.icon} size={16} />{#if n && !isHere(s)}<span class="absolute -top-px -right-px min-w-3.5 rounded-full bg-primary px-0.5 text-center font-semibold text-primary-foreground tabular-nums" style="font-size:9px;line-height:14px">{n > 9 ? '9+' : n}</span>{/if}</button>
    {/each}
    {#if there.over.length}
      <span class="w-1.5 flex-none"></span>
      {#each there.over.slice(0, DOTS) as b (b.id)}
        <button
          type="button"
          class={[SPOT, 'w-4', b.id === id && !home.all ? 'text-primary' : 'text-fg-3 opacity-70']}
          aria-current={b.id === id ? 'true' : undefined}
          aria-label={b.title}
          title={[b.title, saysOf(b, prefs, home.now).text, ago(b.closed?.at ?? b.updated, home.now), whoText(b)].filter(Boolean).join('\n')}
          {@attach seen(b.id === id)}
          {@attach context(() => [{ label: b.title, title: true }, { label: 'Put back', icon: 'undo', run: () => putBack(b).catch((err: Error) => onfail(err.message)) }])}
          onclick={() => (home.showAll(false), b.id !== id && onreview(b.id))}><span class={['block rounded-full bg-current', b.id === id ? 'size-2' : 'size-1.5']}></span></button>
      {/each}
    {/if}
  </div>
  {#if there.over.length > DOTS}<button type="button" class={[SPOT, 'w-7 opacity-60']} title="All reviews" aria-label="All reviews" onclick={onall}><Icon name="more" size={15} /></button>{/if}
</nav>

<style>
  .strip {
    scrollbar-width: none;
  }
</style>
