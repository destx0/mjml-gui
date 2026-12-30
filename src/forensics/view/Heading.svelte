<!-- What a group of the report is, with its count. -->
<script lang="ts">
  let { text, count }: { text: string; count?: number | string } = $props();
</script>

<h2 class="mb-1.5 mt-6 flex items-baseline gap-2 text-xs font-semibold text-fg first:mt-0">{text}{#if count !== undefined}<span class="tabular font-normal text-fg-3">{count}</span>{/if}</h2>
