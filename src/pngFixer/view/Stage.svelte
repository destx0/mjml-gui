<!--
  The stage: the output at zoom on a checkerboard, exactly as it saves (our
  whole-pixel render), with what hangs over the edges faded around it. A Konva
  transformer on top moves, resizes and turns the image: drag it, pull a
  handle (Shift: free proportions), or the knob above (snaps to quarter turns;
  Shift: 15° steps). Alt drags without the centre snap.
-->
<script lang="ts">
  import Konva from 'konva';
  import { onMount, untrack } from 'svelte';
  import Icon from '../../ui/kit/Icon.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import { normRot, snapCentre } from '../geometry';
  import type { Placement } from '../geometry';
  import { MAX_SCALE, ZOOMS } from '../fixer.svelte';
  import type { Fixer } from '../fixer.svelte';
  import { canvasOf, render, renderGhost } from '../render';
  import type { Source } from '../render';

  let { fixer }: { fixer: Fixer } = $props();

  let host = $state<HTMLDivElement>();
  let cw = $state(0);
  let ch = $state(0);

  const out = canvasOf(1, 1);
  const ghostCanvas = canvasOf(1, 1);

  /** The zoom that shows the whole canvas, and an image hanging over it. */
  function fitZoom(s: Source | undefined): number {
    const p = s ? fixer.placeOf(s) : null;
    const S = fixer.S;
    const w = S.w + (p ? 2 * Math.max(0, -p.x, p.x + p.bw - S.w) : 0);
    const h = S.h + (p ? 2 * Math.max(0, -p.y, p.y + p.bh - S.h) : 0);
    const k = Math.min((cw - 160) / w, (ch - 150) / h);
    if (!(k > 0)) return 1;
    if (k >= 1) return Math.min(16, Math.floor(k));
    return [...ZOOMS].reverse().find((z) => z <= k) || ZOOMS[0];
  }
  const z = $derived(fixer.zoom || fitZoom(fixer.cur));

  function stepZoom(dir: 1 | -1) {
    const i = ZOOMS.findIndex((v) => v >= z);
    const at = i < 0 ? ZOOMS.length - 1 : ZOOMS[i] === z ? i : dir > 0 ? i - 1 : i;
    fixer.zoom = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, at + dir))];
  }

  /** The frame (the output) on screen. */
  const frame = $derived.by(() => {
    const W = fixer.S.w * z;
    const H = fixer.S.h * z;
    return { x: Math.round(cw / 2 - W / 2), y: Math.round(ch / 2 - H / 2), w: W, h: H };
  });
  const p = $derived(fixer.cur ? fixer.placeOf(fixer.cur) : null);
  const over = $derived(p?.clipped ? { left: Math.min(0, p.x) * z, top: Math.min(0, p.y) * z } : { left: 0, top: 0 });

  /* ---------------- Konva ---------------- */
  let stage: Konva.Stage | null = null;
  let art: Konva.Layer;
  let ghost: Konva.Image;
  let output: Konva.Image;
  let box: Konva.Rect;
  let tr: Konva.Transformer;

  const token = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

  /** Put the image's outline where the placement says (whole output pixels). */
  function placeBox(pl: Placement) {
    const f = frame;
    box.setAttrs({
      x: f.x + pl.cx * z,
      y: f.y + pl.cy * z,
      width: pl.dw * z,
      height: pl.dh * z,
      offsetX: (pl.dw * z) / 2,
      offsetY: (pl.dh * z) / 2,
      rotation: pl.rot,
      scaleX: 1,
      scaleY: 1,
    });
  }

  onMount(() => {
    if (!host) return;
    try {
      stage = new Konva.Stage({ container: host, width: Math.max(1, host.clientWidth), height: Math.max(1, host.clientHeight) });
    } catch {
      return; // no canvas (tests)
    }
    art = new Konva.Layer({ listening: false });
    ghost = new Konva.Image({ image: ghostCanvas, opacity: 0.22 });
    output = new Konva.Image({ image: out });
    art.add(ghost, output);
    const ui = new Konva.Layer();
    const accent = token('--mj-accent', '#a7c080');
    box = new Konva.Rect({ fill: 'rgba(0,0,0,0.001)', draggable: true, name: 'image' });
    tr = new Konva.Transformer({
      nodes: [box],
      rotateEnabled: true,
      rotationSnaps: [0, 90, 180, 270],
      rotationSnapTolerance: 4,
      rotateAnchorOffset: 26,
      flipEnabled: false,
      ignoreStroke: true,
      anchorSize: 9,
      anchorCornerRadius: 2,
      anchorStroke: accent,
      anchorFill: '#fff',
      borderStroke: accent,
      borderStrokeWidth: 1,
      keepRatio: fixer.S.ratio,
      boundBoxFunc: (oldBox, newBox) => (Math.abs(newBox.width) < 1 || Math.abs(newBox.height) < 1 ? oldBox : newBox),
    });
    ui.add(box, tr);
    stage.add(art, ui);

    let start: { p: Placement; t: Source['t']; moved: Source['moved']; x: number; y: number; changed: boolean } | null = null;
    const begin = (mode: 'move' | 'resize' | 'rotate') => {
      const s = fixer.cur;
      if (!s) return;
      const p0 = fixer.placeOf(s);
      start = { p: p0, t: s.t, moved: s.moved, x: box.x(), y: box.y(), changed: false };
      fixer.dragging = mode;
    };
    const end = () => {
      const s = fixer.cur;
      // A click without a move leaves the alignment alone.
      if (s && start && fixer.dragging === 'move' && !start.changed) s.moved = start.moved;
      start = null;
      fixer.dragging = '';
    };

    box.on('dragstart', () => begin('move'));
    box.on('dragmove', (e) => {
      const s = fixer.cur;
      if (!s || !start) return;
      const p0 = start.p;
      const x = p0.x + Math.round((box.x() - start.x) / z);
      const y = p0.y + Math.round((box.y() - start.y) / z);
      // Snap to the centre within a pixel (Alt drags freely).
      const alt = (e.evt as MouseEvent | undefined)?.altKey;
      const next = alt ? { x, y } : { x: snapCentre(x, p0.bw, fixer.S.w), y: snapCentre(y, p0.bh, fixer.S.h) };
      start.changed ||= next.x !== p0.x || next.y !== p0.y;
      if (start.changed) s.moved = next;
      // The outline follows in whole output pixels.
      box.position({ x: frame.x + (next.x + p0.bw / 2) * z, y: frame.y + (next.y + p0.bh / 2) * z });
    });
    box.on('dragend', end);
    box.on('mouseenter', () => host && (host.style.cursor = 'grab'));
    box.on('mouseleave', () => host && (host.style.cursor = ''));

    tr.on('transformstart', () => begin(tr.getActiveAnchor() === 'rotater' ? 'rotate' : 'resize'));
    tr.on('transform', (e) => {
      const s = fixer.cur;
      if (!s || !start) return;
      const p0 = start.p;
      if (fixer.dragging === 'rotate') {
        let deg = box.rotation();
        if ((e.evt as MouseEvent | undefined)?.shiftKey) deg = Math.round(deg / 15) * 15;
        s.t = { ...start.t, rot: normRot(deg) };
        if (s.fitTo) {
          const k = fixer.fitScale(s, s.fitTo === 'fill');
          s.t = { ...s.t, sx: k, sy: k };
        }
        if (s.moved) fixer.setCentre(s, p0.cx, p0.cy);
      } else {
        const dw = Math.min(Math.max(1, Math.round((box.width() * box.scaleX()) / z)), p0.baseW * MAX_SCALE);
        const dh = Math.min(Math.max(1, Math.round((box.height() * box.scaleY()) / z)), p0.baseH * MAX_SCALE);
        s.t = { ...start.t, sx: dw / p0.baseW, sy: dh / p0.baseH };
        s.fitTo = null;
        // An aligned image grows about its alignment; a moved one keeps the opposite side.
        if (s.moved) fixer.setCentre(s, (box.x() - frame.x) / z, (box.y() - frame.y) / z);
      }
      placeBox(fixer.placeOf(s));
    });
    tr.on('transformend', end);

    host.addEventListener(
      'wheel',
      (ev) => {
        if (!fixer.cur || !(ev.ctrlKey || ev.metaKey)) return;
        ev.preventDefault();
        stepZoom(ev.deltaY < 0 ? 1 : -1);
      },
      { passive: false },
    );
    const ro = new ResizeObserver(() => {
      if (!host) return;
      cw = host.clientWidth;
      ch = host.clientHeight;
      stage?.size({ width: Math.max(1, cw), height: Math.max(1, ch) });
    });
    ro.observe(host);
    cw = host.clientWidth;
    ch = host.clientHeight;
    return () => {
      ro.disconnect();
      stage?.destroy();
      stage = null;
    };
  });

  // Redraw from the state (every setting, the image's own changes, the zoom).
  $effect(() => {
    const s = fixer.cur;
    const pl = p;
    const f = frame;
    const S = fixer.S;
    void [S.bg, S.crisp, S.ratio, cw, ch];
    if (!stage || !s || !pl) return;
    untrack(() => {
      render(S, s, out);
      output.position({ x: f.x, y: f.y });
      output.size({ width: f.w, height: f.h });
      output.image(out);
      ghost.visible(pl.clipped);
      if (pl.clipped) {
        renderGhost(S, s, pl, ghostCanvas);
        ghost.image(ghostCanvas);
        ghost.position({ x: f.x + pl.x * z, y: f.y + pl.y * z });
        ghost.size({ width: pl.bw * z, height: pl.bh * z });
      }
      art.imageSmoothingEnabled(z < 1);
      tr.keepRatio(S.ratio);
      // Mid-drag, the handlers place the outline themselves.
      if (!fixer.dragging) placeBox(pl);
      tr.forceUpdate();
      stage!.batchDraw();
    });
  });

  const checker = 'conic-gradient(#e4e4e4 25%, #fff 0 50%, #e4e4e4 0 75%, #fff 0) 0 0 / 16px 16px';
</script>

<section class="stage relative min-w-0 flex-1 overflow-hidden max-[759px]:h-[56vh] max-[759px]:flex-none" data-png-stage aria-label="Preview">
  {#if fixer.cur && p}
    <!-- Under the canvas: the checkerboard (transparency), and the frame's shadow. -->
    <div class="pointer-events-none absolute shadow-frame" style:left="{frame.x}px" style:top="{frame.y}px" style:width="{frame.w}px" style:height="{frame.h}px" style:background={checker}></div>
  {/if}
  <div bind:this={host} class="absolute inset-0" data-konva-host></div>

  {#if fixer.cur && p}
    <!-- Over it, never in the way: pixel grid, centre guides, sizes. -->
    <div class="pointer-events-none absolute inset-0">
      {#if fixer.grid && z >= 6}
        <div
          class="absolute"
          style:left="{frame.x}px"
          style:top="{frame.y}px"
          style:width="{frame.w}px"
          style:height="{frame.h}px"
          style:background-image="linear-gradient(to right, rgb(0 0 0 / .14) 1px, transparent 1px), linear-gradient(to bottom, rgb(0 0 0 / .14) 1px, transparent 1px)"
          style:background-size="{z}px {z}px">
        </div>
      {/if}
      {#if fixer.dragging === 'move' && p.centredX}
        <div class="absolute w-px bg-[var(--mj-measure)]" style:left="{frame.x + frame.w / 2}px" style:top="{frame.y - 14}px" style:height="{frame.h + 28}px"></div>
      {/if}
      {#if fixer.dragging === 'move' && p.centredY}
        <div class="absolute h-px bg-[var(--mj-measure)]" style:top="{frame.y + frame.h / 2}px" style:left="{frame.x - 14}px" style:width="{frame.w + 28}px"></div>
      {/if}

      <!-- Output size: a dimension line above and to the left, clear of an image hanging over. -->
      <div class="dim dim-w" style:left="{frame.x}px" style:top="{frame.y + over.top - 28}px" style:width="{frame.w}px"><span>{fixer.S.w} px</span></div>
      <div class="dim dim-h" style:left="{frame.x + over.left - 28}px" style:top="{frame.y}px" style:height="{frame.h}px"><span>{fixer.S.h} px</span></div>

      <div
        class="absolute -translate-x-1/2 whitespace-nowrap rounded-sm bg-primary px-1.5 py-px text-2xs font-semibold text-primary-foreground tabular transition-opacity duration-150 {fixer.dragging ? 'opacity-100' : 'opacity-0'}"
        style:left="{frame.x + p.cx * z}px"
        style:top="{frame.y + (p.y + p.bh) * z + 12}px">
        {fixer.dragging === 'rotate' ? `${p.rot}°` : `${p.dw} × ${p.dh}`}
      </div>
    </div>

    <div data-ds="pop" class="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-0.5 p-1">
      <IconButton icon="minus" size="sm" label="Zoom out (Ctrl + wheel)" onclick={() => stepZoom(-1)} />
      <button type="button" class="h-(--ds-ctl-sm) min-w-12 rounded-md px-1 text-center text-xs text-fg-2 tabular hover:bg-hover hover:text-fg" title="Zoom to fit" onclick={() => (fixer.zoom = 0)}>
        {Math.round(z * 100)}%
      </button>
      <IconButton icon="plus" size="sm" label="Zoom in (Ctrl + wheel)" onclick={() => stepZoom(1)} />
      <span class="mx-1 h-4 w-px bg-border" aria-hidden="true"></span>
      <IconButton icon="grid" size="sm" label="Pixel grid (shows from 600%)" aria-pressed={fixer.grid} onclick={() => (fixer.grid = !fixer.grid)} />
    </div>
  {/if}
</section>

<style>
  .stage {
    background-color: var(--mj-canvas);
    background-image: radial-gradient(var(--mj-dot) 1.2px, transparent 1.2px);
    background-size: 16px 16px;
  }
  .dim {
    position: absolute;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--mj-accent);
    border-color: color-mix(in srgb, var(--mj-accent) 55%, transparent);
    font-size: 12px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .dim::before {
    content: '';
    position: absolute;
    background: currentColor;
    opacity: 0.55;
  }
  .dim span {
    position: relative;
    padding: 0 6px;
    border-radius: 3px;
    background: var(--mj-canvas);
    white-space: nowrap;
  }
  .dim-w {
    height: 12px;
    border-left: 1px solid;
    border-right: 1px solid;
  }
  .dim-w::before {
    left: 0;
    right: 0;
    top: 50%;
    height: 1px;
  }
  .dim-h {
    width: 12px;
    border-top: 1px solid;
    border-bottom: 1px solid;
  }
  .dim-h::before {
    top: 0;
    bottom: 0;
    left: 50%;
    width: 1px;
  }
  .dim-h span {
    padding: 4px 0;
    writing-mode: vertical-rl;
    transform: rotate(180deg);
  }
</style>
