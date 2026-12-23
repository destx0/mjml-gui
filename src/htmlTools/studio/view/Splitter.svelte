<!-- A line between two panes: drag it (double-click: back to the default, where there is one). -->
<script lang="ts">
  type Props = {
    /** Distance from the left, px. */
    at: number;
    title?: string;
    /** The pointer moved `dx` from where the pane was `from` wide. */
    onmove: (from: number, dx: number) => void;
    ondone: (reset?: boolean) => void;
    /** Its double-click does something. */
    resets?: boolean;
  };
  let { at, title, onmove, ondone, resets = false }: Props = $props();
  let drag = $state.raw<{ x: number; from: number } | null>(null);
  const end = () => {
    if (!drag) return;
    drag = null;
    ondone();
  };
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (a pointer's tool: the panels have their own buttons) -->
<div
  {title}
  class={[
    'absolute inset-y-0 z-8 w-[9px] cursor-ew-resize touch-none after:absolute after:inset-y-0 after:left-[3px] after:w-[3px] after:transition-colors hover:after:bg-primary',
    drag && 'after:bg-primary',
  ]}
  style:left={`${at - 4}px`}
  onpointerdown={(e) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag = { x: e.clientX, from: at };
  }}
  onpointermove={(e) => drag && onmove(drag.from, e.clientX - drag.x)}
  onpointerup={end}
  onpointercancel={end}
  ondblclick={() => resets && ondone(true)}>
</div>
