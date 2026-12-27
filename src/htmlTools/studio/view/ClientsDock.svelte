<!-- The inboxes in a panel at the right, from the header to the status bar: the preview and DevTools under it are beside it. -->
<script lang="ts">
  import { type StudioUi, keepsPlace } from '../ui.svelte';
  import ClientsPanel from './ClientsPanel.svelte';

  let { ui }: { ui: StudioUi } = $props();
</script>

<aside
  aria-label="Inboxes and tools"
  data-clients-card="right"
  class="ui flex min-h-0 min-w-0 flex-col overflow-y-auto overflow-x-hidden border-l border-line bg-chrome text-xs"
  {@attach keepsPlace(ui)}>
  <ClientsPanel {ui} />
</aside>
