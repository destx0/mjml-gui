<!--
  A menu under (or over) what opens it, on top of the page. The keys, and
  giving the focus back, are popupKeys.ts's. Its rows are MenuRow's.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '$lib/utils';

  type Props = { open: boolean; anchor: HTMLElement | null | undefined; label: string; class?: string; children: Snippet };
  let { open = $bindable(), anchor, label, class: cls = '', children }: Props = $props();

  const GAP = 6;
  const EDGE = 8;

  function place(menu: HTMLElement) {
    // Out of whatever would clip it.
    document.body.append(menu);
    const at = anchor?.getBoundingClientRect() ?? new DOMRect();
    const below = innerHeight - at.bottom - GAP - EDGE;
    const above = at.top - GAP - EDGE;
    const up = menu.offsetHeight > below && above > below;
    menu.style.left = `${Math.max(EDGE, Math.min(at.left, innerWidth - menu.offsetWidth - EDGE))}px`;
    // Fixed at the end it opens from: what grows, grows away from its button.
    menu.style[up ? 'bottom' : 'top'] = `${up ? innerHeight - at.top + GAP : at.bottom + GAP}px`;
    menu.style.maxHeight = `${Math.max(120, up ? above : below)}px`;
    menu.style.setProperty('--mj-from', up ? '4px' : '-4px');
    (menu.querySelector<HTMLElement>('[aria-checked="true"]') ?? menu.querySelector('button'))?.focus({ preventScroll: true });

    const outside = (e: Event) => !menu.contains(e.target as Node) && !anchor?.contains(e.target as Node) && (open = false);
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && (open = false);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', close);
      menu.remove();
    };
  }
  const close = () => (open = false);
</script>

{#if open}
  <div {@attach place} role="menu" tabindex="-1" aria-label={label} data-ds="pop" class={cn('ui fixed z-[1000] min-w-44 overflow-y-auto p-1.5 text-2xs select-none', cls)} style="animation: mj-pop var(--mj-mid) var(--mj-ease)">
    {@render children()}
  </div>
{/if}
