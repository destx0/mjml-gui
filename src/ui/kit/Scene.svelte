<!--
  A small flat drawing for a screen with nothing on it yet, in the theme's
  colours: what belongs here, coming into place once. While a file is dragged
  over the window it opens up to take it.
-->
<script lang="ts">
  type Props = { name: 'folder' | 'studio' | 'image' | 'component' | 'search'; class?: string };
  let { name, class: cls = '' }: Props = $props();

  let near = $state(false);
  let timer = 0;
  function onDrag(e: DragEvent) {
    if (!e.dataTransfer?.types.includes('Files')) return;
    near = true;
    clearTimeout(timer);
    // `dragover` keeps coming while the file is over the window; there is no sure sign that it left.
    timer = window.setTimeout(() => (near = false), 250);
  }
  $effect(() => () => clearTimeout(timer));
</script>

<svelte:window ondragover={onDrag} />

{#snippet sheet(accent: string)}
  <rect class="paper" width="44" height="56" rx="4" />
  <rect x="6" y="7" width="32" height="13" rx="2" fill={accent} opacity=".75" />
  <path class="ink" d="M6 28h32M6 34h26M6 40h30" />
  <rect x="6" y="45" width="15" height="6" rx="2" fill={accent} />
{/snippet}

<svg class={['scene', cls, { near }]} viewBox="0 0 160 112" width="160" height="112" aria-hidden="true" data-scene={name}>
  {#if name === 'folder'}
    <path class="back" style:--c="var(--mj-k-folder)" d="M28 38a6 6 0 0 1 6-6h24a6 6 0 0 1 4.6 2.1L68 40h58a6 6 0 0 1 6 6v52a6 6 0 0 1-6 6H34a6 6 0 0 1-6-6Z" />
    <g class="part" style:--x="40px" style:--y="22px" style:--r="-7deg" style:--up="-10px" style:--i="0">{@render sheet('var(--mj-k-component)')}</g>
    <g class="part" style:--x="78px" style:--y="20px" style:--r="6deg" style:--up="-10px" style:--i="1">{@render sheet('var(--mj-k-image)')}</g>
    <g class="part" style:--x="58px" style:--y="12px" style:--r="0deg" style:--up="-14px" style:--i="2">{@render sheet('var(--mj-k-email)')}</g>
    <path class="front" style:--c="var(--mj-k-folder)" d="M22 62a5 5 0 0 1 5-5.5h106a5 5 0 0 1 5 5.5l-5 37a6 6 0 0 1-6 5H33a6 6 0 0 1-6-5Z" />
  {:else if name === 'studio'}
    <g class="part" style:--x="14px" style:--y="18px" style:--r="0deg" style:--up="-4px" style:--i="0">
      <rect class="paper" width="84" height="64" rx="6" />
      <path class="line" d="M0 14h84" />
      <circle cx="9" cy="7" r="2" fill="var(--mj-red)" /><circle cx="16" cy="7" r="2" fill="var(--mj-yellow)" /><circle cx="23" cy="7" r="2" fill="var(--mj-green)" />
      <g fill="none" stroke-width="3" stroke-linecap="round">
        <path stroke="var(--mj-k-component)" d="M10 24h12" /><path stroke="var(--mj-k-code)" d="M28 24h22" />
        <path stroke="var(--mj-k-style)" d="M16 33h16" /><path stroke="var(--mj-k-image)" d="M38 33h26" />
        <path stroke="var(--mj-k-email)" d="M16 42h30" /><path stroke="var(--mj-k-component)" d="M10 51h14" />
      </g>
    </g>
    <g class="part" style:--x="98px" style:--y="36px" style:--r="5deg" style:--up="-10px" style:--i="1">{@render sheet('var(--mj-k-email)')}</g>
  {:else if name === 'image'}
    <g class="part" style:--x="34px" style:--y="26px" style:--r="-6deg" style:--up="-5px" style:--i="0"><rect class="paper" width="84" height="62" rx="6" /></g>
    <g class="part" style:--x="40px" style:--y="24px" style:--r="3deg" style:--up="-10px" style:--i="1">
      <rect class="paper" width="84" height="62" rx="6" />
      <rect x="6" y="6" width="72" height="50" rx="3" fill="var(--mj-k-email)" opacity=".22" />
      <circle cx="60" cy="19" r="6" fill="var(--mj-k-folder)" />
      <path fill="var(--mj-k-image)" opacity=".7" d="M6 48l20-22 18 20 10-10 24 20H9a3 3 0 0 1-3-3Z" />
    </g>
  {:else if name === 'component'}
    {#each [['var(--mj-k-component)', 80, 2], ['var(--mj-k-email)', 54, 28], ['var(--mj-k-folder)', 106, 28], ['var(--mj-k-image)', 80, 54]] as [colour, x, y], i (i)}
      <g class="part" style:--x="{x}px" style:--y="{y}px" style:--r="45deg" style:--up="-3px" style:--i={i}>
        <rect class="tile" style:--c={colour} x="4" y="4" width="32" height="32" rx="5" />
      </g>
    {/each}
  {:else}
    <g class="part" style:--x="46px" style:--y="22px" style:--r="-6deg" style:--up="-4px" style:--i="0">{@render sheet('var(--mj-k-email)')}</g>
    <g class="part" style:--x="78px" style:--y="38px" style:--r="0deg" style:--up="-4px" style:--i="1">
      <circle class="lens" cx="18" cy="18" r="16" />
      <path class="handle" d="M30 30l13 13" />
    </g>
  {/if}
</svg>

<style>
  .scene { overflow: visible; }
  .paper { fill: var(--mj-bg); stroke: var(--mj-line-2); }
  .ink { stroke: var(--mj-fg-3); stroke-width: 2.5; stroke-linecap: round; opacity: .45; }
  .line { stroke: var(--mj-line-2); }
  .back { fill: color-mix(in srgb, var(--c) 45%, var(--mj-bg)); }
  .front { fill: color-mix(in srgb, var(--c) 72%, var(--mj-bg)); transform-box: view-box; transform-origin: 80px 104px; transition: transform var(--mj-slow) var(--mj-ease); }
  .tile { fill: color-mix(in srgb, var(--c) 55%, var(--mj-bg)); }
  .lens { fill: color-mix(in srgb, var(--mj-accent) 14%, var(--mj-bg)); stroke: var(--mj-accent); stroke-width: 4; }
  .handle { fill: none; stroke: var(--mj-accent); stroke-width: 6; stroke-linecap: round; }
  .part {
    transform-box: view-box;
    transform: translate(var(--x), var(--y)) rotate(var(--r));
    transition: translate var(--mj-slow) var(--mj-ease);
    animation: arrive .5s var(--mj-ease) backwards;
    animation-delay: calc(var(--i) * 60ms + 60ms);
  }
  .near .part { translate: 0 var(--up); }
  .near .front { transform: scaleY(.88) skewX(-4deg); }
  @keyframes arrive { from { opacity: 0; transform: translate(var(--x), calc(var(--y) + 26px)) rotate(0deg); } }
  @media (prefers-reduced-motion: reduce) {
    .part { animation: none; }
    .near .part { translate: none; }
    .near .front { transform: none; }
  }
</style>
