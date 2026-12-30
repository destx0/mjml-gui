<!-- What the output's tools do to the email: each on or off, and what it saved. -->
<script lang="ts">
  import { kb } from '../../../core/dom';
  import Icon from '../../../ui/kit/Icon.svelte';
  import { CHAR_GROUPS, TOOLS, TOOL_GROUPS, charOptionLive } from '../../toolsInfo';
  import type { StudioUi } from '../ui.svelte';
  import MiniSwitch from './MiniSwitch.svelte';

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
  <div class="flex h-8 flex-none items-center gap-2 pr-3 text-fg-2">
    <button type="button" class="flex h-full min-w-0 flex-1 items-center gap-1.5 pl-3 pr-1 font-medium hover:text-fg" title="Show or hide the tools" aria-expanded={prefs.toolsOpen} data-fold onclick={act.toolsFold}>
      <Icon name="chevron" size={11} class={['transition-transform', !prefs.toolsOpen && '-rotate-90'].filter(Boolean).join(' ')} />
      Tools
      {#if saved}<span class="tabular ml-auto text-2xs font-normal text-fg-3" title={saved.title}>{saved.text}</span>{/if}
    </button>
    <MiniSwitch on={all} label={all === true ? 'Turn every tool off' : 'Turn every tool on'} onclick={act.allTools} />
  </div>
  {#if prefs.toolsOpen}
    <div class="flex flex-col gap-0.5 border-t border-line px-3 py-1.5">
      {#each TOOL_GROUPS as group (group.label)}
        <div class="pt-1.5 text-2xs font-semibold text-fg-3 first:pt-0.5" data-tool-group>{group.label}</div>
        {#each group.items as t (t.id)}
          <div class="flex min-h-6.5 flex-none items-center gap-1.5" data-tool={t.id}>
            <button type="button" class={['truncate-1 min-w-0', !settings.tools[t.id] && 'text-fg-2']} title={t.title} onclick={() => act.tool(t.id)}>{t.label}</button>
            {#if t.id === 'chars'}
              <button type="button" class="px-1 text-fg-2 hover:text-fg" title="Fix characters settings" aria-label="Fix characters settings" aria-expanded={at.chars} onclick={() => (at.chars = !at.chars)}>
                <Icon name="chevron" size={11} class={at.chars ? '' : '-rotate-90'} />
              </button>
            {/if}
            <span class="tabular ml-auto whitespace-nowrap text-2xs text-fg-3">{ui.size?.steps[t.id] ?? ''}</span>
            <MiniSwitch on={settings.tools[t.id]} label={t.label} onclick={() => act.tool(t.id)} />
          </div>
          {#if t.id === 'chars' && at.chars}
            <div class="mb-1.5 flex flex-none flex-col gap-1 pl-3 text-2xs text-fg-2" data-chars>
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
      {/each}
    </div>
  {/if}
</div>
