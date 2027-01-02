<!-- The tools under their headings, each with its switch and what it did: in Studio's side panel and on Final Touch. -->
<script lang="ts">
  import Icon from '../../../ui/kit/Icon.svelte';
  import type { PageSettings } from '../../store';
  import { CHAR_GROUPS, type CharOptionId, TOOL_GROUPS, type ToolId, charOptionLive } from '../../toolsInfo';
  import MiniSwitch from './MiniSwitch.svelte';

  type Props = {
    settings: Pick<PageSettings, 'tools' | 'chars'>;
    /** What each did, in a few characters. */
    steps: Partial<Record<ToolId, string>>;
    /** Whether Fix characters' own settings show. */
    chars: boolean;
    onTool: (id: ToolId) => void;
    onChar: (id: CharOptionId) => void;
    /** The pointer is on a tool (null: off it). */
    onpoint?: (id: ToolId | null) => void;
    /** What it did is a button: to the next place where it did it. */
    onplace?: (id: ToolId) => void;
  };
  let { settings, steps, chars = $bindable(), onTool, onChar, onpoint, onplace }: Props = $props();
</script>

{#each TOOL_GROUPS as group (group.label)}
  <div class="pt-1.5 text-2xs font-semibold text-fg-3 first:pt-0.5" data-tool-group>{group.label}</div>
  {#each group.items as t (t.id)}
    <!-- svelte-ignore a11y_no_static_element_interactions (only shows where it works) -->
    <div class="flex min-h-6.5 flex-none items-center gap-1.5" data-tool={t.id} onpointerenter={() => onpoint?.(t.id)} onpointerleave={() => onpoint?.(null)}>
      <button type="button" class={['truncate-1 min-w-0', !settings.tools[t.id] && 'text-fg-2']} title={t.title} onclick={() => onTool(t.id)}>{t.label}</button>
      {#if t.id === 'chars'}
        <button type="button" class="px-1 text-fg-2 hover:text-fg" title="Fix characters settings" aria-label="Fix characters settings" aria-expanded={chars} onclick={() => (chars = !chars)}>
          <Icon name="chevron" size={11} class={chars ? '' : '-rotate-90'} />
        </button>
      {/if}
      {#if onplace && steps[t.id]}
        <button type="button" class="tabular ml-auto whitespace-nowrap rounded-sm px-1 text-2xs text-fg-3 hover:bg-hover hover:text-fg" title="Go to the next place" aria-label="{t.label}: {steps[t.id]}. Go to the next place" data-place onclick={() => onplace(t.id)}>{steps[t.id]}</button>
      {:else}
        <span class="tabular ml-auto whitespace-nowrap text-2xs text-fg-3">{steps[t.id] ?? ''}</span>
      {/if}
      <MiniSwitch on={settings.tools[t.id]} label={t.label} onclick={() => onTool(t.id)} />
    </div>
    {#if t.id === 'chars' && chars}
      <div class="mb-1.5 flex flex-none flex-col gap-1 pl-3 text-2xs text-fg-2" data-chars>
        {#each CHAR_GROUPS as g (g.label)}
          <div class="pt-1 font-semibold text-fg-3">{g.label}</div>
          {#each g.items as o (o.id)}
            <div class={['flex items-center justify-between', !(settings.tools.chars && charOptionLive(o, settings.chars)) && 'opacity-45']} title={o.title}>
              {o.label}
              <MiniSwitch on={settings.chars[o.id]} label={o.label} onclick={() => onChar(o.id)} />
            </div>
          {/each}
        {/each}
      </div>
    {/if}
  {/each}
{/each}
