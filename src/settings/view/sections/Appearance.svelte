<script lang="ts">
  import Button from '../../../ui/kit/Button.svelte';
  import Segmented from '../../../ui/kit/Segmented.svelte';
  import Icon from '../../../ui/kit/Icon.svelte';
  import { ICON_PACKS, type IconPackId, applyIconPack, currentIconPack, onIconPackChange } from '../../../icons';
  import { getActiveDockHost, getDockHost } from '../../../ui/dock/host';
  import { DOCK_PRESETS, type DockPresetId } from '../../../ui/dock/presets';
  import { clearLayout } from '../../../ui/dock/store';
  import { LOOKS, type LookId, applyLook, currentLook, onLookChange } from '../../../ui/looks';
  import { applyTheme, currentThemeId, listThemes, onThemeChange } from '../../../ui/theme';
  import type { SectionContext } from '../../ui';
  import Group from '../Group.svelte';
  import Row from '../Row.svelte';
  import Settings from '../Settings.svelte';

  let { ctx }: { ctx: SectionContext } = $props();

  const themes = listThemes();
  let polarity = $state<'all' | 'dark' | 'light'>('all');
  let themeId = $state(currentThemeId());
  let lookId = $state<LookId>(currentLook());
  let packId = $state<IconPackId>(currentIconPack());

  /** Pointing at a card previews it; leaving goes back to the chosen one. */
  let tryingTheme = false;
  let themeTimer = 0;
  let tryingLook = false;
  let tryingPack = false;

  $effect(() => onThemeChange((t) => tryingTheme || (themeId = t.id)));
  $effect(() => onLookChange((l) => tryingLook || (lookId = l)));
  $effect(() => onIconPackChange((p) => tryingPack || (packId = p)));

  function previewTheme(id: string) {
    clearTimeout(themeTimer);
    themeTimer = window.setTimeout(() => {
      tryingTheme = id !== themeId;
      applyTheme(id, false);
    }, 140);
  }
  function revertTheme() {
    clearTimeout(themeTimer);
    if (tryingTheme) applyTheme(themeId, false);
    tryingTheme = false;
  }
  function chooseTheme(id: string) {
    clearTimeout(themeTimer);
    tryingTheme = false;
    themeId = id;
    applyTheme(id, true);
  }

  function previewLook(id: LookId) {
    tryingLook = id !== lookId;
    applyLook(id, false);
  }
  function revertLook() {
    if (tryingLook) applyLook(lookId, false);
    tryingLook = false;
  }
  function chooseLook(id: LookId) {
    tryingLook = false;
    lookId = applyLook(id, true);
  }

  function previewPack(id: IconPackId) {
    tryingPack = id !== packId;
    applyIconPack(id, false);
  }
  function revertPack() {
    if (tryingPack) applyIconPack(packId, false);
    tryingPack = false;
  }
  function choosePack(id: IconPackId) {
    tryingPack = false;
    packId = applyIconPack(id, true);
  }

  $effect(() => () => {
    revertTheme();
    revertLook();
    revertPack();
  });

  const activeLookInfo = $derived(LOOKS.find((l) => l.id === lookId) ?? LOOKS[0]);
  const shown = $derived(polarity === 'all' ? themes : themes.filter((t) => t.mode === polarity));

  function applyDockPreset(id: DockPresetId) {
    const host = getDockHost(ctx.editor) ?? getActiveDockHost();
    host?.applyPreset(id);
  }
  function resetDockLayout() {
    const host = getDockHost(ctx.editor) ?? getActiveDockHost();
    if (host) host.resetLayout();
    else clearLayout('editor', null);
  }
</script>

<Group title="Look">
  {#snippet aside()}
    {#if activeLookInfo.suggestedPalette !== themeId}
      <button
        type="button"
        class="inline-flex h-6 items-center gap-1.5 rounded-md border border-line-2 bg-raised px-2 text-2xs font-medium text-fg-2 hover:border-primary hover:text-fg"
        onclick={() => chooseTheme(activeLookInfo.suggestedPalette)}>
        Try {activeLookInfo.suggestedPaletteName}
      </button>
    {/if}
  {/snippet}
  <Row id="look" label="Structural look" keywords="look theme style appearance classic glass tactile swiss editorial brutalist terminal mono" stack bare>
    <!-- svelte-ignore a11y_interactive_supports_focus (its radios take the focus) -->
    <div class="grid w-full grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-3 pt-1" role="radiogroup" aria-label="Structural look" onpointerleave={revertLook}>
      {#each LOOKS as l (l.id)}
        <button
          type="button"
          role="radio"
          aria-checked={l.id === lookId}
          class="group flex flex-col gap-1.5 text-left"
          onpointerenter={(e) => e.pointerType === 'mouse' && previewLook(l.id)}
          onclick={() => chooseLook(l.id)}>
          <span
            class="relative flex h-16 w-full flex-col justify-between overflow-hidden p-2 shadow-[0_0_0_1px_var(--mj-line-2)] transition-shadow group-hover:shadow-[0_0_0_1px_var(--mj-fg-3)] group-aria-checked:shadow-[0_0_0_2px_var(--mj-accent)]"
            style:border-radius={l.id === 'swiss' ? '0px' : l.id === 'terminal' ? '2px' : l.id === 'glass' ? '12px' : l.id === 'tactile' ? '9px' : '8px'}
            style:background={l.id === 'glass' ? 'color-mix(in srgb, var(--mj-bg-2) 80%, var(--mj-accent) 12%)' : 'var(--mj-canvas)'}
            style:font-family={l.id === 'terminal' ? 'var(--mj-mono)' : 'var(--mj-font)'}>
            <span class="flex items-center gap-1.5">
              <span
                class="px-1.5 py-0.5 text-[10px] leading-none font-semibold"
                style:border-radius={l.id === 'swiss' ? '0px' : l.id === 'terminal' ? '1px' : l.id === 'glass' ? '6px' : '4px'}
                style:background={l.id === 'swiss' || l.id === 'terminal' ? 'transparent' : 'var(--mj-active)'}
                style:border-bottom={l.id === 'swiss' ? '2px solid var(--mj-accent)' : 'none'}
                style:color={l.id === 'terminal' ? 'var(--mj-accent)' : 'var(--mj-fg)'}>
                {l.id === 'terminal' ? '[Design]' : 'Design'}
              </span>
              <span class="text-[10px] leading-none text-fg-3">Layers</span>
            </span>
            <span class="flex items-center gap-1.5">
              <span
                class="h-4 flex-1 bg-raised"
                style:border-radius={l.id === 'swiss' ? '0px' : l.id === 'terminal' ? '1px' : l.id === 'glass' ? '6px' : '4px'}
                style:border={l.id === 'swiss' ? '1.5px solid var(--mj-line-2)' : '1px solid var(--mj-line-2)'}
                style:box-shadow={l.id === 'tactile' ? 'inset 0 1.5px 3px rgba(0,0,0,.3)' : 'none'}></span>
              <span
                class="h-4 w-8 bg-primary"
                style:border-radius={l.id === 'swiss' ? '0px' : l.id === 'terminal' ? '1px' : l.id === 'glass' ? '6px' : '4px'}
                style:box-shadow={l.id === 'tactile' ? 'inset 0 1px 0 rgba(255,255,255,.35), 0 1px 2px rgba(0,0,0,.3)' : 'none'}></span>
            </span>
            {#if l.id === lookId}
              <span class="absolute right-1.5 top-1.5 grid size-4 place-items-center rounded-full bg-primary text-primary-foreground"><Icon name="check" size={11} /></span>
            {/if}
          </span>
          <span class="flex flex-col px-0.5">
            <span class="truncate-1 text-sm font-medium text-fg">{l.name}</span>
            <span class="truncate-1 text-2xs text-fg-3">{l.tagline}</span>
          </span>
        </button>
      {/each}
    </div>
  </Row>
</Group>

<Group title="Icon pack">
  <Row id="iconPack" label="Icon style" keywords="icons glyphs icon style pack duotone line solid sharp" stack bare>
    <!-- svelte-ignore a11y_interactive_supports_focus (its radios take the focus) -->
    <div class="grid w-full grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3 pt-1" role="radiogroup" aria-label="Icon pack" onpointerleave={revertPack}>
      {#each ICON_PACKS as p (p.id)}
        <button
          type="button"
          role="radio"
          aria-checked={p.id === packId}
          class="group flex flex-col gap-1.5 rounded-lg bg-raised p-2.5 text-left shadow-[0_0_0_1px_var(--mj-line-2)] transition-shadow hover:shadow-[0_0_0_1px_var(--mj-fg-3)] aria-checked:shadow-[0_0_0_2px_var(--mj-accent)]"
          onpointerenter={(e) => e.pointerType === 'mouse' && previewPack(p.id)}
          onclick={() => choosePack(p.id)}>
          <span class="flex items-center justify-between gap-1 text-fg">
            {#each p.sample as sampleName (sampleName)}
              <Icon name={sampleName} size={16} pack={p.id} />
            {/each}
          </span>
          <span class="flex items-center justify-between gap-2 pt-0.5">
            <span class="truncate-1 text-sm font-medium text-fg">{p.name}</span>
            {#if p.id === packId}
              <span class="grid size-4 place-items-center rounded-full bg-primary text-primary-foreground"><Icon name="check" size={11} /></span>
            {/if}
          </span>
          <span class="truncate-1 text-2xs text-fg-3">{p.tagline}</span>
        </button>
      {/each}
    </div>
  </Row>
</Group>

<Group title="Theme">
  {#snippet aside()}
    <Segmented
      size="sm"
      label="Show themes"
      options={[
        { value: 'all', label: `All ${themes.length}` },
        { value: 'dark', label: 'Dark' },
        { value: 'light', label: 'Light' },
      ]}
      value={polarity}
      onchange={(v) => (polarity = v)} />
  {/snippet}
  <Row id="theme" label="Colour theme" keywords="theme dark light palette omarchy color colour" stack bare>
    <!-- svelte-ignore a11y_interactive_supports_focus (its radios take the focus) -->
    <div class="grid w-full grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-x-3 gap-y-4 pt-1" role="radiogroup" aria-label="Colour theme" onpointerleave={revertTheme}>
      {#each shown as t (t.id)}
        <button
          type="button"
          role="radio"
          aria-checked={t.id === themeId}
          class="group flex flex-col gap-1.5 text-left"
          onpointerenter={(e) => e.pointerType === 'mouse' && previewTheme(t.id)}
          onclick={() => chooseTheme(t.id)}>
          <span
            class="relative block h-16 w-full overflow-hidden rounded-lg shadow-[0_0_0_1px_var(--mj-line-2)] transition-shadow group-hover:shadow-[0_0_0_1px_var(--mj-fg-3)] group-aria-checked:shadow-[0_0_0_2px_var(--mj-accent)]"
            style="background:{t.swatches[0]}">
            <span class="absolute inset-y-0 left-0 w-[30%]" style="background:{t.swatches[1]}"></span>
            <span class="absolute left-[38%] right-3 top-3 h-1.5 rounded-full" style="background:{t.swatches[3]};opacity:.85"></span>
            <span class="absolute left-[38%] right-8 top-6 h-1.5 rounded-full" style="background:{t.swatches[3]};opacity:.4"></span>
            <span class="absolute bottom-2.5 left-[38%] flex gap-1">
              <i class="block h-2.5 w-5 rounded-sm" style="background:{t.swatches[4]}"></i>
              <i class="block size-2.5 rounded-sm" style="background:{t.swatches[7]}"></i>
              <i class="block size-2.5 rounded-sm" style="background:{t.swatches[6]}"></i>
              <i class="block size-2.5 rounded-sm" style="background:{t.swatches[5]}"></i>
            </span>
            <span class="absolute left-2 top-3 h-1 w-[16%] rounded-full" style="background:{t.swatches[2]}"></span>
            {#if t.id === themeId}
              <span class="absolute right-1.5 top-1.5 grid size-4 place-items-center rounded-full bg-primary text-primary-foreground"><Icon name="check" size={11} /></span>
            {/if}
          </span>
          <span class="flex items-baseline justify-between gap-2 px-0.5">
            <span class="truncate-1 text-sm font-medium text-fg">{t.name}</span>
            <span class="text-xs text-fg-3">{t.mode === 'dark' ? 'Dark' : 'Light'}</span>
          </span>
        </button>
      {/each}
    </div>
  </Row>
</Group>

<Group title="Panel layout">
  <Row id="dockPresets" label="Dock presets" hint="Rearrange panels across Left, Right and Bottom docks." keywords="dock preset layout panels workspace default code design review focus zen">
    <div class="flex flex-wrap items-center gap-1.5">
      {#each DOCK_PRESETS as preset (preset.id)}
        <Button size="sm" icon={preset.icon} title={preset.title} onclick={() => applyDockPreset(preset.id)}>{preset.label}</Button>
      {/each}
    </div>
  </Row>
  <Row id="dockReset" label="Reset panel layout" hint="Put every panel and rail back in its default dock." keywords="reset layout restore layout panels dock default">
    <Button size="sm" icon="reset" onclick={resetDockLayout}>Reset layout</Button>
  </Row>
</Group>

<Settings section="appearance" {ctx} />
