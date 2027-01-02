<!--
  The bar along the bottom, as Studio has it: on the left which email, in the
  middle the inbox it is shown in, on the right how. Parted where the list is.
-->
<script lang="ts">
  import { clientGroupIcon } from '../src/clientPreview/clientIcons';
  import { keepBarLabelsFit } from '../src/ui/barLabels';
  import Icon from '../src/ui/kit/Icon.svelte';
  import MenuRow from '../src/ui/kit/MenuRow.svelte';
  import StatusButton from '../src/ui/kit/StatusButton.svelte';
  import BarMenu from './BarMenu.svelte';
  import { desk } from './desk.svelte';
  import { panes } from './panes.svelte';
  import { B, C, T } from './logic';
  import { groupOf, inboxGroups } from './map';
  import type { Prefs } from './prefs';
  import type { At, Inbox, Place, Review } from './types';

  type Props = {
    rv: Review;
    prefs: Prefs;
    set: (patch: Partial<Prefs>) => void;
    view: 'problem' | 'screens' | 'screen';
    screen: At;
    onscreen: (at: At) => void;
    /** Where the problem is that is looked at; empty: everywhere. */
    places: Place[];
    /** The cases the arrows go through. */
    cases: number[];
    onstep: (by: number) => void;
    every: boolean;
    onevery: (on: boolean) => void;
    old: boolean;
    onold: (on: boolean) => void;
  };
  let { rv, prefs, set, view, screen, onscreen, places, cases, onstep, every, onevery, old, onold }: Props = $props();

  const template = $derived(rv.templates[screen.t]);
  const inbox = $derived(rv.inboxes.find((b) => b.id === screen.client) ?? rv.inboxes[0]);
  const shortOf = (b: Inbox) => (b.id === 'outlook' ? 'Classic' : (b.short ?? b.name)).replace(/ app$/, '');
  const groups = $derived(inboxGroups(rv));
  const inIt = (b: Inbox) => !places.length || places.some((a) => a[T] === screen.t && a[B] === b.id);
  const isHere = (test: (a: Place) => boolean) => (places.length && !places.some(test) ? 'not here' : undefined);
  const go = (b: Inbox) => {
    onscreen({ ...screen, client: b.id });
    onevery(false);
  };
  /** An email, or several, rather than the wall of them. */
  const close = $derived(view !== 'screens' && !!desk.view);
  const again = $derived(rv.round > 1 && close && !desk.view?.inspecting);
  const COMPARE = [{ value: 'side', label: 'Side by side' }, { value: 'slider', label: 'Slider' }, { value: 'flick', label: 'Flick', aside: 'B' }, { value: 'after', label: 'Only after' }] as const;
  const ZOOM = [{ value: 'fit', label: 'Fit' }, { value: '50', label: '50%' }, { value: '75', label: '75%' }, { value: '100', label: '100%' }] as const;
  const listed = $derived(prefs.inbox !== 'hidden');
  const parted = $derived(prefs.inbox === 'left');
  const APP = 'inline-flex h-5 flex-none items-center rounded-sm px-1.5 whitespace-nowrap hover:bg-hover hover:text-fg aria-checked:font-medium aria-checked:text-primary';
</script>

<footer
  class="bar ui tabular flex h-7 flex-none items-stretch border-t border-line bg-chrome text-2xs text-fg-3 max-[820px]:overflow-x-auto max-[820px]:[scrollbar-width:none] max-[820px]:*:flex-none"
  aria-label="Status bar"
  {@attach (el) => keepBarLabelsFit(el, [...el.querySelectorAll<HTMLElement>('[data-zone]')].reverse())}>
  <div class={['flex min-w-0 items-center gap-1.5 overflow-hidden px-2', parted ? 'flex-none border-r border-line max-[820px]:w-auto!' : 'max-w-[30vw]']} style={parted ? `width:${prefs.inboxWidth + (prefs.list === 'column' ? 112 : 0) + 1}px` : undefined} data-zone="list">
    <span class="contents max-[820px]:hidden"><StatusButton icon="panelLeft" word="List" title="Show or hide the list" aria-pressed={listed} onclick={() => set({ inbox: listed ? 'hidden' : 'left' })} /></span>
    {#if rv.templates.length > 1}
      <BarMenu label="Template" title="Template" text={template.name} value={String(screen.t)} options={rv.templates.map((t, i) => ({ value: String(i), label: t.name, aside: isHere((a) => a[T] === i) }))} onchange={(v) => onscreen({ ...screen, t: Number(v), c: Math.min(screen.c, rv.templates[Number(v)].cases.length - 1) })} />
    {/if}
  </div>
  <div class="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto_minmax(max-content,1fr)] gap-3 px-2 max-[820px]:flex">
    <div class="flex min-w-0 items-center gap-1.5 overflow-hidden" data-zone="case">
      {#if view !== 'screens' || every}
        <span class="flex min-w-0 items-center">
          <StatusButton title="Case before (←)" aria-label="Case before" disabled={cases.length < 2} onclick={() => onstep(-1)}><Icon name="chevron" size={12} class="rotate-90" /></StatusButton>
          <BarMenu label="Test case" title="Test case: {template.cases[screen.c]}" class="max-w-44 text-fg-2" text={template.cases[screen.c]} value={String(screen.c)} options={template.cases.map((c, i) => ({ value: String(i), label: c, aside: isHere((a) => a[T] === screen.t && a[C] === i) }))} onchange={(v) => onscreen({ ...screen, c: Number(v) })}>
            {#snippet end()}{#if cases.length > 1 && cases.includes(screen.c)}<span class="text-fg-3">{cases.indexOf(screen.c) + 1}/{cases.length}</span>{/if}{/snippet}
          </BarMenu>
          <StatusButton title="Next case (→)" aria-label="Next case" disabled={cases.length < 2} onclick={() => onstep(1)}><Icon name="chevron" size={12} class="-rotate-90" /></StatusButton>
        </span>
      {/if}
      {#if close && desk.view?.spots}
        {const spots = $derived(desk.view.spots)}
        <span class="flex flex-none items-center" title="Places marked in this email">
          <StatusButton title="Spot before (Shift+N)" aria-label="Spot before" onclick={() => desk.view?.spot(-1)}><Icon name="chevronUp" size={12} /></StatusButton>
          <span>{spots.at === null ? `${spots.of} spots` : `${spots.at + 1} of ${spots.of}`}</span>
          <StatusButton title="Next spot (N)" aria-label="Next spot" onclick={() => desk.view?.spot(1)}><Icon name="chevron" size={12} /></StatusButton>
        </span>
      {/if}
    </div>

    <!-- A brand opens into its apps: any inbox is one or two clicks away. -->
    <div class="flex items-center gap-0.5" role="radiogroup" aria-label="Inbox">
      {#if rv.inboxes.length > 1}
        <button type="button" role="radio" aria-checked={every} title="Every inbox side by side (A)" class={APP} onclick={() => onevery(true)}>All</button>
        {#each groups as g (g.name)}
          {const icon = $derived(clientGroupIcon(g.name, 'block size-3.5 object-contain'))}
          {#if !every && groupOf(inbox) === g.name}
            <span class="flex h-5 items-center rounded-sm bg-hover pl-1.5">
              {@html icon}
              {#each g.list as b (b.id)}<button type="button" role="radio" aria-checked={b.id === inbox.id} title="{b.name}, {b.width} px{inIt(b) ? '' : '\nThe problem isn’t here'}&#10;[ and ] go through the inboxes" class={[APP, !inIt(b) && 'opacity-50']} onclick={() => go(b)}>{shortOf(b)}</button>{/each}
            </span>
          {:else}
            <button type="button" role="radio" aria-checked="false" aria-label={g.name} title="{g.name}: {g.list.map(shortOf).join(', ')}{g.list.some(inIt) ? '' : '\nThe problem isn’t here'}" class={[APP, !g.list.some(inIt) && 'opacity-50']} onclick={() => go(g.list.find(inIt) ?? g.list[0])}>{#if icon}{@html icon}{:else}{g.name}{/if}</button>
          {/if}
        {/each}
      {:else}<span class="px-1 text-fg-2">{inbox.name}</span>{/if}
    </div>

    <div class="flex items-center justify-end gap-1" data-zone="how">
      {#if again && every}
        <StatusButton title="Before the fix (B)" aria-pressed={old} onclick={() => onold(true)}>Before</StatusButton><StatusButton title="After the fix (B)" aria-pressed={!old} onclick={() => onold(false)}>After</StatusButton>
      {:else if again}
        <BarMenu label="Before and after" title="How before and after are shown" text={COMPARE.find((c) => c.value === prefs.compare)!.label} value={prefs.compare} options={[...COMPARE]} onchange={(v) => set({ compare: v })}>
          {#snippet more(shut: () => void)}
            {#if rv.round > 2}<div role="group" aria-label="Before is" class="mt-1 border-t border-line pt-1">{#each rv.rounds.slice(0, -1) as _, i (i)}<MenuRow label={i ? `Against round ${i + 1}` : 'Against the first version'} checked={desk.view?.before === i + 1} onclick={() => (desk.view && (desk.view.before = i + 1), shut())} />{/each}</div>{/if}
          {/snippet}
        </BarMenu>
      {/if}
      {#if close}
        <StatusButton icon="sides" word="X-ray" lit title="X-ray: distances, sizes, fonts, colours and corners (X)" aria-pressed={prefs.xray} onclick={() => set({ xray: !prefs.xray })} />
        <StatusButton icon="compare" word="Compare" lit title="Another test case, inbox or template beside it (C)" aria-pressed={desk.view?.comparing} disabled={desk.view?.inspecting} onclick={() => (desk.view?.comparing ? (panes.list = []) : desk.view?.compare())} />
        <StatusButton icon="inspect" word="Inspector" lit title="Inspector: every element with its styles, to try changes on (Alt+I)" aria-pressed={desk.view?.inspecting} disabled={!desk.view?.canInspect && !desk.view?.inspecting} onclick={() => desk.view?.inspect()} />
      {/if}
      <StatusButton icon="moon" word="Dark" lit title="Dark mode, in the inboxes that have it (D)" aria-pressed={prefs.dark} onclick={() => set({ dark: !prefs.dark })} />
      {#if close}
        <BarMenu label="Size" title="Size of the email" text={ZOOM.find((z) => z.value === prefs.zoom)!.label} value={prefs.zoom} options={[...ZOOM]} onchange={(v) => set({ zoom: v })} />
        <StatusButton icon="panelRight" word="Sidebar" title="Show or hide the sidebar (S)" aria-pressed={prefs.side} onclick={() => set({ side: !prefs.side })} />
      {/if}
    </div>
  </div>
</footer>

<style>
  /* Yahoo's purple, for a dark and a light bar. */
  .bar {
    --mj-brand-yahoo: #a37bff;
  }
  :global(html[data-mjml-theme='light']) .bar {
    --mj-brand-yahoo: #6001d2;
  }
</style>
