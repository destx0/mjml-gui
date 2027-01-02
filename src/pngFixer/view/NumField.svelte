<!--
  A number field. Drag it or scroll over it to change the value (core/scrub.ts);
  click it to type. ↑ ↓ step it (Shift: ×10), Esc takes back what was typed. Sums work: 24*2, or *2 on what it is.
-->
<script lang="ts">
  import { type Snippet, tick } from 'svelte';
  import { sum } from '../../core/math';
  import { scrubOn } from '../../core/scrub';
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
    min?: number;
    placeholder?: string;
    class?: string;
  };
  let { letter = '', icon, title, value, onchange, unit = 'px', step = 1, min = -Infinity, placeholder = '', class: cls = '' }: Props = $props();

  let input = $state<HTMLInputElement>();
  let focused = $state(false);
  let draft = $state('');
  const shown = $derived(focused ? draft : value == null ? '' : String(value));

  const commit = (v: number) => {
    if (Number.isFinite(v)) onchange(Math.max(min, Math.round(v)));
  };

  const typed = (text: string) => commit(sum(text, { num: value ?? 0, unit: '' })?.num ?? parseFloat(text));

  const scrub = (el: HTMLElement) =>
    scrubOn(el, {
      skip: () => focused,
      begin: () => {
        const typing = focused ? sum(draft, { num: value ?? 0, unit: '' })?.num ?? parseFloat(draft) : NaN;
        const from = Number.isFinite(typing) ? typing : value;
        if (from == null) return undefined;
        return {
          from,
          step,
          value: (delta) => String(Math.max(min, from + delta)),
          write: (delta) => commit(from + delta),
          show: () => void tick().then(() => (draft = value == null ? '' : String(value))),
        };
      },
    });
</script>

<div
  data-ds="field"
  data-scrub
  {title}
  {@attach scrub}
  class={cn('flex h-(--ds-field-h) min-w-0 items-center', cls)}>
  <span
    role="presentation"
    class="grid h-full w-6 shrink-0 select-none place-items-center text-2xs font-medium text-fg-3">
    {#if icon}{@render icon()}{:else}{letter}{/if}
  </span>
  <input
    bind:this={input}
    inputmode="numeric"
    aria-label={title}
    {placeholder}
    value={shown}
    class="h-full w-full min-w-0 pr-1 text-xs text-fg tabular"
    onfocus={() => {
      draft = value == null ? '' : String(value);
      focused = true;
    }}
    onblur={() => (focused = false)}
    oninput={(e) => (draft = e.currentTarget.value)}
    onchange={(e) => typed(e.currentTarget.value)}
    onkeydown={(e) => {
      if (e.key === 'Enter') input?.blur();
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        input!.value = draft = value == null ? '' : String(value);
        input!.blur();
      }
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
