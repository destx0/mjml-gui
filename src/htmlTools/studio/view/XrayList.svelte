<!-- The X-ray on the preview: on or off, and each thing it shows. -->
<script lang="ts">
  import { commandInfo } from '../../../palette/catalog';
  import { chordText, keysFor } from '../../../palette/keys';
  import { XRAY_LAYERS, type XrayLayer } from '../types';
  import type { StudioUi } from '../ui.svelte';
  import FoldSection from './FoldSection.svelte';
  import MiniSwitch from './MiniSwitch.svelte';

  let { ui }: { ui: StudioUi } = $props();
  // svelte-ignore state_referenced_locally (the same while Studio is open)
  const { act, prefs } = ui;
  /** Off as a whole, none of them shows. */
  const shows = (id: XrayLayer) => prefs.xray && prefs.xrayLayers.includes(id);
  const keys = chordText(keysFor('studio.xray', commandInfo('studio.xray')?.keys)[0] || '');
  const title = `Measures the email on the preview. Point at something to see only what is around it; Alt measures between any two things${keys ? ` (${keys})` : ''}`;
</script>

<div class="flex flex-none flex-col border-t border-line-2 text-xs" data-xray>
  <FoldSection name="X-ray" open={prefs.xrayOpen} onfold={act.xrayFold} on={prefs.xray} label="X-ray" {title} onswitch={act.xray}>
    {#each XRAY_LAYERS as l (l.id)}
      <div class="flex min-h-6.5 flex-none items-center gap-1.5" data-xray-layer={l.id}>
        <button type="button" class={['truncate-1 mr-auto min-w-0', !shows(l.id) && 'text-fg-2']} title={l.title} onclick={() => act.xrayLayer(l.id)}>{l.label}</button>
        <MiniSwitch on={shows(l.id)} label={l.label} title={l.title} onclick={() => act.xrayLayer(l.id)} />
      </div>
    {/each}
  </FoldSection>
</div>
