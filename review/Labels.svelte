<!-- The X-ray's words, at the right of an email, each with a line to what it is about. -->
<script lang="ts">
  import { LABELS, LEAD, labelsOf } from './xray';
  import Words from './Words.svelte';
  import type { Prefs } from './prefs';
  import type { Scene, SceneItem } from './types';

  type Props = { scene: Scene; zoom: number; prefs: Prefs; hover: SceneItem | null; onhover: (it: SceneItem | null) => void };
  let { scene, zoom, prefs, hover, onhover }: Props = $props();

  const labels = $derived(labelsOf(scene, zoom, prefs));
  const w = $derived(scene.width * zoom);
  const end = $derived(Math.max(0, ...labels.map((l) => l.top + l.height)));
  // Only its first one has a line, and the one pointed at: more would be a web.
  const isOn = (items: SceneItem[]) => !!hover && items.some((i) => i.n === hover.n);
</script>

<svg class="pointer-events-none absolute top-0 left-0 overflow-visible" width={w + LEAD} height="1" aria-hidden="true">
  {#each labels as l, i (i)}
    {#each l.items.filter((it, k) => !k || isOn([it])) as it (it.n)}
      {const y = $derived((it.box[1] + Math.min(it.box[3] / 2, 9 / zoom)) * zoom)}
      <path class={isOn([it]) ? "on" : undefined} d="M{(it.box[0] + it.box[2]) * zoom} {y}H{w + 2}L{w + LEAD - 4} {l.top + 10}H{w + LEAD}" />
    {/each}
  {/each}
</svg>
<ul class="relative m-0 flex-none list-none p-0 text-2xs text-fg-2" style="width:{LABELS}px;min-height:{end}px" aria-label="X-ray">
  {#each labels as l, i (i)}
    <li class={['label', isOn(l.items) && 'on']} style="left:{LEAD}px;top:{l.top}px;height:{l.height}px" title={l.items[0].facts} onpointerenter={() => onhover(l.items[0])} onpointerleave={() => onhover(null)}>
      {#each l.lines as line, k (k)}
        <Words {line} more={!k && l.items.length > 1 ? `×${l.items.length}` : undefined} />
      {/each}
    </li>
  {/each}
</ul>

<style>
  path {
    fill: none;
    stroke: #7c3aed;
    stroke-opacity: 0.35;
  }
  path.on {
    stroke: #0b62c4;
    stroke-opacity: 1;
    stroke-width: 1.5;
  }
  .label {
    position: absolute;
    right: 0;
    overflow: hidden;
    padding: 3px 4px;
    border-radius: 4px;
  }
  .label.on {
    background: var(--mj-active, #8883);
    color: var(--mj-fg);
  }
</style>
