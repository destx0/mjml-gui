<!-- A key, as in "/" or "⌘K" (shadcn-svelte's kbd). -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { Kbd } from '$lib/components/ui/kbd';
  let { children }: { children: Snippet } = $props();
</script>

<Kbd>{@render children()}</Kbd>
