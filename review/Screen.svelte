<!--
  One screen of a review: the picture, drawn when it comes into view, and over
  it what is marked, the X-ray, and what Gmail leaves out. Places are px of the
  picture, times `zoom`.
-->
<script lang="ts">
  import Icon from '../src/ui/kit/Icon.svelte';
  import { sceneOf, shotUrl } from './api';
  import type { Mark } from './logic';
  import type { Prefs } from './prefs';
  import type { At, Inbox, Scene, SceneItem } from './types';

  type Props = {
    id: string;
    round: number;
    screen: At;
    inbox: Inbox;
    /** Of the picture, as far as known: it takes its place before it is there. */
    height?: number;
    dark?: boolean;
    zoom: number;
    marks?: (scene: Scene) => Mark[];
    prefs: Prefs;
    xray?: boolean;
    /** Shows only its top. */
    crop?: number;
    /** Scrolls the nearest scroller to the first mark. */
    reveal?: boolean;
    onpick?: (item: SceneItem | null, x: number, y: number) => void;
    onmark?: (id: string) => void;
  };
  let { id, round, screen, inbox, height = 700, dark = false, zoom, marks, prefs, xray = false, crop, reveal = false, onpick, onmark }: Props = $props();

  let host = $state<HTMLElement>();
  let seen = $state(false);
  let scene = $state.raw<Scene>();
  let error = $state('');
  let ready = $state('');
  let hover = $state.raw<SceneItem | null>(null);

  const isDark = $derived(dark && inbox.dark);
  const src = $derived(shotUrl(id, round, screen, isDark, 'png'));

  $effect(() => {
    if (!host || seen) return;
    const io = new IntersectionObserver((all) => all.some((e) => e.isIntersecting) && (seen = true), { rootMargin: '300px' });
    io.observe(host);
    return () => io.disconnect();
  });
  $effect(() => {
    if (!seen) return;
    const url = shotUrl(id, round, screen, isDark, 'json');
    let gone = false;
    error = '';
    sceneOf(url).then(
      (s) => !gone && (scene = s),
      (err: Error) => !gone && ((error = err.message), (scene = undefined)),
    );
    return () => void (gone = true);
  });

  const w = $derived(inbox.width);
  const h = $derived(scene?.height ?? height);
  const drawn = $derived(scene ? (marks?.(scene) ?? []) : []);
  const clip = $derived(scene?.clip?.cut ? scene.clip : undefined);
  const kb = (n: number) => Math.round(n / 1024);

  let revealed = '';
  $effect(() => {
    const m = drawn[0];
    const at = `${src}${m?.box}`;
    if (!reveal || !m || !host || revealed === at) return;
    const box = host.closest<HTMLElement>('[data-scroll]');
    if (!box) return;
    revealed = at;
    const top = host.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop + m.box[1] * zoom;
    box.scrollTop = Math.max(0, top - (box.clientHeight - m.box[3] * zoom) / 2);
  });

  const under = (e: MouseEvent): [SceneItem | null, number, number] => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const [x, y] = [(e.clientX - r.left) / zoom, (e.clientY - r.top) / zoom];
    const hit = (scene?.items ?? []).filter((i) => x >= i.box[0] && x <= i.box[0] + i.box[2] && y >= i.box[1] && y <= i.box[1] + i.box[3]);
    // The smallest one: a word in a button in a box is the button.
    return [hit.sort((a, b) => a.box[2] * a.box[3] - b.box[2] * b.box[3])[0] ?? null, x, y];
  };
  const place = (b: Mark['box'], grow = 0) => `left:${b[0] * zoom - grow}px;top:${b[1] * zoom - grow}px;width:${Math.max(2, b[2] * zoom + grow * 2)}px;height:${Math.max(2, b[3] * zoom + grow * 2)}px`;
</script>

<div bind:this={host} class="relative flex-none overflow-hidden bg-white" style="width:{w * zoom}px;{crop ? `height:${crop}px` : ''}" data-screen="{screen.t},{screen.c},{screen.client}">
  <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
  <div
    class={['relative', onpick && 'cursor-crosshair']}
    style="height:{h * zoom}px"
    onpointermove={onpick || xray ? (e) => (hover = under(e)[0]) : undefined}
    onpointerleave={() => (hover = null)}
    onclick={onpick && scene ? (e) => onpick(...under(e)) : undefined}>
    {#if error}
      <p class="p-3 text-2xs text-[#57606a]">{error}</p>
    {:else if seen}
      <img {src} alt="" width={w * zoom} height={h * zoom} class={['block transition-opacity duration-150', ready !== src && 'opacity-0']} onload={() => (ready = src)} draggable="false" />
      {#if ready !== src}<span class="absolute inset-x-0 top-6 flex justify-center text-[#8b949e]"><Icon name="spinner" size={18} class="animate-spin" /></span>{/if}
    {/if}

    {#if scene && ready === src}
      {#if xray}
        {#if prefs.xrayGaps}
          {#each scene.gaps as g (`${g.from}-${g.to}-${g.axis}`)}
            <span class="xgap" style={place(g.box)} title={g.why}>{#if g.px >= 5}<i>{g.px}</i>{/if}</span>
          {/each}
        {/if}
        {#if prefs.xrayBoxes}{#each scene.items as i (i.n)}<span class="xbox" style={place(i.box)}></span>{/each}{/if}
      {/if}
      {#if prefs.mark !== 'none'}
        {#each drawn as m, i (i)}
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <span
            class={['mark', m.gap ? 'gap' : prefs.mark]}
            data-tone={m.tone}
            style={place(m.box, m.gap ? 0 : 3)}
            onclick={onmark && m.id ? (e) => (e.stopPropagation(), onmark(m.id!)) : undefined}>
            {#if m.badge && prefs.badges}<b class={m.box[1] * zoom < 26 || (m.gap && m.box[3] * zoom > 22) ? 'in' : ''}>{m.badge}</b>{/if}
          </span>
        {/each}
      {/if}
      {#if hover && (onpick || xray)}<span class="hover" style={place(hover.box)}></span>{/if}
    {/if}
  </div>

  {#if clip && !crop}
    <div class="border-0 border-t-2 border-dashed border-[#d92d20] bg-white px-3 py-1.5 text-2xs font-semibold text-[#b42318]" title="Gmail shows the first 102 KB of an email and a link to the rest">Gmail cuts it here: {kb(clip.size)} KB, 102 is the limit</div>
    {#if prefs.rest && clip.rest !== undefined}
      {#await sceneOf(shotUrl(id, round, { ...screen, client: `width:${w}` }, false, 'json')) then all}
        <div class="overflow-hidden opacity-30 grayscale" style="height:{Math.max(0, all.height - clip.rest) * zoom}px">
          <img src={shotUrl(id, round, { ...screen, client: `width:${w}` }, false, 'png')} alt="What is cut off" width={w * zoom} style="display:block;margin-top:{-clip.rest * zoom}px" draggable="false" />
        </div>
      {:catch}<span></span>{/await}
    {/if}
  {/if}
</div>

{#if xray && prefs.xrayFacts && hover}
  <div class="pointer-events-none fixed right-4 bottom-4 z-20 max-w-80 rounded-lg bg-chrome p-3 text-2xs whitespace-pre-line text-fg-2 shadow-pop"><b class="text-fg">{hover.name || hover.kind}</b>{hover.line ? `  ·  line ${hover.line}` : ''}{'\n'}{hover.facts}</div>
{/if}

<style>
  .mark,
  .xgap,
  .xbox,
  .hover {
    position: absolute;
    pointer-events: none;
  }
  .mark {
    --tone: #57606a;
    border-radius: 4px;
  }
  .mark[onclick] {
    pointer-events: auto;
  }
  .mark[data-tone='bad'] {
    --tone: #d92d20;
  }
  .mark[data-tone='good'] {
    --tone: #1a7f37;
  }
  .mark[data-tone='warn'] {
    --tone: #b35900;
  }
  .mark[data-tone='plan'] {
    --tone: #0b62c4;
  }
  .mark.outline {
    box-shadow: 0 0 0 2px var(--tone), 0 0 0 4px #ffffffb0;
  }
  .mark.fill {
    background: color-mix(in srgb, var(--tone) 32%, transparent);
  }
  .mark.spotlight {
    box-shadow: 0 0 0 2px var(--tone), 0 0 0 9999px #0008;
  }
  .mark.gap {
    border-radius: 0;
    background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--tone) 50%, transparent) 0 3px, color-mix(in srgb, var(--tone) 20%, transparent) 3px 7px);
  }
  .mark b {
    position: absolute;
    bottom: calc(100% + 4px);
    left: -2px;
    padding: 1px 6px;
    border-radius: 4px;
    background: var(--tone);
    color: #fff;
    font: 600 11px/16px var(--font-sans, system-ui);
    white-space: nowrap;
  }
  .mark b.in {
    inset: auto;
    top: 2px;
    left: 4px;
  }
  .mark.gap b.in {
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
  }
  .xbox {
    box-shadow: inset 0 0 0 1px #7c3aed80;
  }
  .xgap {
    display: grid;
    place-items: center;
    background: #e11d7426;
  }
  .xgap i {
    padding: 0 3px;
    border-radius: 3px;
    background: #be1862;
    color: #fff;
    font: 600 10px/13px var(--font-sans, system-ui);
  }
  .hover {
    box-shadow: 0 0 0 2px #0b62c4;
    border-radius: 2px;
  }
</style>
