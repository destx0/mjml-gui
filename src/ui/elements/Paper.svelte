<!--
  A component as it looks in an email, scaled to its place: as wide as it is
  given (`max` tall at most), or a thumbnail of a fixed size. Drawn once it
  comes into view; until then, and when it can't be, its wireframe.
-->
<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import type { ElementItem } from './catalog';
  import { PAPER, type Previews } from './preview';

  type Props = { item: ElementItem; previews: Previews; drawn: number; max?: number; thumb?: { width: number; height: number }; class?: string };
  let { item, previews, drawn, max = 160, thumb, class: cls = '' }: Props = $props();

  let width = $state(0);
  let ready = $state(false);
  /** A thumbnail's part of the paper: how much of its width, from where. */
  let view = $state({ width: PAPER, x: 0, y: 0 });
  const zoom = $derived(thumb ? thumb.width / view.width : width / PAPER);

  /** Where the content is: the text and images, not the boxes as wide as the paper. */
  function frame(host: HTMLElement, root: ShadowRoot, at: { width: number; height: number }) {
    const all = host.getBoundingClientRect();
    const scale = all.width / PAPER;
    if (!scale) return;
    const height = all.height / scale;
    const across = Math.min(PAPER, Math.max((height * at.width) / at.height, 170));
    let [left, right] = [PAPER, 0];
    const see = (r: DOMRect) => {
      if (!r.width) return;
      left = Math.min(left, (r.left - all.left) / scale);
      right = Math.max(right, (r.right - all.left) / scale);
    };
    const nodes = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (nodes.nextNode()) {
      if (nodes.currentNode.parentElement?.tagName === 'STYLE' || !nodes.currentNode.textContent?.trim()) continue;
      range.selectNodeContents(nodes.currentNode);
      see(range.getBoundingClientRect());
    }
    root.querySelectorAll('img').forEach((i) => see(i.getBoundingClientRect()));
    const centred = left > PAPER * 0.2 && right < PAPER * 0.8;
    const shown = (across * at.height) / at.width;
    view = { width: across, x: centred ? (PAPER - across) / 2 : 0, y: Math.max(0, (shown - height) / 2) };
  }

  const paper: Attachment<HTMLElement> = (host) => {
    void drawn;
    const [what, at] = [item, thumb];
    const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    let live = true;
    const draw = async () => {
      const made = await previews.get(what);
      if (!live) return;
      ready = !!made;
      if (!made) return;
      root.replaceChildren(made.cloneNode(true));
      if (at) requestAnimationFrame(() => live && frame(host, root, at));
    };
    if (typeof IntersectionObserver !== 'function') void draw();
    else {
      const seen = new IntersectionObserver((list) => {
        if (!list.some((e) => e.isIntersecting)) return;
        seen.disconnect();
        void draw();
      }, { rootMargin: '200px' });
      seen.observe(host.parentElement!);
      return () => {
        live = false;
        seen.disconnect();
      };
    }
    return () => (live = false);
  };
</script>

<span
  class="pointer-events-none relative block overflow-hidden bg-white {cls}"
  style:width={thumb ? `${thumb.width}px` : undefined}
  style:height={thumb ? `${thumb.height}px` : undefined}
  style:max-height={thumb ? undefined : `${max}px`}
  data-paper={ready ? 'ready' : ''}
  aria-hidden="true"
  bind:clientWidth={width}>
  <span
    class={ready ? 'block' : 'absolute opacity-0'}
    inert
    style:zoom={zoom || undefined}
    style:margin-left={view.x ? `${-view.x}px` : undefined}
    style:margin-top={view.y ? `${view.y}px` : undefined}
    {@attach paper}></span>
  {#if !ready}
    <span class="block text-[#5a6a70] [&>svg]:mx-auto [&>svg]:block [&>svg]:h-auto [&>svg]:max-h-full [&>svg]:w-full">{@html item.media}</span>
  {/if}
</span>
