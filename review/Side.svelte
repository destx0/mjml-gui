<!-- The sidebar: everything about the email shown that isn't the email. In a narrow window it is below. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  let { children }: { children: Snippet } = $props();
</script>

<aside class="side flex w-72 flex-none flex-col overflow-y-auto border-l border-line bg-chrome text-xs max-[820px]:max-h-1/2 max-[820px]:w-auto max-[820px]:border-t max-[820px]:border-l-0" aria-label="Sidebar">{@render children()}</aside>

<style>
  .side > :global(*) {
    flex: none;
    padding: 12px 14px;
  }
  .side > :global(* + *) {
    border-top: 1px solid var(--mj-line);
  }
</style>
