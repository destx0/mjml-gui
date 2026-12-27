<!-- The inboxes in a pop-up card over the preview. -->
<script lang="ts">
  import { type StudioUi, keepsPlace } from '../ui.svelte';
  import ClientsPanel from './ClientsPanel.svelte';

  let { ui }: { ui: StudioUi } = $props();
</script>

<aside
  aria-label="Inboxes and tools"
  hidden={!ui.prefs.right || ui.empty}
  data-clients-card="float"
  class="ui absolute right-4 top-2.5 z-12 flex max-h-[calc(100%-60px-var(--mhw-insp-h,0px))] w-(--mhw-card-w) origin-top-right flex-col overflow-y-auto rounded-lg border border-line-2 bg-chrome text-xs shadow-pop motion-safe:animate-[mhw-card-in_.14s_ease-out]"
  {@attach keepsPlace(ui)}>
  <ClientsPanel {ui} />
</aside>
