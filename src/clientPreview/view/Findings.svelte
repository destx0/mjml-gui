<!-- What an inbox did to the email and what its render found. The why of each is its tooltip. -->
<script lang="ts">
  import type { UiIconName } from '../../icons';
  import Icon from '../../ui/kit/Icon.svelte';
  import { type Findings, missingLabel } from '../draw';
  import type { CapturedCheck } from '../models';

  let { findings, checks = [] }: { findings: Findings | null; checks?: CapturedCheck[] } = $props();

  type Row = { level: 'info' | 'warn' | 'error'; icon: UiIconName; text: string; tip?: string; count?: number };
  const lines = (...parts: (string | number | false | undefined | null)[]) => parts.filter(Boolean).join('\n') || undefined;
  const groups = $derived.by((): { name: string; tip: string; rows: Row[] }[] => {
    if (!findings) return [];
    if (findings.error) return [{ name: 'Preview failed', tip: 'The inbox’s render failed; the email may not compile.', rows: [{ level: 'error', icon: 'alert', text: findings.error }] }];
    const all: { name: string; tip: string; rows: Row[] }[] = [
      {
        name: 'Found in the render',
        tip: 'Problems the model found in what it drew: extra lines in Outlook, dark-mode contrast in Apple Mail, Gmail clipping.',
        rows: findings.diagnostics.map((d) => ({ level: d.severity === 'info' ? 'info' : 'warn', icon: d.severity === 'info' ? 'info' : 'alert', text: d.message, tip: lines(d.fix && `Fix: ${d.fix}`, d.selector && `Element: ${d.selector}`) })),
      },
      {
        name: 'Removed or changed',
        tip: 'What the inbox strips or rewrites in this email, by kind, as the model counts it.',
        rows: findings.removed.map((r) => ({ level: 'info', icon: 'minus', text: r.what.replace(/[-_]/g, ' '), count: r.count })),
      },
      {
        name: 'Checks',
        tip: 'Checks of the whole email, from captures of the real inbox.',
        rows: checks.map((c) => ({ level: c.severity === 'warning' ? 'warn' : 'info', icon: c.severity === 'warning' ? 'alert' : 'info', text: c.message, tip: lines(c.fix && `Fix: ${c.fix}`, c.line && `Line ${c.line} of the compiled HTML`) })),
      },
      {
        name: 'Missing',
        tip: 'What this preview could not load. The render may differ from the inbox there.',
        rows: findings.missing.map((m) => ({ level: 'warn', icon: 'alert', text: missingLabel(m) })),
      },
    ];
    return all.filter((g) => g.rows.length);
  });
  const INK = { info: 'text-fg-3', warn: 'text-warn', error: 'text-danger' };
</script>

{#if findings}
  <div class="flex flex-col gap-2 text-2xs" data-inbox-findings>
    {#each groups as g (g.name)}
      <section>
        <h4 class="flex cursor-default justify-between px-0.5 pb-0.5 font-semibold text-fg-3" title={g.tip}>{g.name}<span class="font-medium tabular-nums">{g.rows.length}</span></h4>
        <ul class="list-none">
          {#each g.rows as r, i (i)}
            <li class={['flex items-start gap-2 rounded-md p-1 text-fg-2 hover:bg-(--ds-row-hover) hover:text-fg', r.tip && 'cursor-help']} title={r.tip} data-level={r.level}>
              <Icon name={r.icon} size={13} class="mt-0.5 {INK[r.level]}" />
              <span class="min-w-0 flex-1 wrap-anywhere">{r.text}</span>
              {#if r.count && r.count > 1}<span class="text-fg-3 tabular-nums">×{r.count}</span>{/if}
            </li>
          {/each}
        </ul>
      </section>
    {:else}
      <p class="flex items-center gap-2 p-1 text-fg-2"><Icon name="check" size={13} class="text-success" />Drawn without changes</p>
    {/each}
  </div>
{/if}
