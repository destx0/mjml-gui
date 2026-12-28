<!--
  A line between two panes: drag it, or with the keys: ← → (Shift: further),
  Home and End to its narrowest and widest, Enter or a double-click back to the
  default. The same as the editor's own (src/ui/splitter.ts).
-->
<script lang="ts">
  type Props = {
    /** Distance from the left, px; the size of the pane before it. */
    at: number;
    /** `at` is from the right: the pane after it. */
    right?: boolean;
    /** What it does, also in its tooltip. */
    label: string;
    /** The narrowest and widest the pane goes now. */
    range: [min: number, max: number];
    /** The pane was `from` wide when it started, and is to be `by` wider. */
    onmove: (from: number, by: number) => void;
    ondone: (reset?: boolean) => void;
  };
  let { at, right = false, label, range, onmove, ondone }: Props = $props();
  const STEP = 16;
  /** To the right it grows; a pane at the right gets smaller. */
  const grows = $derived(right ? -1 : 1);
  let drag = $state.raw<{ x: number; from: number } | null>(null);
  const end = () => {
    if (!drag) return;
    drag = null;
    ondone();
  };

  function onkeydown(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const step = STEP * (e.shiftKey ? 4 : 1) * grows;
    const to = { ArrowLeft: at - step, ArrowRight: at + step, Home: range[0], End: range[1] }[e.key];
    if (to === undefined && e.key !== 'Enter') return;
    e.preventDefault();
    e.stopPropagation();
    if (to === undefined) return ondone(true);
    onmove(at, to - at);
    ondone();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (a separator that moves takes the focus: ARIA's window splitter) -->
<div
  role="separator"
  aria-orientation="vertical"
  aria-label={label}
  aria-valuenow={Math.round(at)}
  aria-valuemin={range[0]}
  aria-valuemax={range[1]}
  tabindex="0"
  title={`${label} — drag to resize, double-click to reset`}
  data-ds-splitter="vertical"
  class={[
    'absolute inset-y-0 z-8 w-[9px] cursor-ew-resize touch-none outline-none after:absolute after:inset-y-0 after:left-[3px] after:w-[3px] after:transition-colors hover:after:bg-primary focus-visible:after:bg-primary',
    drag && 'is-active after:bg-primary',
  ]}
  style:left={right ? undefined : `${at - 4}px`}
  style:right={right ? `${at - 5}px` : undefined}
  onpointerdown={(e) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag = { x: e.clientX, from: at };
  }}
  onpointermove={(e) => drag && onmove(drag.from, (e.clientX - drag.x) * grows)}
  onpointerup={end}
  onpointercancel={end}
  ondblclick={() => ondone(true)}
  {onkeydown}>
</div>
