<!-- caniemail text with `code` and links. -->
<script lang="ts">
  import { richPieces } from './rich';

  let { text }: { text: string } = $props();
  const pieces = $derived(richPieces(text));
</script>

{#each pieces as p, i (i)}{#if p.kind === 'code'}<code class="rounded-sm bg-raised px-1 py-px font-mono text-[0.92em]">{p.text}</code>{:else if p.kind === 'link'}<a href={p.href} target="_blank" rel="noopener noreferrer">{p.text}</a>{:else}{p.text}{/if}{/each}
