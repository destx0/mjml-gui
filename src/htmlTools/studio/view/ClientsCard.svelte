<!-- The inboxes in a pop-up card over the preview. -->
<script lang="ts">
  import { type StudioUi, keepsPlace } from '../ui.svelte';
  import ClientsPanel from './ClientsPanel.svelte';

  let { ui }: { ui: StudioUi } = $props();
</script>

<aside
  aria-label="Inboxes and tools"
  hidden={!ui.rightOn || ui.empty}
  data-clients-card="float"
  class="ui absolute right-4 top-2.5 max-[599px]:right-2.5 z-12 flex max-h-[calc(100%-60px-var(--mhw-insp-h,0px))] w-(--mhw-card-w) origin-top-right flex-col overflow-y-auto text-xs motion-safe:animate-[mhw-card-in_.14s_ease-out]"
  {@attach keepsPlace(ui)}>
  <ClientsPanel {ui} />
</aside>
