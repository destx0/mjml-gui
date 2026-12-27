<!-- A line of a release: `code` as code, and the words searched for marked. -->
<script lang="ts">
  import { piecesOf } from '../search';

  let { text, query = '' }: { text: string; query?: string } = $props();
  const pieces = $derived(piecesOf(text, query));
</script>

{#snippet words(t: string, hit: boolean)}{#if hit}<mark class="rounded-sm bg-primary-soft-2 text-inherit">{t}</mark>{:else}{t}{/if}{/snippet}

{#each pieces as p, i (i)}{#if p.code}<code class="rounded-sm bg-[color-mix(in_srgb,var(--mj-fg)_10%,transparent)] px-1 py-px text-[0.92em] text-fg">{@render words(p.text, p.hit)}</code>{:else}{@render words(p.text, p.hit)}{/if}{/each}
