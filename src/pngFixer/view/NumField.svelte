<!--
  A number field. Drag its label to change the value; ↑ ↓ step it (Shift: ×10).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '$lib/utils';

  type Props = {
    /** One letter (W, H, X, Y)… */
    letter?: string;
    /** …or an icon. */
    icon?: Snippet;
    title: string;
    value: number | null;
    onchange: (v: number) => void;
    unit?: string;
    step?: number;
    placeholder?: string;
    class?: string;
  };
  let { letter = '', icon, title, value, onchange, unit = 'px', step = 1, placeholder = '', class: cls = '' }: Props = $props();

  let input = $state<HTMLInputElement>();
  let focused = $state(false);
  let draft = $state('');
  const shown = $derived(focused ? draft : value == null ? '' : String(value));

  const commit = (v: number) => {
    if (Number.isFinite(v)) onchange(Math.round(v));
  };

  function scrub(ev: PointerEvent) {
    if (ev.button !== 0) return;
    ev.preventDefault();
    const label = ev.currentTarget as HTMLElement;
    const x0 = ev.clientX;
    const v0 = value ?? 0;
    label.setPointerCapture(ev.pointerId);
    const move = (m: PointerEvent) => commit(v0 + Math.round((m.clientX - x0) / 3) * step);
    const up = () => {
      label.removeEventListener('pointermove', move);
      label.removeEventListener('pointerup', up);
      label.removeEventListener('pointercancel', up);
    };
    label.addEventListener('pointermove', move);
    label.addEventListener('pointerup', up);
    label.addEventListener('pointercancel', up);
  }
</script>

<div
  class={cn(
    'group flex h-7 min-w-0 items-center rounded-md border border-input bg-input/30 transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30',
    cls,
  )}>
  <span
    role="presentation"
    title="{title} (drag to change)"
    class="grid h-full w-6 shrink-0 cursor-ew-resize select-none place-items-center text-2xs font-medium text-fg-3 hover:text-fg"
    onpointerdown={scrub}>
    {#if icon}{@render icon()}{:else}{letter}{/if}
  </span>
  <input
    bind:this={input}
    inputmode="numeric"
    aria-label={title}
    {placeholder}
    value={shown}
    class="h-full w-full min-w-0 bg-transparent pr-1 text-xs text-fg tabular outline-none placeholder:text-fg-3"
    onfocus={() => {
      draft = value == null ? '' : String(value);
      focused = true;
    }}
    onblur={() => (focused = false)}
    oninput={(e) => (draft = e.currentTarget.value)}
    onchange={(e) => commit(parseFloat(e.currentTarget.value))}
    onkeydown={(e) => {
      if (e.key === 'Enter') input?.blur();
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      e.stopPropagation();
      commit((value ?? 0) + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1) * step);
      queueMicrotask(() => {
        draft = value == null ? '' : String(value);
        input?.select();
      });
    }} />
  <span class="pr-2 text-2xs text-fg-3">{unit}</span>
</div>
