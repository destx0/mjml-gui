<!-- The size of the canvas: the device, its width, its zoom. -->
<script lang="ts">
  import type { Editor } from 'grapesjs';
  import { CANVAS_SCALE_PRESETS, type ResizableCanvasOptions, setCanvasScale, setCustomWidth } from '../../canvasResize';
  import { getResponsive } from '../../responsive';
  import { type Tier, TIERS, tierForWidth, tierRange } from '../../responsive/breakpoints';
  import { BAR_LABEL } from '../../ui/barLabels';
  import Icon from '../../ui/kit/Icon.svelte';
  import MenuRow from '../../ui/kit/MenuRow.svelte';
  import { WIDTH_PRESETS } from '../presets';
  import { viewportOf } from '../viewport';
  import Size from './Size.svelte';

  let { editor, resize }: { editor: Editor; resize: ResizableCanvasOptions } = $props();

  const view = $derived(viewportOf(editor));
  const now = $derived(view.current);
  const responsive = $derived(getResponsive(editor));
  const t = (key: string, params?: Record<string, unknown>) => editor.I18n.t(`grapesjs-mjml.deviceBar.${key}`, { params }) as string;
  const nameOf = (tier: Tier) => editor.I18n.t(`grapesjs-mjml.responsive.tiers.${tier}`) as string;
  const tip = (tier: Tier) =>
    responsive.isOverrideTier(tier) ? t('tierOverride', { tier: nameOf(tier), range: tierRange(tier, now.breakpoints, now.mode) }) : t('tierBase', { tier: nameOf(tier) });
  const pct = (scale: number) => `${Math.round(scale * 100)}%`;

  let seg: HTMLElement;
  /** Radio buttons: an arrow key picks the one it moves to. */
  function onkeydown(e: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = TIERS[(TIERS.indexOf(now.tier) + step + TIERS.length) % TIERS.length];
    responsive.setTier(next);
    seg.querySelector<HTMLElement>(`[data-tier="${next}"]`)?.focus();
  }
  function setWidth(typed: string) {
    const px = parseInt(typed, 10);
    if (px > 0) setCustomWidth(editor, px, resize);
  }
  function setScale(typed: string) {
    const text = typed.trim().toLowerCase();
    if (text === 'fit' || text === '') return setCanvasScale(editor, 'fit');
    const percent = parseFloat(text);
    if (percent > 0) setCanvasScale(editor, percent / 100);
  }
</script>

<div class="ui flex h-full items-center gap-0.5 text-2xs font-medium whitespace-nowrap text-fg-2 select-none" role="toolbar" aria-label="Canvas viewport" tabindex="-1">
  <div bind:this={seg} class="mj-slide flex gap-px p-0" data-ds="seg" role="radiogroup" tabindex="-1" aria-label={t('label')} {onkeydown}>
    {#each TIERS as tier (tier)}
      <button
        type="button"
        role="radio"
        class="relative flex h-6 min-w-6 items-center justify-center gap-[3px] px-1"
        aria-checked={tier === now.tier}
        aria-label={nameOf(tier)}
        tabindex={tier === now.tier ? 0 : -1}
        title={tip(tier)}
        data-viewport="tier"
        data-tier={tier}
        data-overridden={now.overrides[tier] ? '' : undefined}
        onclick={() => responsive.setTier(tier)}>
        <Icon name={tier} size={13} /><span class={BAR_LABEL} aria-hidden="true">{nameOf(tier)}</span>
        {#if now.overrides[tier]}<i class="absolute top-[3px] right-1 size-1 rounded-full bg-override"></i>{/if}
      </button>
    {/each}
  </div>

  <Size part="width" value={now.width} unit="px" label={t('widthLabel')} title={t('widthTitle')} menu={t('presets')} steps={[1, 10]} onset={setWidth}>
    {#snippet children(close)}
      {#each WIDTH_PRESETS as { width, key } (width)}
        {@render preset(width, key, close)}
      {/each}
    {/snippet}
  </Size>

  <Size
    part="scale"
    value={now.scale * 100}
    unit="%"
    label="Canvas scale (percent)"
    title="Canvas scale: type a % or pick one. Fit to canvas shows all of the width now. Ctrl/⌘ + scroll zooms, Shift + scroll or Space + drag pans."
    menu="Scale presets"
    steps={[5, 10]}
    onset={setScale}>
    {#snippet children(close)}
      <MenuRow label="Fit to canvas" aside={pct(now.fit)} onclick={() => (setCanvasScale(editor, 'fit'), close())} />
      <hr class="mx-1.5 my-1 h-px border-0 bg-line-2" />
      {#each CANVAS_SCALE_PRESETS as scale (scale)}
        <MenuRow label={pct(scale)} checked={scale === now.scale} onclick={() => (setCanvasScale(editor, scale), close())} />
      {/each}
    {/snippet}
  </Size>
</div>

{#snippet preset(width: number, key: string, close: () => void)}
  <MenuRow icon={tierForWidth(width, now.breakpoints)} label={t(`preset.${key}`)} aside="{width}px" title={nameOf(tierForWidth(width, now.breakpoints))} checked={width === now.width} data-width={width} onclick={() => (setCustomWidth(editor, width, resize), close())} />
{/snippet}
