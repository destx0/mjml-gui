<!--
  /forensics: a received email (.eml, .msg, or its pasted source) taken apart.
  All of it happens here: the file goes nowhere, and nothing in it is loaded
  from the web until asked for.

    header:  mahMail / Email forensics  file · Clone as .mah · Clone into Studio · ✕
    left:    the report (Summary, Trackers, Sender, Route, Parts, Headers)
    right:   the email, trackers marked
-->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import AppHeader from '../../ui/kit/AppHeader.svelte';
  import Button from '../../ui/kit/Button.svelte';
  import EmptyState from '../../ui/kit/EmptyState.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import Kbd from '../../ui/kit/Kbd.svelte';
  import PaneSplitter from '../../ui/kit/PaneSplitter.svelte';
  import Segmented from '../../ui/kit/Segmented.svelte';
  import Select from '../../ui/kit/Select.svelte';
  import { floatingLayerOpen } from '../../ui/kit/layers';
  import { Bench, TABS, headerSource, looksLikeSource } from '../bench.svelte';
  import type { Report as EmailReport } from '../analyze';
  import { provideForensicsPlace } from '../palette';
  import Preview from './Preview.svelte';
  import Report from './Report.svelte';

  type Props = {
    onClose: () => void;
    onMenu?: (anchor: HTMLElement) => void;
    onHome?: () => void;
    toStudio: (r: EmailReport) => Promise<unknown>;
    toMah: (r: EmailReport) => Promise<unknown>;
    /** Is a project open for the .mah to go to? */
    hasProject: () => boolean;
  };
  let { onClose, onMenu, onHome, toStudio, toMah, hasProject }: Props = $props();

  const bench = new Bench();
  let root = $state<HTMLElement>();
  let input = $state<HTMLInputElement>();
  let over = $state(false);
  let cloning = $state(false);
  let room = $state(typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1280);
  const DEFAULT = 440;
  let wide = $state(DEFAULT);
  const range = $derived<[number, number]>([360, Math.max(360, Math.min(720, room - 360))]);
  const width = $derived(Math.max(range[0], Math.min(range[1], wide)));
  const r = $derived(bench.cur);

  export const addFiles = (files: File[]) => bench.addFiles(files);
  const pick = () => input?.click();
  const say = (text: string, bad = false) => (bench.message = { text, bad });

  async function clone(how: (r: EmailReport) => Promise<unknown>) {
    if (!r || cloning) return;
    cloning = true;
    try {
      await how(r);
    } catch (err) {
      say(err instanceof Error ? err.message : 'Couldn’t clone it', true);
    } finally {
      cloning = false;
    }
  }
  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      say(`${what} copied`);
    } catch {
      say('The browser didn’t allow copying', true);
    }
  }
  const copyHeaders = () => r && copy(headerSource(r), 'Headers');
  async function paste() {
    try {
      const text = await navigator.clipboard.readText();
      if (looksLikeSource(text)) await bench.addSource(text);
      else say('What you copied isn’t an email’s source. In Gmail: ⋮ → Show original → Copy to clipboard.', true);
    } catch {
      say('Press Ctrl+V to paste it', true);
    }
  }

  const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
  function onKey(ev: KeyboardEvent) {
    if (ev.key === 'Escape' && !floatingLayerOpen()) {
      if (typing(ev.target) && (ev.target as HTMLInputElement).value) return;
      ev.preventDefault();
      ev.stopPropagation();
      onClose();
      return;
    }
    if (!root?.contains(ev.target as Node) && !/^F\d/.test(ev.key) && !floatingLayerOpen()) ev.stopPropagation();
  }
  function onPaste(ev: ClipboardEvent) {
    const files = Array.from(ev.clipboardData?.files || []);
    const text = ev.clipboardData?.getData('text/plain') || '';
    if (typing(ev.target) || (!files.length && !looksLikeSource(text))) return;
    ev.preventDefault();
    ev.stopPropagation();
    void (files.length ? addFiles(files) : bench.addSource(text));
  }
  const hasFiles = (ev: DragEvent) => Array.from(ev.dataTransfer?.types || []).includes('Files');
  let timer = 0;
  function onOver(ev: DragEvent) {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy';
    over = true;
    clearTimeout(timer);
    timer = window.setTimeout(() => (over = false), 250);
  }
  function onDrop(ev: DragEvent) {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    ev.stopPropagation();
    over = false;
    void addFiles(Array.from(ev.dataTransfer?.files || []));
  }

  const off = provideForensicsPlace(bench, {
    pick,
    paste,
    studio: () => clone(toStudio),
    mah: () => clone(toMah),
    hasProject: () => hasProject(),
    headers: copyHeaders,
    html: () => r && copy(r.mail.html, 'HTML'),
    close: () => onClose(),
  });
  onDestroy(() => {
    off();
    clearTimeout(timer);
  });
  const mod = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
</script>

<svelte:document onkeydowncapture={onKey} onpastecapture={onPaste} />
<svelte:window bind:innerWidth={room} ondragenter={onOver} ondragover={onOver} ondropcapture={onDrop} />

<div
  bind:this={root}
  class="ui page-overlay {over ? 'outline-2 -outline-offset-2 outline-primary' : ''}"
  data-page="forensics"
  role="dialog"
  aria-label="Email forensics"
  aria-busy={bench.busy}
  tabindex="-1"
  onkeydown={(e) => e.stopPropagation()}>
  <AppHeader title="Email forensics" icon="inspect" {onHome} {onMenu} {onClose}>
    {#snippet crumb()}
      {#if r}
        {#if bench.reports.length > 1}
          <Select label="Email" class="max-w-55" value={String(bench.at)} options={bench.reports.map((x, i) => ({ value: String(i), label: x.file }))} onchange={(v) => bench.select(Number(v))} />
        {:else}<span class="truncate-1 max-w-55 text-fg-2" title={r.file}>{r.file}</span>{/if}
        <IconButton size="sm" icon="upload" label="Open another email" onclick={pick} />
      {/if}
    {/snippet}
    {#snippet actions()}
      {#if r?.mail.html}
        <Button variant="ghost" icon="code" disabled={cloning || !hasProject()} title={hasProject() ? 'A new email in the open project, without the trackers' : 'Open a project first: the .mah file goes there'} data-clone="mah" onclick={() => clone(toMah)}><span class="max-[900px]:sr-only">Clone as .mah</span></Button>
        <Button variant="primary" icon="studio" disabled={cloning} title="Its HTML and images in Studio, without the trackers" data-clone="studio" onclick={() => clone(toStudio)}><span class="max-[640px]:sr-only">Clone into Studio</span></Button>
      {/if}
    {/snippet}
  </AppHeader>

  {#if r}
    <div class="flex min-h-0">
      <aside class="flex min-h-0 flex-none flex-col bg-chrome" style:width="{width}px" aria-label="Report">
        <div class="flex-none border-b border-line-2 p-2"><Segmented size="sm" stretch label="Report" value={bench.tab} options={TABS} onchange={(v) => (bench.tab = v)} /></div>
        {#if bench.message}
          <div class="flex flex-none items-start gap-2 border-b border-line-2 px-4 py-2 text-xs" aria-live="polite" data-message><span class={['min-w-0 flex-1 break-words', bench.message.bad ? 'text-danger' : 'text-fg-2']}>{bench.message.text}</span><IconButton size="sm" icon="close" label="Dismiss" onclick={() => (bench.message = null)} /></div>
        {/if}
        <Report {bench} report={r} onCopyHeaders={copyHeaders} />
      </aside>
      <PaneSplitter label="Resize the report" value={width} {range} onmove={(from, by) => (wide = from + by)} ondone={(reset) => reset && (wide = DEFAULT)} />
      <Preview {bench} report={r} />
    </div>
  {:else}
    <section class="grid place-items-center bg-ground">
      <EmptyState scene="detective" title="Drop an email to take it apart" text="A .eml or .msg file: who sent it, how it was built, what it tracks. It stays on this computer.">
        <Button variant="primary" icon="plus" onclick={pick}>Choose files</Button>
        <span class="text-2xs text-fg-2">or paste its source with <Kbd>{mod}</Kbd> <Kbd>V</Kbd></span>
        {#if bench.message}<p class={['w-full', bench.message.bad ? 'text-danger' : 'text-fg-2']} aria-live="polite" data-message>{bench.message.text}</p>{/if}
      </EmptyState>
    </section>
  {/if}

  <input
    bind:this={input}
    type="file"
    accept=".eml,.msg,message/rfc822,application/vnd.ms-outlook"
    multiple
    hidden
    onchange={(e) => {
      void addFiles(Array.from(e.currentTarget.files || []));
      e.currentTarget.value = '';
    }} />
</div>
