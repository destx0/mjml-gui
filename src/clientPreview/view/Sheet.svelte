<!-- The paper an inbox is drawn on, as wide as there is room for. -->
<script lang="ts">
  import type { Drawing } from '../drawing.svelte';
  import { offlineNotice } from '../realOutlook';

  let { drawing, onmodel, onsetup }: { drawing: Drawing; /** Back to the model: the worker isn't there. */ onmodel: () => void; onsetup: () => void } = $props();
  const notice = (host: HTMLElement) => void host.append(offlineNotice('The Outlook worker isn’t running on this PC.', () => onmodel(), undefined, undefined, () => onsetup()));
</script>

<div class="relative min-h-0 min-w-0 flex-1 overflow-auto px-4 pt-6 pb-18" {@attach drawing.room}>
  {#if drawing.offline}<div {@attach notice}></div>{/if}
  <div class="mjcp-sheet" {@attach drawing.sheet}></div>
</div>
