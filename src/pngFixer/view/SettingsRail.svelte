<!--
  One settings panel. Canvas (every source): output size, fit, background.
  Image (the one shown): fit or fill, size, rotation, flips, position.
  Export: file name, @2x, trim, crisp. Changes apply at once.
-->
<script lang="ts">
  import Button from '../../ui/kit/Button.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import Segmented from '../../ui/kit/Segmented.svelte';
  import PageRail from '../../ui/kit/PageRail.svelte';
  import Switch from '../../ui/kit/Switch.svelte';
  import { cn } from '$lib/utils';
  import type { Align, FixSettings } from '../geometry';
  import { clampSize, isIdentity } from '../geometry';
  import type { Fixer } from '../fixer.svelte';
  import Glyph, { GLYPH_MAP } from './Glyph.svelte';
  import NumField from './NumField.svelte';

  let { fixer, widthPx }: { fixer: Fixer; widthPx?: number } = $props();
  const S = $derived(fixer.S);
  const s = $derived(fixer.cur);
  const p = $derived(s ? fixer.placeOf(s) : null);

  const PRESETS = [24, 32, 48, 60, 64, 96].map((v) => ({ value: String(v), label: String(v), title: `${v} × ${v}` }));
  const FITS: { value: FixSettings['fit']; label: string; title: string }[] = [
    { value: 'none', label: '1 : 1', title: 'Keep every pixel as it is and pad with transparency' },
    { value: 'contain', label: 'Contain', title: 'Scale to fit inside, keeping proportions' },
    { value: 'cover', label: 'Cover', title: 'Scale to fill, cropping what overflows' },
    { value: 'stretch', label: 'Stretch', title: 'Stretch to the exact size' },
  ];
  const ALIGN_NAMES = ['Top left', 'Top', 'Top right', 'Left', 'Centre', 'Right', 'Bottom left', 'Bottom', 'Bottom right'];
  const SWATCHES = [
    { value: '', label: 'Transparent' },
    { value: '#ffffff', label: 'White' },
    { value: '#000000', label: 'Black' },
  ];
  const customBg = $derived(!!S.bg && S.bg !== '#ffffff' && S.bg !== '#000000');

  const setW = (v: number) => {
    S.w = clampSize(v);
    if (S.link) S.h = S.w;
    fixer.zoom = 0;
  };
  const setH = (v: number) => {
    S.h = clampSize(v);
    if (S.link) S.w = S.h;
    fixer.zoom = 0;
  };
  const setSquare = (v: number) => {
    S.w = S.h = v;
    S.link = true;
    fixer.zoom = 0;
  };
  const toggleLink = () => {
    S.link = !S.link;
    if (S.link && S.h !== S.w) {
      S.h = S.w;
      fixer.zoom = 0;
    }
  };

  const changed = $derived(
    s
      ? ([
          s.fitTo === 'fit' ? 'fitted' : s.fitTo === 'fill' ? 'filled' : (s.t.sx !== 1 || s.t.sy !== 1) && 'resized',
          s.t.rot && 'turned',
          (s.t.fx || s.t.fy) && 'flipped',
          s.moved && 'moved',
        ].filter(Boolean) as string[])
      : [],
  );
  const alignOn = (i: number) => S.ax === i % 3 && S.ay === Math.floor(i / 3) && !s?.moved;
  const changedText = $derived(changed.join(', ').replace(/^./, (c) => c.toUpperCase()));
</script>

{#snippet heading(title: string)}
  <h3 class="mb-2.5" data-ds="label">{title}</h3>
{/snippet}

<PageRail label="Settings" side="right" width="tools" size={widthPx} class={widthPx ? 'p-0' : 'w-full overflow-visible border-l-0 border-t-(length:--ds-line-w) p-0'} data-settings>
  <!-- Canvas: every image -->
  <section class="px-4 pb-4 pt-3.5" data-section="Canvas">
    {@render heading('Canvas')}
    <div class="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1">
      <NumField letter="W" title="Output width" min={1} value={S.w} onchange={setW} />
      <IconButton icon="link" size="sm" label={S.link ? 'Width and height move together' : 'Keep it square'} aria-pressed={S.link} onclick={toggleLink} />
      <NumField letter="H" title="Output height" min={1} value={S.h} onchange={setH} />
    </div>
    <div class="mt-2">
      <Segmented stretch size="sm" label="Square sizes" value={S.w === S.h ? String(S.w) : ''} options={PRESETS} onchange={(v) => setSquare(Number(v))} />
    </div>
    <div class="mt-2">
      <Segmented
        stretch
        label="Fit"
        value={S.fit}
        options={FITS}
        onchange={(v) => {
          S.fit = v;
          fixer.zoom = 0;
        }} />
    </div>
    <div class="mt-3.5 flex items-center gap-2.5" role="group" aria-label="Background">
      {#each SWATCHES as sw (sw.value)}
        <button
          type="button"
          title={sw.label}
          aria-label={sw.label}
          aria-pressed={S.bg === sw.value}
          class="ds-swatch"
          style:background={sw.value || 'conic-gradient(#e4e4e4 25%, #fff 0 50%, #e4e4e4 0 75%, #fff 0) 0 0 / 8px 8px'}
          onclick={() => (S.bg = sw.value)}></button>
      {/each}
      <label
        title="Any colour"
        data-selected={customBg || undefined}
        class="ds-swatch relative cursor-pointer bg-[conic-gradient(from_180deg,#e67e80,#dbbc7f,#a7c080,#83c092,#7fbbb3,#d699b6,#e67e80)]">
        <input type="color" aria-label="Background colour" class="absolute inset-0 cursor-pointer opacity-0" value={customBg ? S.bg : '#ffffff'} oninput={(e) => (S.bg = e.currentTarget.value)} />
      </label>
      <span class="ml-auto font-mono text-2xs text-fg-2">{S.bg ? S.bg.toUpperCase() : 'Transparent'}</span>
    </div>
  </section>

  <!-- Image: the one shown -->
  {#if s && p}
    <section class="border-t border-line px-4 pb-4 pt-3.5" data-section="Image">
      {@render heading('Image')}
      <Segmented
        stretch
        label="Fit this image"
        value={s.fitTo ?? ''}
        options={[
          { value: 'fit', label: 'Fit', icon: 'fitIn', title: 'Scale to fit inside the canvas (all of it shows)' },
          { value: 'fill', label: 'Fill', icon: 'fillFrame', title: 'Scale to fill the canvas (the rest is cropped)' },
        ]}
        onchange={(mode) => fixer.fitTo(s, mode)} />

      <div class="mt-2 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1">
        <NumField letter="W" title="Image width" min={1} value={p.dw} onchange={(v) => fixer.setImageSize(s, v, null)} />
        <IconButton icon="link" size="sm" label="Keep proportions" aria-pressed={S.ratio} onclick={() => (S.ratio = !S.ratio)} />
        <NumField letter="H" title="Image height" min={1} value={p.dh} onchange={(v) => fixer.setImageSize(s, null, v)} />
      </div>
      <div class="mt-1.5 grid grid-cols-2 gap-1.5">
        <NumField title="Scale" min={1} unit="%" step={5} placeholder="mixed" value={s.t.sx === s.t.sy || S.ratio ? Math.round(s.t.sx * 100) : null} onchange={(v) => fixer.setScale(s, v)}>
          {#snippet icon()}<Glyph name="scale" size={13} />{/snippet}
        </NumField>
        <NumField title="Rotation" unit="°" step={15} value={s.t.rot} onchange={(v) => fixer.transform(s, { rot: v })}>
          {#snippet icon()}<Glyph name="rotR" size={13} />{/snippet}
        </NumField>
      </div>
      <div class="mt-1.5 flex gap-0.5">
        {#each [{ g: 'rotL', title: 'Rotate 90° left (Shift + R)', run: () => fixer.transform(s, { rot: s.t.rot - 90 }), on: false }, { g: 'rotR', title: 'Rotate 90° right (R)', run: () => fixer.transform(s, { rot: s.t.rot + 90 }), on: false }, { g: 'flipH', title: 'Flip horizontally', run: () => fixer.transform(s, { fx: !s.t.fx }), on: s.t.fx }, { g: 'flipV', title: 'Flip vertically', run: () => fixer.transform(s, { fy: !s.t.fy }), on: s.t.fy }] as const as t (t.g)}
          <IconButton icon={GLYPH_MAP[t.g]} label={t.title} aria-pressed={t.g.startsWith('flip') ? t.on : undefined} onclick={t.run} />
        {/each}
      </div>

      <div class="mt-4 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
        <div class="grid grid-cols-3 rounded-md p-0.5 [background:var(--ds-seg)] [box-shadow:var(--ds-seg-shadow)]" role="group" aria-label="Align (every image)">
          {#each ALIGN_NAMES as name, i (name)}
            <button
              type="button"
              title="{name} (every image)"
              aria-label={name}
              aria-pressed={alignOn(i)}
              class="group/a grid size-6 place-items-center rounded-sm hover:bg-hover"
              onclick={() => fixer.align((i % 3) as Align, Math.floor(i / 3) as Align)}>
              <span class={cn('size-1.5 rounded-full bg-fg-3 group-hover/a:bg-fg-2', alignOn(i) && 'size-2.5 rounded-sm bg-primary group-hover/a:bg-primary')}></span>
            </button>
          {/each}
        </div>
        <div class="grid gap-1">
          <NumField letter="X" title="Left offset" value={p.x} onchange={(v) => fixer.moveTo(s, { x: v })} class={s.moved ? '[--ds-field-shadow:inset_0_0_0_1px_var(--mj-accent)]' : ''} />
          <NumField letter="Y" title="Top offset" value={p.y} onchange={(v) => fixer.moveTo(s, { y: v })} class={s.moved ? '[--ds-field-shadow:inset_0_0_0_1px_var(--mj-accent)]' : ''} />
        </div>
      </div>

      {#if changed.length}
        <div class="mt-4 flex items-center gap-1 text-xs">
          <span class="mr-auto truncate-1 text-fg-3">{changedText}</span>
          {#if fixer.sources.length > 1 && !isIdentity(s.t)}
            <Button variant="ghost" size="sm" title="Give every image this rotation, flips and size (fitted or filled the same way; positions stay)" onclick={() => fixer.applyToAll(s)}>Apply to all</Button>
          {/if}
          <Button variant="ghost" size="sm" icon="reset" title="Back to the fit and the alignment" onclick={() => fixer.reset(s)}>Reset</Button>
        </div>
      {/if}
    </section>
  {/if}

  <!-- Export -->
  <section class="border-t border-line px-4 pb-4 pt-3.5" data-section="Export">
    {@render heading('Export')}
    <label data-ds="field" class="flex h-(--ds-field-h) items-center" title={'{name}, {w} and {h} are filled in for each file'}>
      <input
        aria-label="File name"
        spellcheck="false"
        class="h-full min-w-0 flex-1 pl-2 font-mono text-2xs"
        value={S.pattern}
        oninput={(e) => (S.pattern = e.currentTarget.value)}
        onchange={(e) => {
          if (!e.currentTarget.value.trim()) S.pattern = '{name}-{w}x{h}';
        }} />
      <span class="pr-2 font-mono text-2xs text-fg-3">.png</span>
    </label>
    <div class="mt-2 grid gap-0.5">
      {#each [{ key: 'x2', label: 'Also export @2x', tip: `Also save a ${S.w * 2} × ${S.h * 2} copy of each image, for high-density screens` }, { key: 'trim', label: 'Trim transparent edges', tip: 'Cut fully transparent rows and columns off each source first, so sizes and alignment use the visible pixels' }, { key: 'crisp', label: 'Crisp enlarging', tip: 'Nearest-neighbour when enlarging, for pixel art and tiny icons (shrinking and free angles are always smooth)' }] as const as row (row.key)}
        <div class="flex h-(--ds-row) items-center justify-between" title={row.tip}>
          <span class="text-fg-2">{row.label}</span>
          <Switch
            label={row.label}
            checked={S[row.key]}
            onchange={(v) => {
              S[row.key] = v;
              if (row.key === 'trim') {
                for (const o of fixer.sources) o.moved = null;
                fixer.zoom = 0;
              }
            }} />
        </div>
      {/each}
    </div>
  </section>
</PageRail>
