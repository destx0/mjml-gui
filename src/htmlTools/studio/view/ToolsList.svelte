<!-- What the output's tools do to the email: each on or off, and what it saved. -->
<script lang="ts">
  import { kb } from '../../../core/dom';
  import { TOOLS } from '../../toolsInfo';
  import type { StudioUi } from '../ui.svelte';
  import FoldSection from './FoldSection.svelte';
  import ToolRows from './ToolRows.svelte';

  let { ui }: { ui: StudioUi } = $props();
  // svelte-ignore state_referenced_locally (the same while Studio is open)
  const { act, prefs, settings, clientsAt: at } = ui;

  const onCount = $derived(TOOLS.filter((t) => settings.tools[t.id]).length);
  const all = $derived(onCount === TOOLS.length ? true : onCount ? 'mixed' : false);
  const saved = $derived.by(() => {
    const { input = 0, output = null } = ui.size ?? {};
    if (!input || output === null) return null;
    const pct = Math.round((output / input - 1) * 100);
    return { text: `${pct < 0 ? '−' : pct ? '+' : ''}${Math.abs(pct)}%`, title: `${kb(input)} → ${kb(output)}` };
  });
</script>

<div class="flex flex-none flex-col border-t border-line-2 text-xs" data-tools>
  <FoldSection name="Tools" open={prefs.toolsOpen} onfold={act.toolsFold} on={all} label={all === true ? 'Turn every tool off' : 'Turn every tool on'} onswitch={act.allTools}>
    {#snippet aside()}
      {#if saved}<span class="tabular ml-auto text-2xs font-normal text-fg-3" title={saved.title}>{saved.text}</span>{/if}
    {/snippet}
    <ToolRows {settings} steps={ui.size?.steps ?? {}} bind:chars={at.chars} onTool={act.tool} onChar={act.char} />
  </FoldSection>
</div>
