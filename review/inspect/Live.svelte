<!-- The email itself, as large as its picture would be, and a line around what is picked. -->
<script lang="ts">
  import Icon from '../../src/ui/kit/Icon.svelte';
  import type { Bench } from './bench.svelte';

  let { bench, width, height, zoom }: { bench: Bench; width: number; height?: number; zoom: number } = $props();

  let host = $state<HTMLElement>();
  const box = $derived.by(() => {
    void [bench.session.seen, bench.session.node, bench.height, bench.drawing];
    return bench.place();
  });
  $effect(() => {
    bench.onpick = () => {
      const at = bench.place();
      const view = host?.closest<HTMLElement>('[data-scroll]');
      if (!at || !host || !view) return;
      const top = host.getBoundingClientRect().top - view.getBoundingClientRect().top + at[1] * zoom;
      const tall = at[3] * zoom;
      if (top < 0 || top + Math.min(tall, view.clientHeight) > view.clientHeight) view.scrollTop += top - Math.max(16, (view.clientHeight - tall) / 2);
    };
    return () => (bench.onpick = () => undefined);
  });
</script>

<div bind:this={host} class="relative overflow-hidden bg-white" style="width:{width * zoom}px;height:{(bench.height || height || 700) * zoom}px" data-live>
  <div style="width:{width}px;transform:scale({zoom});transform-origin:0 0" {@attach bench.attach}></div>
  {#if bench.error}<p class="absolute inset-x-0 top-0 bg-white p-3 text-2xs text-[#b42318]" role="alert">{bench.error}</p>
  {:else if bench.drawing}<span class="pointer-events-none absolute inset-x-0 top-6 flex justify-center text-[#8b949e]"><Icon name="spinner" size={18} class="animate-spin" /></span>{/if}
  {#if box}<span class="pointer-events-none absolute" style="left:{box[0] * zoom - 2}px;top:{box[1] * zoom - 2}px;width:{box[2] * zoom + 4}px;height:{box[3] * zoom + 4}px;border-radius:3px;box-shadow:0 0 0 2px #0b62c4,0 0 0 4px #ffffffb0"></span>{/if}
</div>
