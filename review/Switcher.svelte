<!-- The title in the header, and under it every open review, by project: from one to another in two clicks (R). -->
<script lang="ts">
  import Icon from '../src/ui/kit/Icon.svelte';
  import Menu from '../src/ui/kit/Menu.svelte';
  import { home, isOver, saysOf, whoText } from './home.svelte';
  import type { Prefs } from './prefs';
  import type { Brief } from './types';

  type Props = { id: string; title: string; about: string; prefs: Prefs; open: boolean; /** How many others wait for the person. */ elsewhere: number; onreview: (id: string) => void; onleave: () => void };
  let { id, title, about, prefs, open = $bindable(), elsewhere, onreview, onleave }: Props = $props();

  let button = $state<HTMLButtonElement>();
  const groups = $derived.by(() => {
    const out = new Map<string, Brief[]>();
    const all = (home.list ?? []).filter((b) => b.id === id || !isOver(b));
    const mine = home.of(id)?.project;
    for (const b of [...all.filter((x) => x.project === mine), ...all.filter((x) => x.project !== mine)]) out.set(b.project, [...(out.get(b.project) ?? []), b]);
    return [...out].map(([name, list]) => ({ name, list: list.sort((a, b) => a.created - b.created) }));
  });
</script>

<button bind:this={button} type="button" aria-haspopup="menu" aria-expanded={open} title="{title}&#10;{about}&#10;Other reviews (R)" class="flex h-7 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-xs text-fg-2 hover:bg-hover hover:text-fg aria-expanded:bg-hover" onclick={() => (open = !open)}>
  <span class="truncate-1 max-w-60">{title}</span>{#if elsewhere}<span class="flex-none text-2xs text-fg-3 tabular-nums max-[1100px]:hidden">{elsewhere} more to do</span>{/if}<Icon name="chevron" size={13} />
</button>
<Menu bind:open anchor={button} label="Reviews" class="w-92 max-w-[94vw]">
  {#each groups as g, i (g.name)}
    <div role="group" aria-label={g.name}>
      <p class={['truncate-1 px-2 pb-0.5 text-fg-3', i ? 'pt-2.5' : 'pt-1']}>{g.name}</p>
      {#each g.list as b (b.id)}
        {const st = $derived(saysOf(b, prefs, home.now))}
        {const who = $derived(whoText(b))}
        <button type="button" role="menuitemradio" aria-checked={b.id === id} data-ds="row" class="flex h-auto min-h-7 w-full items-baseline gap-3 px-2 py-1 text-left outline-none focus-visible:bg-(--ds-row-on)" onclick={() => ((open = false), b.id !== id && onreview(b.id))}>
          <span class="min-w-0 flex-1"><span class={['block truncate-1 text-xs', b.id === id ? 'font-semibold text-fg' : 'text-fg']}>{b.title}</span>{#if who}<span class="block truncate-1 text-fg-3">{who}</span>{/if}</span>
          <span class={['flex-none tabular-nums', st.tone]}>{st.text}</span>
        </button>
      {/each}
    </div>
  {/each}
  <button type="button" role="menuitem" data-ds="row" class="mt-1.5 flex h-7 w-full items-center px-2 text-left text-fg-2 outline-none focus-visible:bg-(--ds-row-on)" onclick={() => ((open = false), onleave())}>All reviews</button>
</Menu>
