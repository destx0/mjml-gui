<!--
  A vertical drag handle between two sibling flex panes: drag it, or use the
  keyboard (← →, Shift × 4, Home/End, Enter or double-click to reset). Matches
  the editor's splitter contract (src/ui/splitter.ts) and adopts Look styling
  via `[data-ds-splitter]`.
-->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import { DRAGGING_CLASS } from '../splitter';

  type Props = {
    /** Current width of the controlled pane in px. */
    value: number;
    /** Allowed [min, max] width of the controlled pane in px. */
    range: [min: number, max: number];
    /** Accessible name and tooltip prefix. */
    label: string;
    /** True when the controlled pane sits to the right of this handle. */
    right?: boolean;
    /** Fired as the handle moves: pane started at `from` and wants `by` px added. */
    onmove: (from: number, by: number) => void;
    /** Fired when a resize ends, or with `true` to reset to the default width. */
    ondone: (reset?: boolean) => void;
  };

  let { value, range, label, right = false, onmove, ondone }: Props = $props();

  const STEP = 16;
  const grows = $derived(right ? -1 : 1);
  let drag = $state.raw<{ x: number; from: number; pointerId: number | null; el: HTMLElement | null } | null>(null);

  function finish(commit = true) {
    if (!drag) return;
    const { pointerId, el } = drag;
    drag = null;
    try {
      if (pointerId !== null) el?.releasePointerCapture?.(pointerId);
    } catch {
      // capture already released
    }
    document.documentElement.classList.remove(DRAGGING_CLASS);
    window.removeEventListener('blur', onBlur);
    if (commit) ondone();
  }

  const onBlur = () => finish(true);

  function onpointerdown(e: PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    const pointerId = e.pointerId ?? null;
    try {
      if (pointerId !== null) el.setPointerCapture?.(pointerId);
    } catch {
      // synthetic events in tests
    }
    drag = { x: e.clientX, from: value, pointerId, el };
    document.documentElement.classList.add(DRAGGING_CLASS);
    window.addEventListener('blur', onBlur);
  }

  function onpointermove(e: PointerEvent) {
    if (!drag) return;
    onmove(drag.from, (e.clientX - drag.x) * grows);
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      ondone(true);
      return;
    }
    const step = STEP * (e.shiftKey ? 4 : 1) * grows;
    const to = { ArrowLeft: value - step, ArrowRight: value + step, Home: range[0], End: range[1] }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    onmove(value, to - value);
    ondone();
  }

  onDestroy(() => finish(false));
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (ARIA window splitter) -->
<div
  role="separator"
  aria-orientation="vertical"
  aria-label={label}
  aria-valuenow={Math.round(value)}
  aria-valuemin={Math.round(range[0])}
  aria-valuemax={Math.round(range[1])}
  tabindex="0"
  title={`${label} — drag to resize, double-click to reset`}
  data-ds-splitter="vertical"
  data-side={right ? 'right' : 'left'}
  class={['pane-splitter', drag && 'is-active']}
  {onpointerdown}
  {onpointermove}
  onpointerup={() => finish(true)}
  onpointercancel={() => finish(true)}
  ondblclick={(e) => {
    e.preventDefault();
    ondone(true);
  }}
  {onkeydown}>
</div>

<style>
  .pane-splitter {
    position: relative;
    z-index: 8;
    flex: none;
    width: 9px;
    margin: 0 -4px;
    cursor: ew-resize;
    touch-action: none;
    outline: none;
  }
  .pane-splitter::after {
    content: '';
    position: absolute;
    inset-block: 0;
    left: 4px;
    width: 1px;
    background: transparent;
    transition: background-color var(--ds-fast), left var(--ds-fast), width var(--ds-fast);
  }
  .pane-splitter:hover::after,
  .pane-splitter:focus-visible::after,
  .pane-splitter.is-active::after {
    left: 3px;
    width: 3px;
    background: var(--mj-accent);
  }
</style>
