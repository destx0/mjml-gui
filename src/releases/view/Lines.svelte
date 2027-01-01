<!-- What is new, better and fixed, each kind under its tag. -->
<script lang="ts">
  import { KINDS } from '../search';
  import type { Kind } from '../types';
  import Line from './Line.svelte';

  let { of, query, heading = 'h4' }: { of: Partial<Record<Kind, string[]>>; query: string; heading?: 'h4' | 'h5' } = $props();
</script>

{#each KINDS as kind (kind.id)}
  {#if of[kind.id]?.length}
    <div class="mt-4 grid grid-cols-[104px_minmax(0,1fr)] gap-x-3 max-[560px]:grid-cols-1 max-[560px]:gap-y-1.5" data-kind={kind.id}>
      <svelte:element this={heading} class="flex h-[21px] items-center"><span class="tag" style:--tone="var({kind.tone})">{kind.tag}</span></svelte:element>
      <ul class="grid list-none gap-1.5 text-md text-fg">
        {#each of[kind.id] || [] as line (line)}<li class="text-pretty"><Line text={line} {query} /></li>{/each}
      </ul>
    </div>
  {/if}
{/each}

<style>
  .tag {
    display: inline-flex;
    align-items: center;
    height: 20px;
    padding: 0 8px;
    border-radius: var(--ds-round);
    background: color-mix(in srgb, var(--tone) 10%, transparent);
    color: color-mix(in srgb, var(--tone) 60%, var(--mj-fg));
    font-size: 12px;
    font-weight: 600;
    line-height: 1;
  }
</style>
