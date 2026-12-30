<!-- One line of Export: a file or a setting, a word on it, and what to do with it. -->
<script lang="ts">
  import type { Snippet } from 'svelte';

  type Props = { name: string; detail: string; state?: '' | 'ok' | 'error'; tip?: string; row: string; children?: Snippet };
  let { name, detail, state = '', tip, row, children }: Props = $props();
</script>

<div class="flex min-h-9 items-center gap-3 py-1" title={tip} data-export-row={row}>
  <div class="min-w-0 flex-1 text-xs">
    <span class="mr-1.5 font-medium text-fg">{name}</span>
    <span class={['text-2xs', state === 'error' ? 'text-override' : state === 'ok' ? 'text-primary' : 'text-fg-3']} aria-live="polite" data-detail>{detail}</span>
  </div>
  {#if children}<div class="flex shrink-0 gap-1.5">{@render children()}</div>{/if}
</div>
