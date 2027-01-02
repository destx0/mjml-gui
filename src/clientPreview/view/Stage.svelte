<!-- Over the canvas: the email as one inbox draws it, drawn again after each change. -->
<script lang="ts">
  import type { Editor } from 'grapesjs';
  import { onMount } from 'svelte';
  import { cmdClientPreview, cmdSettings } from '../../core/contracts';
  import { evDarkChange } from '../../darkMode';
  import { onPref } from '../../settings/preferences';
  import Button from '../../ui/kit/Button.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import { onPicturesOff } from '../pictures';
  import type { Drawing } from '../drawing.svelte';
  import Engine from './Engine.svelte';
  import Sheet from './Sheet.svelte';
  import Status from './Status.svelte';

  let { editor, drawing, onstep, onleave }: { editor: Editor; drawing: Drawing; onstep: (by: number) => void; onleave: () => void } = $props();

  const EDITED = 700;
  /** A real render is a round trip to a Windows PC: wait for a pause. */
  const EDITED_REAL = 1500;
  const ASK_WORKER = 15e3;

  let timer = 0;
  export function redraw(now = false, fresh = false) {
    clearTimeout(timer);
    timer = window.setTimeout(() => void drawing.draw(fresh), now ? 0 : drawing.mode ? EDITED_REAL : EDITED);
  }
  const pick = (engine: Parameters<Drawing['pick']>[0]) => drawing.pick(engine) && redraw(true);

  onMount(() => {
    const edited = () => redraw();
    const lit = () => redraw(true);
    editor.on('update', edited);
    editor.on(evDarkChange, lit);
    const offStyle = onPref(['placeholderStyle'], edited);
    const offPictures = onPicturesOff(lit);
    const ask = setInterval(() => drawing.mode && void drawing.askWorker(), ASK_WORKER);
    redraw(true);
    return () => {
      clearTimeout(timer);
      clearInterval(ask);
      offStyle();
      offPictures();
      editor.off('update', edited);
      editor.off(evDarkChange, lit);
    };
  });

  function onkeydown(e: KeyboardEvent) {
    if (e.defaultPrevented || (e.target as HTMLElement)?.closest?.('input, textarea, [contenteditable="true"], .monaco-editor') || document.querySelector('[data-inbox-page]')) return;
    if (e.key === 'Escape') onleave();
    else if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      onstep(e.key === 'ArrowRight' ? 1 : -1);
    }
  }
  const full = (layout: 'one' | 'grid') => editor.runCommand(cmdClientPreview, { layout, id: drawing.variant.id });
</script>

<svelte:document {onkeydown} />

<div class="mjcp-stage ui @container absolute inset-0 z-[7] flex flex-col bg-canvas text-2xs" role="region" aria-label="{drawing.variant.name} preview" aria-busy={drawing.busy || undefined}>
  <div class="flex h-9.5 flex-none items-center gap-2.5 border-b border-line bg-chrome pr-2 pl-3.5 @max-[520px]:gap-1.5" data-bar>
    <span class="min-w-0 truncate-1 font-semibold" data-name>{drawing.variant.name}</span>
    <span class="whitespace-nowrap text-fg-3 tabular-nums @max-[520px]:hidden" data-meta>{drawing.meta}</span>
    <div class="flex min-w-0 flex-1" aria-live="polite"><Status line={drawing.line} /></div>
    {#if drawing.isOutlook}<Engine engine={drawing.engine} worker={drawing.worker} onpick={pick} onrefresh={() => redraw(true, true)} />{/if}
    <IconButton size="sm" icon="fullscreen" label="Open this inbox full screen" onclick={() => full('one')} data-act="full" />
    <IconButton size="sm" icon="grid" label="Compare every inbox side by side" onclick={() => full('grid')} data-act="grid" />
    <Button size="sm" icon="close" title="Back to the editable canvas (Esc)" onclick={onleave} data-act="edit"><span class="@max-[520px]:hidden">Edit</span></Button>
  </div>
  <Sheet {drawing} onmodel={() => pick('model')} onsetup={() => void editor.runCommand(cmdSettings, { section: 'emulators', setting: 'outlookWorker' })} />
</div>
