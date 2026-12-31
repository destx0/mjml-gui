<!-- The X-ray on the preview: on or off, and what it shows: all at once, the distances, the properties, or any of them. -->
<script lang="ts">
  import { commandInfo } from '../../../palette/catalog';
  import { chordText, keysFor } from '../../../palette/keys';
  import Segmented from '../../../ui/kit/Segmented.svelte';
  import { XRAY_LAYERS, xraySetOf } from '../types';
  import type { StudioUi } from '../ui.svelte';
  import MiniSwitch from './MiniSwitch.svelte';

  let { ui }: { ui: StudioUi } = $props();
  // svelte-ignore state_referenced_locally (the same while Studio is open)
  const { act, prefs } = ui;
  const keys = chordText(keysFor('studio.xray', commandInfo('studio.xray')?.keys)[0] || '');
  const title = `Measures the email on the preview. Point at something to see only what is around it; Alt measures between any two things${keys ? ` (${keys})` : ''}`;
</script>

<div class="flex flex-none flex-col border-t border-line-2 text-xs" data-xray>
  <div class="flex h-8 flex-none items-center gap-2 px-3 text-fg-2">
    <button type="button" class="h-full min-w-0 flex-1 text-left font-medium hover:text-fg" {title} onclick={act.xray}>X-ray</button>
    <MiniSwitch on={prefs.xray} label="X-ray" {title} onclick={act.xray} />
  </div>
  {#if prefs.xray}
    <div class="flex flex-col gap-0.5 px-3 pb-2">
      <div class="pb-1">
        <Segmented
          label="X-ray shows"
          size="sm"
          stretch
          options={[
            { value: 'all', label: 'All', title: 'Everything at once' },
            { value: 'distances', label: 'Distances', title: 'Only the distances' },
            { value: 'properties', label: 'Properties', title: 'Only sizes, fonts, colours and corners' },
          ]}
          value={xraySetOf(prefs.xrayLayers)}
          onchange={act.xraySet} />
      </div>
      {#each XRAY_LAYERS as l (l.id)}
        <div class="flex min-h-6.5 flex-none items-center justify-between" data-xray-layer={l.id}>
          <button type="button" class={['truncate-1 min-w-0', !prefs.xrayLayers.includes(l.id) && 'text-fg-2']} title={l.title} onclick={() => act.xrayLayer(l.id)}>{l.label}</button>
          <MiniSwitch on={prefs.xrayLayers.includes(l.id)} label={l.label} title={l.title} onclick={() => act.xrayLayer(l.id)} />
        </div>
      {/each}
    </div>
  {/if}
</div>
