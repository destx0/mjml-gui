<!-- In the Design panel, while an inbox is shown over the canvas: what it changed and what its render found. -->
<script lang="ts">
  import type { Drawing } from '../drawing.svelte';
  import Findings from './Findings.svelte';
  import Status from './Status.svelte';

  let { drawing }: { drawing: Drawing } = $props();
  const line = $derived({ ...drawing.line, title: drawing.line.title.replace(/What the inbox.*?\(nothing selected\)\.\s*/, '') });
</script>

<div class="ui flex flex-col gap-1.5">
  <Status {line} />
  {#if drawing.findings && (!drawing.real || drawing.checks.length)}<Findings findings={drawing.findings} checks={drawing.checks} />{/if}
</div>
