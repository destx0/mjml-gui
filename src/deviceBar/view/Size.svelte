<!-- A number that is typed (↑/↓ nudge it, Esc takes it back), dragged or scrolled, and the usual ones in a menu. -->
<script lang="ts">
  import { type Snippet, tick } from 'svelte';
  import { scrubInput } from '../../core/scrubInput';
  import Icon from '../../ui/kit/Icon.svelte';
  import Menu from '../../ui/kit/Menu.svelte';

  type Props = {
    part: 'width' | 'scale';
    value: number | null;
    unit: string;
    label: string;
    title: string;
    menu: string;
    /** What ↑ adds, and with Shift. */
    steps: [number, number];
    onset: (typed: string) => void;
    /** The menu's rows; call `close` when one is picked. */
    children: Snippet<[close: () => void]>;
  };
  let { part, value, unit, label, title, menu, steps, onset, children }: Props = $props();

  let input: HTMLInputElement;
  let chip: HTMLElement | undefined = $state();
  let open = $state(false);
  const shown = $derived(value === null ? '' : String(Math.round(value)));
  const typing = () => document.activeElement === input;

  $effect(() =>
    scrubInput(input, {
      handle: chip,
      min: 1,
      step: steps[0],
      skip: (e) => !!(e.target as Element).closest('button'),
      write: (text) => onset(text),
      done: () => void take(true),
    }),
  );

  // Not under the fingers of who is typing.
  $effect(() => {
    const now = shown;
    if (!typing()) input.value = now;
  });

  async function take(show = !typing()) {
    onset(input.value);
    await tick();
    // What the canvas made of it: within its limits, or as it was.
    if (show && input) input.value = shown;
  }
  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') input.value = shown;
    if (e.key === 'Escape' || e.key === 'Enter') input.blur();
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const step = steps[e.shiftKey ? 1 : 0] * (e.key === 'ArrowUp' ? 1 : -1);
    input.value = String(Math.max(1, (parseInt(input.value, 10) || 0) + step));
    void take(true);
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
  bind:this={chip}
  class="group flex h-6 cursor-text items-center rounded-md pr-1 pl-1.5 focus-within:bg-(--ds-row-hover) hover:bg-(--ds-row-hover)"
  {title}
  data-viewport={part}
  onclick={(e) => e.target === e.currentTarget && input.focus()}>
  <input bind:this={input} type="text" inputmode="numeric" spellcheck="false" autocomplete="off" aria-label={label} class="field-sizing-content min-w-[2ch] text-fg tabular-nums" onchange={() => take()} {onkeydown} onfocus={() => input.select()} />
  <span class="font-normal text-fg-3 max-[780px]:hidden">{unit}</span>
  <button type="button" class="ml-0.5 grid h-5 w-3.5 place-items-center text-fg-2 opacity-85 group-focus-within:opacity-100 group-hover:opacity-100" title={menu} aria-label={menu} aria-haspopup="menu" aria-expanded={open} onclick={() => (open = !open)}>
    <Icon name="chevron" size={11} />
  </button>
</div>
<Menu bind:open anchor={chip} label={menu}>{@render children(() => (open = false))}</Menu>
