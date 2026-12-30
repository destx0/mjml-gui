<!-- One inbox at a time: the inboxes, the email as the chosen one draws it, and what it changed. -->
<script lang="ts">
  import type { Editor } from 'grapesjs';
  import { onMount } from 'svelte';
  import { cmdSettings } from '../../core/contracts';
  import { CLIENT_VARIANTS, type ClientVariant } from '../clients';
  import type { Drawing } from '../drawing.svelte';
  import { arrange } from '../emulators';
  import Clients from './Clients.svelte';
  import Findings from './Findings.svelte';
  import Sheet from './Sheet.svelte';
  import Status from './Status.svelte';

  let { editor, drawing }: { editor: Editor; drawing: Drawing } = $props();

  let list: HTMLElement;
  // Not an effect: drawing changes what it reads, and would start it again.
  onMount(() => {
    void drawing.draw();
    list.querySelector<HTMLElement>('[data-id][aria-checked="true"]')?.focus();
  });
  function show(variant: ClientVariant) {
    drawing.show(variant);
    void drawing.draw();
  }
  function onkeydown(e: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = arrange(CLIENT_VARIANTS);
    const next = all[(Math.max(0, all.findIndex((v) => v.id === drawing.variant.id)) + step + all.length) % all.length];
    show(next);
    requestAnimationFrame(() => list.querySelector<HTMLElement>(`[data-id="${next.id}"]`)?.focus());
  }
</script>

<div class="flex h-full">
  <div bind:this={list} class="w-50 flex-none overflow-auto border-r border-line bg-chrome px-1.5 py-2" role="radiogroup" tabindex="-1" aria-label="Inboxes" {onkeydown}>
    <Clients current={drawing.variant.id} onpick={show} />
  </div>
  <Sheet {drawing} onmodel={() => drawing.pick('model') && void drawing.draw()} onsetup={() => void editor.runCommand(cmdSettings, { section: 'emulators', setting: 'outlookWorker' })} />
  <aside class="w-62 flex-none overflow-auto border-l border-line bg-chrome p-3 pb-6" aria-label="What it changed" data-side>
    <h3 class="text-xs font-semibold">{drawing.variant.name}</h3>
    <p class="mt-0.5 mb-2.5 text-2xs text-fg-3 tabular-nums">{drawing.meta}</p>
    <div class="mb-2.5" aria-live="polite"><Status line={{ ...drawing.line, title: drawing.line.title.replace(/ are in the Design panel \(nothing selected\)\./, ' are listed below.') }} /></div>
    <!-- A real render models nothing: only the checks of the email are left to say. -->
    {#if drawing.findings && (!drawing.real || drawing.checks.length)}<Findings findings={drawing.findings} checks={drawing.checks} />{/if}
  </aside>
</div>
