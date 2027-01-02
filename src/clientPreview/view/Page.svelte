<!-- Full screen: one inbox at a time, or all of them side by side. The email is compiled once, when it opens. -->
<script lang="ts">
  import type { Editor } from 'grapesjs';
  import { onDestroy, untrack } from 'svelte';
  import { evDarkChange, isDarkPreview, setDarkPreview } from '../../darkMode';
  import AppHeader from '../../ui/kit/AppHeader.svelte';
  import Button from '../../ui/kit/Button.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import { floatingLayerOpen } from '../../ui/kit/layers';
  import Segmented from '../../ui/kit/Segmented.svelte';
  import { type ClientVariant, DARK_TIP, IMAGES_TIP } from '../clients';
  import { Drawing } from '../drawing.svelte';
  import { onPicturesOff, picturesOff, setPicturesOff } from '../pictures';
  import { previewHtml } from '../source';
  import Engine from './Engine.svelte';
  import Grid from './Grid.svelte';
  import One from './One.svelte';

  type Props = {
    editor: Editor;
    start: { layout: 'one' | 'grid'; variant: ClientVariant };
    /** Show this one over the canvas. */
    oncanvas?: (id: string) => void;
    onclose: () => void;
    onHome?: () => void;
    onMenu?: (anchor: HTMLElement) => void;
  };
  let { editor, start, oncanvas, onclose, onHome, onMenu }: Props = $props();

  let compiled: Promise<string> | undefined;
  const html = () => (compiled ??= previewHtml(editor).then((h) => h || ''));
  const drawing = untrack(() => new Drawing(editor, start.variant, html));
  let layout = $state(untrack(() => start.layout));
  let dark = $state(untrack(() => isDarkPreview(editor)));
  let noPictures = $state(picturesOff());

  $effect(() => {
    const lit = () => {
      dark = isDarkPreview(editor);
      noPictures = picturesOff();
      if (layout === 'one') void drawing.draw();
    };
    editor.on(evDarkChange, lit);
    const offPictures = onPicturesOff(lit);
    return () => (editor.off(evDarkChange, lit), offPictures());
  });
  onDestroy(() => drawing.destroy());

  function onkeydowncapture(e: KeyboardEvent) {
    if (e.key !== 'Escape' || floatingLayerOpen() || document.querySelector('[data-palette]')) return;
    e.stopPropagation();
    onclose();
  }
  const open = (variant: ClientVariant) => {
    drawing.show(variant);
    layout = 'one';
  };
</script>

<svelte:document {onkeydowncapture} />

<div class="ui fixed inset-0 z-[900] grid grid-rows-[auto_minmax(0,1fr)] bg-canvas" role="dialog" tabindex="-1" aria-label="Inbox previews" data-inbox-page>
  <AppHeader title="Inboxes" icon="desktop" {onHome} {onMenu} onClose={onclose} centerFit tabless>
    {#snippet center()}
      <Segmented
        label="Layout"
        options={[
          { value: 'one', label: 'One', title: 'One inbox at a time, with what it changed' },
          { value: 'grid', label: 'All', title: 'Every inbox side by side' },
        ]}
        value={layout}
        onchange={(v) => (layout = v)} />
    {/snippet}
    {#snippet actions()}
      {#if layout === 'one' && drawing.isOutlook}
        <Engine engine={drawing.engine} worker={drawing.worker} onpick={(e) => drawing.pick(e) && void drawing.draw()} onrefresh={() => void drawing.draw(true)} />
      {/if}
      <IconButton icon="moon" label={DARK_TIP} aria-pressed={dark} onclick={() => setDarkPreview(editor, !dark)} data-act="dark" />
      <IconButton icon="tImage" label={IMAGES_TIP} aria-pressed={noPictures} onclick={() => setPicturesOff(!noPictures)} data-act="images" />
      {#if layout === 'one' && oncanvas}<Button size="sm" icon="eye" title="Show this inbox over the canvas, redrawn as you edit" onclick={() => (onclose(), oncanvas(drawing.variant.id))} data-act="canvas">On canvas</Button>{/if}
    {/snippet}
  </AppHeader>
  <div class="min-h-0">
    {#if layout === 'one'}
      <One {editor} {drawing} />
    {:else}
      {#key `${dark}${noPictures}`}<Grid {editor} {html} onopen={open} />{/key}
    {/if}
  </div>
</div>
