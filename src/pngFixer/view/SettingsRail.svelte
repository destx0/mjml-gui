<!--
  One settings panel. Canvas (every source): output size, fit, background.
  Image (the one shown): fit or fill, size, rotation, flips, position.
  Export: file name, @2x, trim, crisp. Changes apply at once.
-->
<script lang="ts">
  import Button from '../../ui/kit/Button.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import Segmented from '../../ui/kit/Segmented.svelte';
  import Switch from '../../ui/kit/Switch.svelte';
  import { Input } from '$lib/components/ui/input';
  import { cn } from '$lib/utils';
  import type { Align, FixSettings } from '../geometry';
  import { clampSize, isIdentity } from '../geometry';
  import type { Fixer } from '../fixer.svelte';
  import Glyph from './Glyph.svelte';
  import NumField from './NumField.svelte';

  let { fixer }: { fixer: Fixer } = $props();
  const S = $derived(fixer.S);
  const s = $derived(fixer.cur);
  const p = $derived(s ? fixer.placeOf(s) : null);

  const PRESETS = [24, 32, 48, 60, 64, 96];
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
  <h3 class="mb-3 text-xs font-semibold text-fg">{title}</h3>
{/snippet}

<aside class="min-h-0 overflow-auto border-l border-border bg-chrome" aria-label="Settings" data-settings>
  <!-- Canvas: every image -->
  <section class="px-4 pb-5 pt-4" data-section="Canvas">
    {@render heading('Canvas')}
    <div class="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1">
      <NumField letter="W" title="Output width" value={S.w} onchange={setW} />
      <IconButton icon="link" size="sm" label={S.link ? 'Width and height move together' : 'Keep it square'} aria-pressed={S.link} onclick={toggleLink} />
      <NumField letter="H" title="Output height" value={S.h} onchange={setH} />
    </div>
    <div class="mt-2 grid grid-cols-6 gap-1" role="group" aria-label="Square sizes">
      {#each PRESETS as v (v)}
        <button
          type="button"
          title="{v} × {v}"
          aria-pressed={S.w === v && S.h === v}
          class="h-6 rounded-md text-center text-xs text-fg-2 tabular hover:bg-hover hover:text-fg aria-pressed:bg-accent aria-pressed:font-medium aria-pressed:text-fg"
          onclick={() => {
            S.w = S.h = v;
            S.link = true;
            fixer.zoom = 0;
          }}>{v}</button>
      {/each}
    </div>
    <div class="mt-4">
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
    <div class="mt-4 flex items-center gap-2" role="group" aria-label="Background">
      {#each SWATCHES as sw (sw.value)}
        <button
          type="button"
          title={sw.label}
          aria-label={sw.label}
          aria-pressed={S.bg === sw.value}
          class="size-6 rounded-full ring-1 ring-border ring-offset-0 aria-pressed:ring-2 aria-pressed:ring-primary aria-pressed:ring-offset-2 aria-pressed:ring-offset-chrome"
          style:background={sw.value || 'conic-gradient(#e4e4e4 25%, #fff 0 50%, #e4e4e4 0 75%, #fff 0) 0 0 / 8px 8px'}
          onclick={() => (S.bg = sw.value)}></button>
      {/each}
      <label
        title="Any colour"
        class="relative size-6 cursor-pointer overflow-hidden rounded-full bg-[conic-gradient(from_180deg,#e67e80,#dbbc7f,#a7c080,#83c092,#7fbbb3,#d699b6,#e67e80)] ring-1 ring-border {customBg
          ? 'ring-2 ring-primary ring-offset-2 ring-offset-chrome'
          : ''}">
        <input type="color" aria-label="Background colour" class="absolute inset-0 cursor-pointer opacity-0" value={customBg ? S.bg : '#ffffff'} oninput={(e) => (S.bg = e.currentTarget.value)} />
      </label>
      <span class="ml-auto font-mono text-xs text-fg-3">{S.bg ? S.bg.toUpperCase() : 'Transparent'}</span>
    </div>
  </section>

  <!-- Image: the one shown -->
  {#if s && p}
    <section class="border-t border-border px-4 pb-5 pt-4" data-section="Image">
      {@render heading('Image')}
      <div class="grid grid-cols-2 gap-1.5">
        {#each [{ mode: 'fit', label: 'Fit', glyph: 'fitIn', title: 'Scale to fit inside the canvas (all of it shows)' }, { mode: 'fill', label: 'Fill', glyph: 'fill', title: 'Scale to fill the canvas (the rest is cropped)' }] as const as b (b.mode)}
          <button
            type="button"
            title={b.title}
            aria-pressed={s.fitTo === b.mode}
            class="flex h-9 items-center justify-center gap-2 rounded-md bg-secondary text-sm font-medium text-fg-2 transition-colors hover:text-fg aria-pressed:bg-primary-soft aria-pressed:text-primary"
            onclick={() => fixer.fitTo(s, b.mode)}>
            <Glyph name={b.glyph} />{b.label}
          </button>
        {/each}
      </div>

      <div class="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1">
        <NumField letter="W" title="Image width" value={p.dw} onchange={(v) => fixer.setImageSize(s, v, null)} />
        <IconButton icon="link" size="sm" label="Keep proportions" aria-pressed={S.ratio} onclick={() => (S.ratio = !S.ratio)} />
        <NumField letter="H" title="Image height" value={p.dh} onchange={(v) => fixer.setImageSize(s, null, v)} />
      </div>
      <div class="mt-1.5 grid grid-cols-2 gap-1.5">
        <NumField title="Scale" unit="%" step={5} placeholder="mixed" value={s.t.sx === s.t.sy || S.ratio ? Math.round(s.t.sx * 100) : null} onchange={(v) => fixer.setScale(s, v)}>
          {#snippet icon()}<Glyph name="scale" size={13} />{/snippet}
        </NumField>
        <NumField title="Rotation" unit="°" step={15} value={s.t.rot} onchange={(v) => fixer.transform(s, { rot: v })}>
          {#snippet icon()}<Glyph name="rotR" size={13} />{/snippet}
        </NumField>
      </div>
      <div class="mt-1.5 flex gap-0.5">
        {#each [{ g: 'rotL', title: 'Rotate 90° left (Shift + R)', run: () => fixer.transform(s, { rot: s.t.rot - 90 }), on: false }, { g: 'rotR', title: 'Rotate 90° right (R)', run: () => fixer.transform(s, { rot: s.t.rot + 90 }), on: false }, { g: 'flipH', title: 'Flip horizontally', run: () => fixer.transform(s, { fx: !s.t.fx }), on: s.t.fx }, { g: 'flipV', title: 'Flip vertically', run: () => fixer.transform(s, { fy: !s.t.fy }), on: s.t.fy }] as const as t (t.g)}
          <button
            type="button"
            title={t.title}
            aria-label={t.title}
            aria-pressed={t.g.startsWith('flip') ? t.on : undefined}
            class="grid size-7 place-items-center rounded-md text-fg-2 hover:bg-hover hover:text-fg aria-pressed:bg-accent aria-pressed:text-fg"
            onclick={t.run}><Glyph name={t.g} /></button>
        {/each}
      </div>

      <div class="mt-4 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
        <div class="grid grid-cols-3 gap-0.5 rounded-md bg-secondary p-1" role="group" aria-label="Align (every image)">
          {#each ALIGN_NAMES as name, i (name)}
            <button
              type="button"
              title="{name} (every image)"
              aria-label={name}
              aria-pressed={alignOn(i)}
              class="group/a grid size-5 place-items-center rounded-sm hover:bg-hover"
              onclick={() => fixer.align((i % 3) as Align, Math.floor(i / 3) as Align)}>
              <span class={cn('size-1.5 rounded-full bg-fg-3 transition-all group-hover/a:bg-fg-2', alignOn(i) && 'size-2.5 rounded-[3px] bg-primary group-hover/a:bg-primary')}></span>
            </button>
          {/each}
        </div>
        <div class="grid gap-1">
          <NumField letter="X" title="Left offset" value={p.x} onchange={(v) => fixer.moveTo(s, { x: v })} class={s.moved ? 'border-primary/60' : ''} />
          <NumField letter="Y" title="Top offset" value={p.y} onchange={(v) => fixer.moveTo(s, { y: v })} class={s.moved ? 'border-primary/60' : ''} />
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
  <section class="border-t border-border px-4 pb-5 pt-4" data-section="Export">
    {@render heading('Export')}
    <label class="relative flex items-center" title={'{name}, {w} and {h} are filled in for each file'}>
      <Input
        aria-label="File name"
        spellcheck="false"
        class="pr-11 font-mono text-xs"
        value={S.pattern}
        oninput={(e) => (S.pattern = e.currentTarget.value)}
        onchange={(e) => {
          if (!e.currentTarget.value.trim()) S.pattern = '{name}-{w}x{h}';
        }} />
      <span class="pointer-events-none absolute right-2.5 font-mono text-xs text-fg-3">.png</span>
    </label>
    <div class="mt-2 grid">
      {#each [{ key: 'x2', label: 'Also export @2x', tip: `Also save a ${S.w * 2} × ${S.h * 2} copy of each image, for high-density screens` }, { key: 'trim', label: 'Trim transparent edges', tip: 'Cut fully transparent rows and columns off each source first, so sizes and alignment use the visible pixels' }, { key: 'crisp', label: 'Crisp enlarging', tip: 'Nearest-neighbour when enlarging, for pixel art and tiny icons (shrinking and free angles are always smooth)' }] as const as row (row.key)}
        <div class="flex h-8 items-center justify-between" title={row.tip}>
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
</aside>
