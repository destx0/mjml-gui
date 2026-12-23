<!-- In place of the versions while there are none to show: why, and the way on. -->
<script lang="ts">
  import Button from '../ui/kit/Button.svelte';
  import type { VersionsMissing } from './types';

  let { missing }: { missing: VersionsMissing | null } = $props();
  let busy = $state(false);
  async function run() {
    if (busy) return;
    busy = true;
    try {
      await missing?.run?.();
    } finally {
      busy = false;
    }
  }
</script>

{#if missing}
  <div class="flex flex-1 flex-col items-center justify-center gap-3 p-4 text-center" data-no-versions>
    <p class="text-fg-2">{missing.text}</p>
    {#if missing.button}<Button size="sm" icon={missing.icon} title={missing.title} disabled={busy} onclick={run}>{missing.button}</Button>{/if}
  </div>
{/if}
