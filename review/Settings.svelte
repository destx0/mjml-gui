<!-- How the review looks and works: six layouts, and every choice by itself. Beside the page, so that it shows at once. -->
<script lang="ts">
  import Button from '../src/ui/kit/Button.svelte';
  import IconButton from '../src/ui/kit/IconButton.svelte';
  import Segmented from '../src/ui/kit/Segmented.svelte';
  import Select from '../src/ui/kit/Select.svelte';
  import Switch from '../src/ui/kit/Switch.svelte';
  import { DEFAULTS, GROUPS, PRESETS, type Prefs, isPreset } from './prefs';

  type Props = { prefs: Prefs; set: (patch: Partial<Prefs>) => void; autoSettle: boolean; onauto: (on: boolean) => void; onclose: () => void };
  let { prefs, set, autoSettle, onauto, onclose }: Props = $props();
  const changed = $derived((Object.keys(DEFAULTS) as (keyof Prefs)[]).some((k) => prefs[k] !== DEFAULTS[k]));
  /** So few and so short that all of them fit beside the name. */
  const fits = (choices: readonly (readonly [string, string])[]) => choices.length < 4 && choices.reduce((n, [, l]) => n + l.length, 0) < 20;
</script>

<aside class="absolute inset-y-0 right-0 z-10 flex w-84 max-w-full flex-col border-l border-line bg-chrome text-xs shadow-pop" aria-label="Settings of this page">
  <header class="flex h-10 flex-none items-center gap-2 border-b border-line pr-1.5 pl-4">
    <h2 class="flex-1 text-xs font-semibold text-fg">Layout and settings</h2>
    {#if changed}<Button size="sm" variant="ghost" icon="reset" onclick={() => set({ ...DEFAULTS })}>Reset</Button>{/if}
    <IconButton icon="close" label="Close (Esc)" onclick={onclose} />
  </header>
  <div class="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
    <h3 class="mt-3 mb-1.5 text-2xs text-fg-3">Layouts</h3>
    <div class="grid grid-cols-2 gap-1.5">
      {#each PRESETS as p (p.name)}
        <button type="button" data-ds="row" aria-pressed={isPreset(prefs, p.set)} aria-current={isPreset(prefs, p.set) ? 'true' : undefined} title={p.about} class="flex h-auto flex-col items-start gap-1.5 p-2 text-left" onclick={() => set(p.set)}>
          <span class="pic" aria-hidden="true" data-pic={p.name}><i></i><i></i><i></i></span>
          {p.name}
        </button>
      {/each}
    </div>
    {#each GROUPS as g (g.title)}
      <h3 class="mt-5 mb-1 text-2xs text-fg-3">{g.title}</h3>
      {#each g.options as o (o.key)}
        {const value = $derived(prefs[o.key])}
        <div class="flex min-h-9 items-center gap-3" title={o.help}>
          <span class="min-w-0 flex-1 text-fg-2">{o.label}</span>
          {#if !o.choices}<Switch label={o.label} checked={value as boolean} onchange={(on) => set({ [o.key]: on })} />
          {:else if fits(o.choices)}<Segmented size="sm" label={o.label} value={value as string} options={o.choices.map(([v, label]) => ({ value: v as string, label }))} onchange={(v) => set({ [o.key]: v })} />
          {:else}<Select label={o.label} class="w-42" value={value as string} options={o.choices.map(([v, label]) => ({ value: v as string, label }))} onchange={(v) => set({ [o.key]: v })} />{/if}
        </div>
      {/each}
      {#if g.title === 'Deciding'}
        <div class="flex min-h-9 items-center gap-3" title="A fix that works on every screen needs no look from you. For every review on this computer."><span class="flex-1 text-fg-2">Settle by itself what is fixed everywhere</span><Switch label="Settle by itself what is fixed everywhere" checked={autoSettle} onchange={onauto} /></div>
      {/if}
    {/each}
  </div>
</aside>

<style>
  /* The list, the email and the sidebar, as each layout has them. */
  .pic {
    display: flex;
    gap: 2px;
    width: 100%;
    height: 32px;
  }
  .pic i {
    flex: 0 0 24%;
    border-radius: 2px;
    background: color-mix(in srgb, var(--mj-fg) 18%, transparent);
  }
  .pic i:nth-child(2) {
    flex: 1;
    background: color-mix(in srgb, var(--mj-accent) 50%, transparent);
  }
  .pic[data-pic='One at a time'] i:nth-child(odd),
  .pic[data-pic='Mail'] i:last-child,
  .pic[data-pic='Comments'] i:first-child,
  .pic[data-pic='Board'] i:first-child {
    display: none;
  }
  .pic[data-pic='One at a time'] i:nth-child(2),
  .pic[data-pic='Mail'] i:nth-child(2) {
    border-bottom: 7px solid color-mix(in srgb, var(--mj-fg) 32%, var(--mj-bg));
  }
</style>
