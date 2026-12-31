<!--
  The drawing on a screen with nothing on it yet: what belongs here, acting out
  a short scene (scenes/). It plays once on arrival, when it or the `.cute`
  thing it is in is pointed at, and while a file is dragged over the window.
-->
<script lang="ts">
  import { type SceneName, ensureSceneMotion, sceneSvg } from './scenes';

  type Props = { name: SceneName; size?: number; class?: string };
  let { name, size = 120, class: cls = '' }: Props = $props();
  const own = $props.id();

  $effect.pre(() => ensureSceneMotion(name));

  let playing = $state(true);
  let near = $state(false);
  let timer = 0;
  function onDrag(e: DragEvent) {
    if (!e.dataTransfer?.types.includes('Files')) return;
    near = true;
    clearTimeout(timer);
    // `dragover` keeps coming while the file is over the window; there is no sure sign that it left.
    timer = window.setTimeout(() => (near = false), 250);
  }
  $effect(() => {
    const done = window.setTimeout(() => (playing = false), 3000);
    return () => (clearTimeout(done), clearTimeout(timer));
  });
</script>

<svelte:window ondragover={onDrag} />

<span class={['scene', cls, { near, 'cute-play': playing || near }]} style:--size="{size}px" aria-hidden="true" data-scene={name}>{@html sceneSvg(name, own)}</span>

<style>
  .scene { display: block; flex: none; width: var(--size); height: var(--size); transition: scale var(--mj-slow) var(--mj-ease); }
  .scene :global(svg) { display: block; width: 100%; height: 100%; overflow: visible; }
  .near { scale: 1.08; }
  @media (prefers-reduced-motion: reduce) {
    .near { scale: none; }
  }
</style>
