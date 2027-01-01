<!-- A line of the sidebar: what it is, and its control. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  let { label, title, children }: { label: string; title?: string; children: Snippet } = $props();
</script>

<div class="flex min-h-8 items-center gap-2" {title}>
  <span class="w-18 flex-none text-fg-3">{label}</span>
  <div class="flex min-w-0 flex-1 items-center justify-end gap-1">{@render children()}</div>
</div>
