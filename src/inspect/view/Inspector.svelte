<!--
  The Inspector: the email's elements beside what makes the picked one look as
  it does. Under each other where it is narrow.
-->
<script lang="ts">
  import './inspector.css';
  import { onMount } from 'svelte';
  import { loadCompat } from '../../compat/data';
  import { onCompatSettings } from '../../compat/settings';
  import EmptyState from '../../ui/kit/EmptyState.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import PaneSplitter from '../../ui/kit/PaneSplitter.svelte';
  import SearchField from '../../ui/kit/SearchField.svelte';
  import Segmented from '../../ui/kit/Segmented.svelte';
  import { inspectPrefs } from '../prefs';
  import type { InspectSession } from '../session.svelte';
  import { labelOf } from '../tree';
  import Attributes from './Attributes.svelte';
  import BoxModel from './BoxModel.svelte';
  import RuleBlock from './RuleBlock.svelte';
  import Tree from './Tree.svelte';
  import Why from './Why.svelte';

  type Props = {
    s: InspectSession;
    /** Has a pick button of its own elsewhere. */
    bare?: boolean;
    close?: () => void;
  };
  let { s, bare = false, close }: Props = $props();

  let width = $state(0);
  let details = $state<HTMLElement>();
  let round = $state(0);
  const wide = $derived(width >= 560);
  const roomy = $derived(width * (1 - s.prefs.split / 100) >= 520);
  const own = $derived(s.look?.applied.filter((a) => !a.inherited && !(a.node.bare && !a.rule.selector)) ?? []);
  const around = $derived(s.look?.applied.filter((a) => a.inherited) ?? []);
  const shared = $derived(own.some((a) => a.rule.selector && a.uses > 1));
  const guide = $derived(s.host.guide && ((slug: string) => s.host.guide!(slug)));

  onMount(() => {
    // Known in a moment: the rows look again.
    void loadCompat().then(() => round++, () => undefined);
    return onCompatSettings(() => round++);
  });
  const isField = (e: Event) => (e.target as HTMLElement).matches('input, textarea');
  function onkeydown(e: KeyboardEvent) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || isField(e)) return;
    const k = e.key.toLowerCase();
    if (k !== 'z' && k !== 'y') return;
    e.preventDefault();
    e.stopPropagation();
    k === 'y' || e.shiftKey ? s.host.redo() : s.host.undo();
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (undo, wherever the focus is in here) -->
<div class={['ui insp', wide && 'is-wide']} bind:clientWidth={width} data-inspect {onkeydown}>
  <div class="insp-side-tree" style:flex-basis="{s.prefs.split}%">
    <div class="insp-bar">
      {#if !bare}<IconButton size="sm" icon="inspect" label="Pick an element in the preview" aria-pressed={s.picking} class={s.picking ? 'text-primary' : ''} onclick={() => s.setPicking(!s.picking)} />{/if}
      <SearchField bind:value={s.query} placeholder="Tag, class or text" aria-label="Search elements" class="min-w-0 flex-1" onkeydown={(e: KeyboardEvent) => {
        if (e.key === 'Enter' && s.rows[0]) s.pick(s.rows[0].node);
        if (e.key === 'Escape' && s.query) (e.stopPropagation(), (s.query = ''));
      }} />
      {#if !wide && !s.host.apart}<IconButton size="sm" icon="devtools" label="Chrome’s DevTools instead" onclick={() => inspectPrefs.set({ devtools: true })} />{/if}
    </div>
    <Tree {s} onenter={() => details?.querySelector<HTMLInputElement>('input[data-field]:not([readonly])')?.focus()} />
  </div>
  {#if wide}
    <PaneSplitter value={(width * s.prefs.split) / 100} range={[width * 0.2, width * 0.75]} label="Tree width" onmove={(from, by) => inspectPrefs.set({ split: ((from + by) / width) * 100 })} ondone={(reset) => reset && inspectPrefs.set({ split: 42 })} />
  {/if}
  <div class="insp-side-details" bind:this={details}>
    <div class="insp-bar">
      <Segmented
        size="sm"
        label="Shown"
        value={s.prefs.tab}
        onchange={(v) => s.setTab(v)}
        options={[
          { value: 'styles', label: 'Styles', title: 'As they are written' },
          { value: 'why', label: 'Why', title: 'What each property comes to, and what decided it' },
        ]} />
      {#if s.node && s.host.apart}<span class="insp-place min-w-0 truncate-1 font-mono">{labelOf(s.node)}</span>
      {:else if s.node}<button type="button" class="insp-place min-w-0 truncate-1 font-mono" title="Show in the code" onclick={() => s.node && s.host.openNode(s.node)}>{labelOf(s.node)}{s.node.line ? ` ${s.node.line}` : ''}</button>{/if}
      <span class="flex-1"></span>
      {#if shared && s.prefs.tab === 'styles'}
        <Segmented
          size="sm"
          label="A change to a class is for"
          value={s.prefs.only ? 'one' : 'all'}
          onchange={(v) => s.setOnly(v === 'one')}
          options={[
            { value: 'all', label: 'All', title: 'A change to a class is for every element that has it' },
            { value: 'one', label: 'Only this', title: 'A change to a class goes into this element’s own style' },
          ]} />
      {/if}
      {#if wide && !s.host.apart}<IconButton size="sm" icon="devtools" label="Chrome’s DevTools instead" onclick={() => inspectPrefs.set({ devtools: true })} />{/if}
      {#if close}<IconButton size="sm" icon="close" label="Close the Inspector (Alt+I)" onclick={close} />{/if}
    </div>
    {#if !s.node}
      <EmptyState icon="inspect" title="Nothing picked" class="py-6" />
    {:else if s.node.kind === 'code'}
      <div class="p-3 font-mono text-fg-2 break-words">{s.node.tag}</div>
    {:else if s.prefs.tab === 'why'}
      <Why {s} />
    {:else}
      {#key s.node.key}
        <div class="insp-styles">
          <div class="insp-rules" data-ds="clip">
            {#key round}
              {#each own as a (a.rule.key)}<RuleBlock {s} {a} openGuide={guide} />{/each}
              <Attributes {s} n={s.node} />
              {#if !(wide && roomy)}<BoxModel {s} />{/if}
              {#each around as a, i (`${a.node.key}|${a.rule.key}`)}
                {#if i === 0 || around[i - 1].node !== a.node}
                  <button type="button" class="insp-from" title="Pick it" onclick={() => s.pick(a.node)}>From <span class="font-mono">{labelOf(a.node)}</span></button>
                {/if}
                <RuleBlock {s} {a} openGuide={guide} />
              {/each}
            {/key}
          </div>
          {#if wide && roomy}<div class="insp-aside"><BoxModel {s} /></div>{/if}
        </div>
      {/key}
    {/if}
  </div>
</div>
