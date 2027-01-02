<!--
  One screen of a review: the picture, drawn when it comes into view, and over
  it what is marked, the X-ray, and what Gmail leaves out. Places are px of the
  picture, times `zoom`.
-->
<script lang="ts">
  import Icon from '../src/ui/kit/Icon.svelte';
  import Labels from './Labels.svelte';
  import { sceneOf, shotUrl } from './api';
  import { hasLabels } from './xray';
  import { desk } from './desk.svelte';
  import { measured } from './measure';
  import { pxText } from '../src/htmlTools/measureTools';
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
    /** No room for the X-ray's words beside it. */
    bare?: boolean;
    /** Shows only its top. */
    crop?: number;
    /** Scrolls the nearest scroller to the first mark. */
    reveal?: boolean;
    /** Small beside others: the agent's marks have their numbers only. */
    brief?: boolean;
    /** What is in it, and how many marks it has, once it is there. */
    onready?: (scene: Scene, marks: number) => void;
    onpick?: (item: SceneItem | null, x: number, y: number) => void;
    onmark?: (id: string) => void;
  };
  let { id, round, screen, inbox, height = 700, dark = false, zoom, marks, prefs, xray: lined = false, bare = false, crop, reveal = false, brief = false, onready, onpick, onmark }: Props = $props();

  let host = $state<HTMLElement>();
  let seen = $state(false);
  let scene = $state.raw<Scene>();
  let error = $state('');
  let ready = $state('');
  let hover = $state.raw<SceneItem | null>(null);

  /** While one measures, its lines are out of the way. */
  const xray = $derived(lined && !desk.alt);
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

  $effect(() => {
    if (scene) onready?.(scene, drawn.length);
  });

  let revealed = '';
  $effect(() => {
    const m = drawn.find((d) => d.lit) ?? drawn.find((d) => d.n) ?? drawn[0];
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
  /** The agent's words: in a distance, above or below a thing, where they cover no other ones and stay in the picture. */
  const words = $derived.by(() => {
    const taken: [number, number, number, number][] = [];
    const W = w * zoom;
    const free = (x: number, y: number, bw: number, bh: number) => y >= 0 && y + bh <= h * zoom && !taken.some((t) => x < t[0] + t[2] && x + bw > t[0] && y < t[1] + t[3] && y + bh > t[1]);
    return drawn.flatMap((m) => {
      if (!m.n) return [];
      const [l, t, bw, bh] = m.box.map((v) => v * zoom);
      const text = brief ? '' : (m.badge ?? '');
      const most = Math.min(260, W - 8);
      const long = text.length * 6.6 + 28;
      const wide = Math.min(most, text ? long : 20);
      const tall = Math.ceil(long / most) * 16 + 2;
      const x = Math.max(2, Math.min(l - 5, W - wide - 2));
      const [above, below] = [t - tall - 7, t + bh + 7];
      const spots = [...(m.gap && bh > 24 ? [t + (bh - tall) / 2] : []), above, below, below + tall + 4, above - tall - 4];
      const y = spots.find((s) => free(x, s, wide, tall)) ?? spots[0];
      taken.push([x, y, wide, tall]);
      return [{ n: m.n, text, tone: m.tone, style: `left:${m.gap && y > t && y < t + bh ? Math.min(l + 4, W - wide - 2) : x}px;top:${y}px;max-width:${most}px` }];
    });
  });
  /* ---------- Alt: measuring ---------- */

  let pointer = $state.raw<[number, number, number, number]>([0, 0, 0, 0]);
  /** Alt+drag: a box of one's own. */
  let drag = $state.raw<[number, number, number, number] | null>(null);
  let down: [number, number] | null = null;
  const alt = $derived(desk.alt && !!scene && ready === src);
  const picked = $derived(alt && desk.picked?.src === src ? (scene!.items.find((i) => i.n === desk.picked!.n) ?? null) : null);
  const shownGaps = $derived(alt && hover && !drag ? measured(scene!, hover, picked) : null);
  $effect(() => {
    if (!desk.alt) ((drag = null), (down = null));
  });
  const ondown = (e: PointerEvent) => {
    if (!desk.alt || e.button) return;
    e.preventDefault();
    const [, x, y] = under(e);
    down = [x, y];
    drag = null;
  };
  const onmove = (e: PointerEvent) => {
    const [it, x, y] = under(e);
    hover = it;
    pointer = [x, y, e.clientX, e.clientY];
    if (!down || !desk.alt) return;
    const box: [number, number, number, number] = [Math.min(x, down[0]), Math.min(y, down[1]), Math.abs(x - down[0]), Math.abs(y - down[1])];
    if (drag || Math.hypot(box[2], box[3]) * zoom > 3) drag = box;
  };
  const onclick = (e: MouseEvent) => {
    if (!desk.alt) return onpick && scene ? onpick(...under(e)) : undefined;
    down = null;
    // What was dragged stays until the next click.
    if (drag) return;
    desk.picked = hover && desk.picked?.n !== hover.n ? { src, n: hover.n } : null;
  };
  const nameOf = (it: SceneItem) => (it.name ? (it.name.startsWith('around ') ? `${it.kind} ${it.name.slice(0, 48)}` : `${it.kind} “${it.name.slice(0, 40)}”`) : it.kind);
  /** Beside the pointer, in the window. */
  const tip = (x: number, y: number) => `left:${Math.min(x + 18, innerWidth - 284)}px;${y > innerHeight * 0.6 ? `bottom:${innerHeight - y + 18}px` : `top:${y + 18}px`}`;
  const place = (b: Mark['box'], grow = 0) => `left:${b[0] * zoom - grow}px;top:${b[1] * zoom - grow}px;width:${Math.max(2, b[2] * zoom + grow * 2)}px;height:${Math.max(2, b[3] * zoom + grow * 2)}px`;
</script>

<!-- A long one is in pieces, one under the other. -->
{#snippet picture(at: At, dark: boolean, of: Scene | undefined, first?: string)}
  {const tall = $derived(of?.height ?? h)}
  {const part = $derived(of?.part ?? tall)}
  {#each { length: crop ? 1 : Math.ceil(tall / part) } as _, i (i)}
    <img src={shotUrl(id, round, at, dark, 'png', i)} alt="" width={w * zoom} style="display:block;width:{w * zoom}px;height:{Math.min(part, tall - i * part) * zoom}px" onload={() => !i && first && (ready = first)} draggable="false" />
  {/each}
{/snippet}

<div class="relative flex flex-none">
<div bind:this={host} class="relative flex-none self-start overflow-hidden bg-white" style="width:{w * zoom}px;{crop ? `height:${crop}px` : ''}" data-screen="{screen.t},{screen.c},{screen.client}">
  <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
  <div
    class={['relative', (onpick || desk.alt) && 'cursor-crosshair', desk.alt && 'select-none']}
    style="height:{h * zoom}px"
    onpointerdown={ondown}
    onpointermove={onmove}
    onpointerleave={() => (hover = null)}
    {onclick}>
    {#if error}
      <p class="p-3 text-2xs text-[#57606a]">{error}</p>
    {:else if seen}
      <div class={['transition-opacity duration-150', (ready !== src || !scene) && 'opacity-0']}>{@render picture({ ...screen }, isDark, scene, src)}</div>
      {#if ready !== src}<span class="absolute inset-x-0 top-6 flex justify-center text-[#8b949e]"><Icon name="spinner" size={18} class="animate-spin" /></span>{/if}
    {/if}

    {#if scene && ready === src}
      {#if xray}
        {#if prefs.xrayGaps}
          {#each scene.gaps as g (`${g.from}-${g.to}-${g.axis}`)}
            <span class="xgap" style={place(g.box)} title={g.why}>{#if g.px >= 5}<i class={[g.axis === 'y' && g.box[3] * zoom < 15 && g.box[0] * zoom > 20 && 'aside']}>{g.px}</i>{/if}</span>
          {/each}
        {/if}
        {#if prefs.xrayEdges}
          {#each scene.edges ?? [] as e (e.n)}
            {#each e.sides as s (s.side)}{#if !s.quiet || hover?.n === e.n}<span class={['xedge', hover?.n === e.n && 'on', s.box[2] * zoom < 30 && s.side]} style={place(s.box)}><i>{s.px}</i></span>{/if}{/each}
          {/each}
        {/if}
        {#if prefs.xrayBoxes}{#each scene.items as i (i.n)}<span class="xbox" style={place(i.box)}></span>{/each}{/if}
      {/if}
      {#if prefs.mark !== 'none'}
        {#each drawn as m, i (i)}
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <span
            class={['mark', m.gap ? 'gap' : prefs.mark, m.lit && 'lit']}
            data-tone={m.tone}
            style={place(m.box, m.gap ? 0 : 3)}
            onclick={onmark && m.id && !desk.alt ? (e) => (e.stopPropagation(), onmark(m.id!)) : undefined}>
            {#if m.badge && !m.n && prefs.badges}<b class={m.box[1] * zoom < 26 || (m.gap && m.box[3] * zoom > 22) ? 'in' : ''}>{m.badge}</b>{/if}
          </span>
        {/each}
        {#each desk.alt ? [] : words as said, i (i)}<b class="said" data-tone={said.tone} style={said.style}>{said.n}{#if said.text}<span>{said.text}</span>{/if}</b>{/each}
      {/if}
      {#if hover && (onpick || xray || alt)}<span class="hover" style={place(hover.box)}></span>{/if}
      {#if shownGaps}
        <span class={['from', picked && picked !== hover && 'picked']} style={place(shownGaps.from)}></span>
        {#each shownGaps.gaps as g, i (i)}
          <span class={['span', g.y1 === g.y2 ? 'x' : 'y']} style="left:{Math.min(g.x1, g.x2) * zoom}px;top:{Math.min(g.y1, g.y2) * zoom}px;width:{Math.abs(g.x2 - g.x1) * zoom}px;height:{Math.abs(g.y2 - g.y1) * zoom}px"></span>
          <b class="num" style="left:{((g.x1 + g.x2) / 2) * zoom}px;top:{((g.y1 + g.y2) / 2) * zoom}px">{pxText(g.px)}</b>
        {/each}
      {/if}
      {#if alt && drag}<span class="drag" style={place(drag)}></span><b class="num big" style="left:{(drag[0] + drag[2] / 2) * zoom}px;top:{(drag[1] + drag[3]) * zoom + 12}px">{pxText(drag[2])} × {pxText(drag[3])}</b>{/if}
    {/if}
  </div>

  {#if clip && !crop}
    <div class="border-0 border-t-2 border-dashed border-[#d92d20] bg-white px-3 py-1.5 text-2xs font-semibold text-[#b42318]" title="Gmail shows the first 102 KB of an email and a link to the rest">Gmail cuts it here: {kb(clip.size)} KB, 102 is the limit</div>
    {#if prefs.rest && clip.rest !== undefined}
      {#await sceneOf(shotUrl(id, round, { ...screen, client: `width:${w}` }, false, 'json')) then all}
        <div class="overflow-hidden opacity-30 grayscale" style="height:{Math.max(0, all.height - clip.rest) * zoom}px">
          <div style="margin-top:{-clip.rest * zoom}px">{@render picture({ ...screen, client: `width:${w}` }, false, all)}</div>
        </div>
      {:catch}<span></span>{/await}
    {/if}
  {/if}
</div>

{#if lined && !bare && scene && ready === src && hasLabels(prefs)}<Labels {scene} {zoom} {prefs} {hover} onhover={(it) => (hover = it)} />{/if}
</div>

{#if alt && hover && !drag}
  <div class="pointer-events-none fixed z-30 w-66 rounded-lg bg-chrome px-3 py-2 text-2xs whitespace-pre-line text-fg-2 shadow-pop" style={tip(pointer[2], pointer[3])}><b class="text-fg">{nameOf(hover)}</b> <span class="tabular-nums">{pxText(hover.box[2])} × {pxText(hover.box[3])}</span>{hover.line ? `  ·  line ${hover.line}` : ''}{'\n'}{hover.facts}</div>
{:else if xray && prefs.xrayFacts && hover}
  <div class="pointer-events-none fixed right-3 bottom-3 z-20 w-66 rounded-lg bg-chrome p-3 text-2xs whitespace-pre-line text-fg-2 shadow-pop"><b class="text-fg">{hover.name || hover.kind}</b>{hover.line ? `  ·  line ${hover.line}` : ''}{'\n'}{hover.facts}</div>
{/if}

<style>
  .mark,
  .xgap,
  .xedge,
  .xbox,
  .hover {
    position: absolute;
    pointer-events: none;
  }
  .mark,
  .said {
    --tone: #57606a;
  }
  .mark {
    border-radius: 4px;
  }
  .mark[onclick] {
    pointer-events: auto;
  }
  [data-tone='bad'] {
    --tone: #d92d20;
  }
  [data-tone='good'] {
    --tone: #1a7f37;
  }
  [data-tone='warn'] {
    --tone: #b35900;
  }
  [data-tone='plan'] {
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
  .said {
    position: absolute;
    z-index: 1;
    width: max-content;
    padding: 1px 6px;
    border-radius: 4px;
    background: var(--tone);
    color: #fff;
    font: 600 11px/16px var(--font-sans, system-ui);
    pointer-events: none;
  }
  .said span {
    margin-left: 6px;
  }
  .mark.lit {
    animation: lit 0.25s ease-out 2;
  }
  @keyframes lit {
    50% {
      opacity: 0.35;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .mark.lit {
      animation: none;
    }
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
  /* No room between two lines: left of them, off the words. */
  .xgap i.aside {
    position: absolute;
    top: 50%;
    right: calc(100% + 3px);
    transform: translateY(-50%);
  }
  .xgap i {
    padding: 0 3px;
    border-radius: 3px;
    background: #be1862;
    color: #fff;
    font: 600 10px/13px var(--font-sans, system-ui);
  }
  .xedge {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    place-items: center;
    background: linear-gradient(#0f766e, #0f766e) center / 100% 1px no-repeat;
    border: solid #0f766e;
    border-width: 0 1px;
  }
  /* No room for the number: outwards, off the thing. */
  .xedge.left {
    justify-items: end;
  }
  .xedge.right {
    justify-items: start;
  }
  .xedge.on {
    z-index: 1;
  }
  .xedge i {
    padding: 0 3px;
    border-radius: 3px;
    background: #0f766e;
    color: #fff;
    font: 600 10px/13px var(--font-sans, system-ui);
  }
  .from,
  .span,
  .num,
  .drag {
    position: absolute;
    pointer-events: none;
  }
  .from {
    outline: 1px dashed #c2410c;
  }
  .from.picked {
    outline: 2px solid #c2410c;
  }
  .span {
    background: linear-gradient(#c2410c, #c2410c) center / 100% 1px no-repeat;
    border: solid #c2410c;
    border-width: 0 1px;
  }
  .span.y {
    background-size: 1px 100%;
    border-width: 1px 0;
  }
  .num {
    z-index: 2;
    padding: 0 4px;
    border-radius: 3px;
    background: #c2410c;
    color: #fff;
    font: 600 11px/15px var(--font-sans, system-ui);
    white-space: nowrap;
    transform: translate(-50%, -50%);
  }
  .drag {
    border: 1px solid #c2410c;
    background: #c2410c26;
  }
  .hover {
    box-shadow: 0 0 0 2px #0b62c4;
    border-radius: 2px;
  }
</style>
