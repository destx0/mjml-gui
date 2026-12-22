<!--
  /png: put PNGs on a transparent canvas of one size, resize, turn and line
  each one up, and download them (one, or all as a zip). Runs entirely in the
  browser: nothing is uploaded.

    header:  mahMail / PNG fixer  name 50×60 → 60×60 · Copy · All as zip · Download · ✕
    left:    sources (drop, paste or pick; several at once)
    centre:  the output at zoom (Konva): drag, resize, turn
    right:   Canvas (every image) · Image (this one) · Export
-->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import AppHeader from '../../ui/kit/AppHeader.svelte';
  import Button from '../../ui/kit/Button.svelte';
  import Icon from '../../ui/kit/Icon.svelte';
  import Kbd from '../../ui/kit/Kbd.svelte';
  import { floatingLayerOpen } from '../../ui/kit/layers';
  import { downloadFile } from '../../exportFiles';
  import { zipStore } from '../../core/zip';
  import { pref } from '../../settings/preferences';
  import { uniqueNames } from '../geometry';
  import { Fixer, MAX_SCALE, saveSettings } from '../fixer.svelte';
  import { providePngPlace } from '../palette';
  import { canvasOf, pngsOf, render, toBlob } from '../render';
  import Glyph from './Glyph.svelte';
  import SettingsRail from './SettingsRail.svelte';
  import SourcesRail from './SourcesRail.svelte';
  import Stage from './Stage.svelte';

  type Props = { onClose: () => void; onMenu?: (anchor: HTMLElement) => void; onHome?: () => void };
  let { onClose, onMenu, onHome }: Props = $props();

  const fixer = new Fixer();
  let closed = false;
  let root = $state<HTMLElement>();
  let fileInput = $state<HTMLInputElement>();
  let dragOver = $state(false);
  let copied = $state<'' | 'Copied' | 'Not allowed'>('');
  let zipping = $state(false);

  const s = $derived(fixer.cur);
  const p = $derived(s ? fixer.placeOf(s) : null);
  const n = $derived(fixer.sources.length);

  // Remembered on every change.
  $effect(() => saveSettings($state.snapshot(fixer.S)));

  export const addFiles = (files: File[]) => fixer.addFiles(files, () => closed);
  const pick = () => fileInput?.click();

  async function downloadOne() {
    if (!s) return;
    const files = await pngsOf(fixer.S, s);
    files.forEach((f, i) => setTimeout(() => downloadFile(f.blob, f.name, 'image/png'), i * 250));
  }
  async function downloadAll() {
    if (n < 2) return downloadOne();
    zipping = true;
    try {
      const files = (await Promise.all(fixer.sources.map((o) => pngsOf(fixer.S, o)))).flat();
      const names = uniqueNames(files.map((f) => f.name));
      const entries = await Promise.all(files.map(async (f, i) => ({ name: names[i], data: new Uint8Array(await f.blob.arrayBuffer()) })));
      downloadFile(new Blob([zipStore(entries)], { type: 'application/zip' }), `png-fixer-${fixer.S.w}x${fixer.S.h}.zip`, 'application/zip');
    } catch {
      fixer.say('Couldn’t make the zip');
    } finally {
      zipping = false;
    }
  }
  let copyTimer = 0;
  async function copy() {
    if (!s) return;
    try {
      const c = canvasOf(1, 1);
      render(fixer.S, s, c);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': await toBlob(c) })]);
      copied = 'Copied';
    } catch {
      copied = 'Not allowed';
    }
    clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => (copied = ''), 1400);
  }

  /* ---------------- keys, paste, drop ---------------- */
  const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
  const NUDGE: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

  function onKey(ev: KeyboardEvent) {
    if (closed) return;
    if (ev.key === 'Escape' && !typing(ev.target)) {
      if (floatingLayerOpen()) return;
      ev.preventDefault();
      ev.stopPropagation();
      onClose();
      return;
    }
    if (typing(ev.target) || (ev.target as HTMLElement | null)?.closest?.('[role="option"], [role="radio"], [role="switch"]')) {
      if (!root?.contains(ev.target as Node)) ev.stopPropagation();
      return;
    }
    const plain = !ev.metaKey && !ev.ctrlKey && !ev.altKey;
    const d = NUDGE[ev.key];
    let handled = false;
    if (s && plain && d) {
      const k = pref(ev.shiftKey ? 'pngNudgeBig' : 'pngNudge');
      fixer.moveTo(s, { x: p!.x + d[0] * k, y: p!.y + d[1] * k });
      handled = true;
    } else if (s && plain && (ev.key === '+' || ev.key === '=' || ev.key === '-' || ev.key === '_')) {
      const k = ev.key === '+' || ev.key === '=' ? 1.1 : 1 / 1.1;
      fixer.transform(s, { sx: Math.min(MAX_SCALE, s.t.sx * k), sy: Math.min(MAX_SCALE, s.t.sy * k) });
      handled = true;
    } else if (s && plain && ev.key.toLowerCase() === 'r') {
      fixer.transform(s, { rot: s.t.rot + (ev.shiftKey ? -1 : 1) * Number(pref('pngTurn')) });
      handled = true;
    }
    if (handled) {
      ev.preventDefault();
      ev.stopPropagation();
      return;
    }
    // Keys with focus outside the page (on <body>) must not reach the editor underneath (Delete, ⌘Z, ⌘V…).
    if (!root?.contains(ev.target as Node) && !/^F\d/.test(ev.key)) ev.stopPropagation();
  }

  function onPaste(ev: ClipboardEvent) {
    const files = Array.from(ev.clipboardData?.files || []).filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    ev.preventDefault();
    ev.stopPropagation();
    void addFiles(files);
  }

  const hasFiles = (ev: DragEvent) => Array.from(ev.dataTransfer?.types || []).includes('Files');
  let dragTimer = 0;
  function onDragOver(ev: DragEvent) {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy';
    dragOver = true;
    clearTimeout(dragTimer);
    dragTimer = window.setTimeout(() => (dragOver = false), 250);
  }
  function onDrop(ev: DragEvent) {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    ev.stopPropagation();
    dragOver = false;
    void addFiles(Array.from(ev.dataTransfer?.files || []));
  }

  const offPalette = providePngPlace(fixer, { pick, copy, download: downloadOne, downloadAll, close: () => onClose() });
  onDestroy(() => {
    offPalette();
    closed = true;
    clearTimeout(dragTimer);
    clearTimeout(copyTimer);
    fixer.dispose();
  });

  const mod = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
</script>

<svelte:document onkeydowncapture={onKey} onpastecapture={onPaste} />
<svelte:window ondragenter={onDragOver} ondragover={onDragOver} ondropcapture={onDrop} />

<div
  bind:this={root}
  class="ui page-overlay grid-rows-[auto_minmax(0,1fr)_auto]! {dragOver ? 'outline-2 -outline-offset-2 outline-primary' : ''}"
  data-page="png"
  role="dialog"
  aria-label="PNG fixer"
  tabindex="-1"
  onkeydown={(e) => e.stopPropagation()}>
  <AppHeader title="PNG fixer" {onHome} {onMenu} {onClose}>
    {#snippet crumb()}
      {#if s}
        <span class="truncate-1 max-w-[240px] text-fg-2" title={s.name}>{s.name}</span>
        <span class="inline-flex shrink-0 items-center gap-1.5 text-xs text-fg-3 tabular">
          {s.img.width} × {s.img.height}<Glyph name="arrow" size={11} /><b class="font-semibold text-primary">{fixer.S.w} × {fixer.S.h}</b>
        </span>
      {/if}
    {/snippet}
    {#snippet actions()}
      <Button variant="ghost" icon="copy" disabled={!s} title="Copy this PNG to the clipboard" onclick={copy} class={copied === 'Not allowed' ? 'text-destructive' : ''}>{copied || 'Copy'}</Button>
      {#if n > 1}
        <Button variant="secondary" disabled={zipping} title="Download every source at the output size, in one zip" onclick={downloadAll}>
          <Glyph name="zip" size={15} />All {n} as zip
        </Button>
      {/if}
      <Button variant="primary" icon="import" disabled={!s} title="Download this PNG" data-download onclick={downloadOne}>Download</Button>
    {/snippet}
  </AppHeader>

  <div class="grid min-h-0 grid-cols-[256px_minmax(0,1fr)_288px]">
    <SourcesRail {fixer} onPick={pick} />
    {#if n}
      <Stage {fixer} />
    {:else}
      <section class="grid place-items-center bg-ground" data-empty aria-label="Preview">
        <div class="flex max-w-[320px] flex-col items-center text-center">
          <Icon name="tImage" size={40} class="mb-4 text-fg-3" />
          <h3 class="text-lg font-semibold text-fg">Drop PNGs to fix them</h3>
          <p class="mt-1.5 text-fg-2">Set one output size, then resize, turn and line up each image on its canvas.</p>
          <div class="mt-5 flex items-center gap-3">
            <Button variant="secondary" icon="plus" onclick={pick}>Choose files</Button>
            <span class="text-xs text-fg-3">or paste with <Kbd>{mod}</Kbd> <Kbd>V</Kbd></span>
          </div>
        </div>
      </section>
    {/if}
    <SettingsRail {fixer} />
  </div>

  <footer class="grid h-7 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4 border-t border-border bg-chrome px-3 text-xs text-fg-3">
    <div class="flex min-w-0 items-center gap-1 overflow-hidden whitespace-nowrap">
      {#if fixer.message}
        <span class="truncate-1 text-destructive">{fixer.message}</span>
      {:else if s}
        <span>Drag to move, handles to resize, the knob to rotate ·</span>
        <Kbd>←</Kbd><Kbd>↑</Kbd><Kbd>→</Kbd><Kbd>↓</Kbd><span>nudge ·</span><Kbd>+</Kbd><Kbd>−</Kbd><span>size ·</span><Kbd>R</Kbd><span>turn</span>
      {/if}
    </div>
    <div class="flex items-center gap-1.5 tabular">
      {#if s && p}
        <span>Offset</span><b class="font-medium text-fg-2">{p.x}, {p.y}</b><span>·</span><span>image</span><b class="font-medium text-fg-2">{p.dw} × {p.dh}</b>
        {#if p.rot}<span>·</span><b class="font-medium text-fg-2">{p.rot}°</b>{/if}
        {#if p.clipped}<span>·</span><span class="text-warn">cropped at the edges</span>{/if}
      {/if}
    </div>
    <div class="text-right tabular">{#if s}{fixer.current + 1} of {n}{/if}</div>
  </footer>

  <input
    bind:this={fileInput}
    type="file"
    accept="image/png,image/*"
    multiple
    hidden
    onchange={(e) => {
      void addFiles(Array.from(e.currentTarget.files || []));
      e.currentTarget.value = '';
    }} />
</div>
