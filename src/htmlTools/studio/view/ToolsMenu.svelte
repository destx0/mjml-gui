<!-- What the output's tools do to the email: each on or off, and what it saved. -->
<script lang="ts">
  import { kb } from '../../../core/dom';
  import Icon from '../../../ui/kit/Icon.svelte';
  import { CHAR_GROUPS, TOOLS, charOptionLive } from '../../toolsInfo';
  import type { StudioUi } from '../ui.svelte';
  import BarMenu from './BarMenu.svelte';
  import MiniSwitch from './MiniSwitch.svelte';

  let { ui }: { ui: StudioUi } = $props();
  // svelte-ignore state_referenced_locally (the same while Studio is open)
  const { act, settings } = ui;

  let charsOpen = $state(false);
  const onCount = $derived(TOOLS.filter((t) => settings.tools[t.id]).length);
  const all = $derived(onCount === TOOLS.length ? true : onCount ? 'mixed' : false);
  const saved = $derived.by(() => {
    const { input = 0, output = null } = ui.size ?? {};
    if (!input || output === null) return null;
    const pct = Math.round((output / input - 1) * 100);
    return { text: `${pct < 0 ? '−' : pct ? '+' : ''}${Math.abs(pct)}%`, title: ` · ${kb(input)} → ${kb(output)}` };
  });
</script>

<BarMenu title={`What the output gets${saved?.title ?? ''}`} align="right" width="250px" class="text-xs" data-tools>
  {#snippet label()}Tools{#if saved && !ui.missing.count}<span class="tabular text-2xs font-normal text-fg-3">{saved.text}</span>{/if}{/snippet}
  <div class="mb-1 flex h-7 flex-none items-center border-b border-line px-1.5 pb-1 font-semibold">
    <span class="flex-1">Tools</span>
    <MiniSwitch on={all} label={all === true ? 'Turn every tool off' : 'Turn every tool on'} onclick={act.allTools} />
  </div>
  {#each TOOLS as t (t.id)}
    <div class="flex min-h-7 flex-none items-center gap-1.5 px-1.5" data-tool={t.id}>
      <button type="button" class={['truncate-1 min-w-0', !settings.tools[t.id] && 'text-fg-2']} title={t.title} onclick={() => act.tool(t.id)}>{t.label}</button>
      {#if t.id === 'chars'}
        <button type="button" class="px-1 text-fg-3 hover:text-fg" title="Fix characters settings" aria-label="Fix characters settings" aria-expanded={charsOpen} onclick={() => (charsOpen = !charsOpen)}>
          <Icon name="chevron" size={11} class={charsOpen ? '' : '-rotate-90'} />
        </button>
      {/if}
      <span class="tabular ml-auto whitespace-nowrap text-2xs text-fg-3">{ui.size?.steps[t.id] ?? ''}</span>
      <MiniSwitch on={settings.tools[t.id]} label={t.label} onclick={() => act.tool(t.id)} />
    </div>
    {#if t.id === 'chars' && charsOpen}
      <div class="mb-1.5 flex flex-none flex-col gap-1 px-1.5 pl-4 text-2xs text-fg-2" data-chars>
        {#each CHAR_GROUPS as g (g.label)}
          <div class="pt-1 font-semibold text-fg-3">{g.label}</div>
          {#each g.items as o (o.id)}
            <div class={['flex items-center justify-between', !(settings.tools.chars && charOptionLive(o, settings.chars)) && 'opacity-45']} title={o.title}>
              {o.label}
              <MiniSwitch on={settings.chars[o.id]} label={o.label} onclick={() => act.char(o.id)} />
            </div>
          {/each}
        {/each}
      </div>
    {/if}
  {/each}
</BarMenu>
