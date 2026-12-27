<!-- The full-screen client previews' header: the layout, the engine (Classic Outlook), dark, and back to the canvas. -->
<script lang="ts">
  import AppHeader from '../ui/kit/AppHeader.svelte';
  import Button from '../ui/kit/Button.svelte';
  import IconButton from '../ui/kit/IconButton.svelte';
  import Segmented from '../ui/kit/Segmented.svelte';

  export type HeadState = { layout: 'one' | 'grid'; dark: boolean; canvas: boolean };
  type Props = {
    start: HeadState;
    /** Classic Outlook: which engine draws it. */
    engine: HTMLElement;
    onLayout: (layout: 'one' | 'grid') => void;
    onDark: () => void;
    onCanvas: () => void;
    onClose: () => void;
    onHome?: () => void;
    onMenu?: (anchor: HTMLElement) => void;
  };
  let { start, engine, onLayout, onDark, onCanvas, onClose, onHome, onMenu }: Props = $props();
  // svelte-ignore state_referenced_locally (set() takes over from there)
  let head = $state.raw(start);
  export const set = (next: HeadState) => void (head = next);
  const place = (host: HTMLElement) => void host.append(engine);
</script>

<div class="ui">
  <AppHeader title="Inboxes" icon="desktop" {onHome} {onMenu} {onClose} centerFit tabless>
    {#snippet center()}
      <Segmented
        label="Layout"
        options={[
          { value: 'one', label: 'One', title: 'One inbox at a time, with what it changed' },
          { value: 'grid', label: 'All', title: 'Every inbox side by side' },
        ]}
        value={head.layout}
        onchange={onLayout} />
    {/snippet}
    {#snippet actions()}
      <span class="contents" {@attach place}></span>
      <IconButton icon="moon" label={head.dark ? 'Dark mode is on, where the client’s is modeled' : 'Dark mode, where the client’s is modeled'} aria-pressed={head.dark} onclick={onDark} data-act="dark" />
      {#if head.canvas}<Button variant="secondary" size="sm" icon="eye" title="Show this client over the canvas, redrawn as you edit" onclick={onCanvas} data-act="canvas">On canvas</Button>{/if}
    {/snippet}
  </AppHeader>
</div>
