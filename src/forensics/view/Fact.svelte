<!-- A name and what it is, on one row. -->
<script lang="ts">
  import type { Snippet } from 'svelte';

  let { name, title, children }: { name: string; title?: string; children: Snippet } = $props();
</script>

<div class="grid grid-cols-[84px_minmax(0,1fr)] gap-3 py-1" {title}>
  <dt class="text-fg-3">{name}</dt>
  <dd class="min-w-0 break-words text-fg">{@render children()}</dd>
</div>
