<!--
  /final-touch: one email, finished.

    header:  mahMail / Final Touch  file   …   Download · Send · ✕
    left:    the input; beside it the output, each as code or as the email
    right:   the tools, what each did beside it

  The two codes are Studio's Split (codePane.ts). Sending is a window of its own.
-->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import { createCodePane } from '../../codeEditor/codePane';
  import { kb } from '../../core/dom';
  import { downloadFile } from '../../exportFiles';
  import { isImageFile } from '../../htmlTools/imageLibrary';
  import { isHtmlFile } from '../../htmlTools/store';
  import { StudioSend } from '../../htmlTools/studio/send.svelte';
  import SendDialog from '../../htmlTools/studio/view/SendDialog.svelte';
  import ToolRows from '../../htmlTools/studio/view/ToolRows.svelte';
  import { ensureStudioCss } from '../../htmlTools/studioCss';
  import { appPreferences } from '../../settings/preferences';
  import AppHeader from '../../ui/kit/AppHeader.svelte';
  import Button from '../../ui/kit/Button.svelte';
  import EmptyState from '../../ui/kit/EmptyState.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import Kbd from '../../ui/kit/Kbd.svelte';
  import Segmented from '../../ui/kit/Segmented.svelte';
  import { floatingLayerOpen } from '../../ui/kit/layers';
  import { toast, undoToast } from '../../workspace/ui/kit';
  import type { Bench, Email, Look, Side } from '../bench.svelte';
  import type { EmailImages } from '../images';
  import { provideFinalPlace } from '../palette';
  import EmailFrame from './EmailFrame.svelte';

  type Props = {
    bench: Bench;
    images: EmailImages;
    onClose: () => void;
    onMenu?: (anchor: HTMLElement) => void;
    onHome?: () => void;
  };
  let { bench, images, onClose, onMenu, onHome }: Props = $props();

  ensureStudioCss();
  let root = $state<HTMLElement>();
  let input = $state<HTMLInputElement>();
  let over = $state(false);
  let copied = $state(false);
  /** Goes up when pictures were added: both emails are drawn again. */
  let drawn = $state(0);
  let wrap = $state(true);
  let closed = false;

  const LOOKS: { value: Look; label: string }[] = [
    { value: 'code', label: 'Code' },
    { value: 'email', label: 'Email' },
  ];
  const size = $derived.by(() => {
    if (!bench.run) return { input: '', output: '', change: '' };
    const last = bench.run.bytes;
    const first = bench.run.steps[0]?.before ?? last;
    const pct = first ? Math.round((last / first - 1) * 100) : 0;
    return { input: kb(first), output: kb(last), change: pct ? `${pct < 0 ? '−' : '+'}${Math.abs(pct)}%` : '' };
  });
  const shown = (html: string) => (void drawn, images.shown(html));

  /* ---------- the code ---------- */

  // svelte-ignore state_referenced_locally (the same while the page is open)
  const pane = createCodePane({
    initialMode: 'split',
    initialWrap: true,
    onChange: (text) => bench.edit(text),
    onSave: () => void download(),
  });
  const host = (node: HTMLElement) => {
    node.append(pane.el);
    pane.layout();
  };
  let inPane = '';
  $effect(() => {
    const text = bench.email?.text ?? '';
    // Typed there: it has it.
    if (text !== inPane) pane.setInputValue(text);
    inPane = text;
  });
  $effect(() => pane.setOutputValue(bench.run?.html ?? ''));
  $effect(() => pane.spotlight(bench.places));
  $effect(() => {
    const { places, at } = bench;
    if (!places || at < 0) return;
    // As many in both: they belong together. Else the output follows the input.
    const pairs = places.input.length === places.output.length || !places.input.length;
    pane.reveal({ input: places.input[at], output: pairs || at >= places.input.length ? places.output[at] : undefined });
  });
  const offPrefs = appPreferences.subscribe(() => pane.layout());

  /* ---------- in and out ---------- */

  function put(email: Email) {
    const was = bench.email;
    bench.open(email);
    if (was?.text.trim() && was.text !== email.text) undoToast(`Replaced ${was.name}`, () => bench.open(was));
  }
  export async function addFiles(files: File[]) {
    const html = files.find(isHtmlFile);
    const pictures = files.filter(isImageFile);
    if (pictures.length) {
      await images.add(pictures);
      drawn++;
      toast(pictures.length === 1 ? `Added ${pictures[0].name}` : `Added ${pictures.length} images`, { kind: 'done' });
    }
    if (html) put({ name: html.name, text: await html.text() });
    else if (files.length && !pictures.length) toast('Open an .html or .vm file', { kind: 'error' });
  }
  const pick = () => input?.click();
  const isCode = (text: string) => /<[a-z!][^>]*>/i.test(text);
  async function paste() {
    let text = '';
    try {
      text = await navigator.clipboard.readText();
    } catch {
      return toast('The browser didn’t allow it. Press Ctrl+V to paste.', { kind: 'error' });
    }
    if (isCode(text)) put({ name: '', text });
    else toast('What you copied isn’t HTML', { kind: 'error' });
  }
  const output = async () => {
    const html = await bench.fresh();
    if (html === null && bench.email) toast('The tools didn’t run on this email. Turn one off and try again.', { kind: 'error' });
    return html;
  };
  async function copy() {
    const html = await output();
    if (html === null) return;
    try {
      await navigator.clipboard.writeText(html);
      copied = true;
      setTimeout(() => (copied = false), 1200);
    } catch {
      toast('The browser didn’t allow copying', { kind: 'error' });
    }
  }
  async function download() {
    const html = await output();
    if (html !== null) downloadFile(html, bench.email!.name, 'text/html');
  }

  /* ---------- sending ---------- */

  const can = $state({ canSend: false, ready: true });
  // svelte-ignore state_referenced_locally (the same while the page is open)
  const send = new StudioSend({
    ui: can,
    isClosed: () => closed,
    getCurrent: () => bench.email,
    previewHtml: () => bench.run?.html ?? '',
    payloadOf: images.payloadOf,
    say: (msg, level) => toast(msg, { kind: level === 'error' ? 'error' : 'done' }),
  });
  const openSend = async () => {
    if ((await output()) !== null) send.open();
  };

  /* ---------- keys and drops ---------- */

  const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"], .monaco-editor');
  function onKey(ev: KeyboardEvent) {
    if (ev.key === 'Escape' && !floatingLayerOpen() && !send.to && !typing(ev.target)) {
      ev.preventDefault();
      ev.stopPropagation();
      onClose();
    }
  }
  function onPaste(ev: ClipboardEvent) {
    const text = ev.clipboardData?.getData('text/plain') || '';
    if (send.to || typing(ev.target) || !isCode(text)) return;
    ev.preventDefault();
    ev.stopPropagation();
    put({ name: '', text });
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

  // svelte-ignore state_referenced_locally (the same while the page is open)
  const off = provideFinalPlace(bench, {
    pick,
    paste,
    copy,
    download,
    send: openSend,
    wrap: { on: () => wrap, flip: () => pane.setWrap((wrap = !wrap)) },
    close: () => onClose(),
  });
  // svelte-ignore state_referenced_locally
  bench.start();
  onDestroy(() => {
    closed = true;
    off();
    offPrefs();
    clearTimeout(timer);
    pane.dispose();
    bench.stop();
  });
  const mod = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
</script>

<svelte:document onkeydowncapture={onKey} onpastecapture={onPaste} />
<svelte:window ondragenter={onOver} ondragover={onOver} ondropcapture={onDrop} />

{#snippet head(side: Side, name: string, detail: string)}
  <div class="flex h-9.5 min-w-0 flex-1 items-center gap-2 pl-3.5 pr-2" data-side={side}>
    <h2 class="font-sans! text-xs font-semibold">{name}</h2>
    <span class="tabular truncate-1 text-2xs text-fg-3">{detail}</span>
    <span class="flex-1"></span>
    <Segmented size="sm" label="{name} as" value={bench.views[side]} options={LOOKS} onchange={(v) => (bench.views[side] = v)} />
    {#if side === 'input'}<Button variant="ghost" size="sm" icon="paste" title="Replace the input with the HTML you copied" onclick={paste}>Paste</Button>
    {:else}<Button variant="ghost" size="sm" icon={copied ? 'check' : 'copy'} title="Copy the output" data-copy onclick={copy}>{copied ? 'Copied' : 'Copy'}</Button>{/if}
  </div>
{/snippet}

<div
  bind:this={root}
  class="ui page-overlay {over ? 'outline-2 -outline-offset-2 outline-primary' : ''}"
  style="--mhw-r-mark: min(2px, var(--ds-r-in))"
  data-page="final"
  role="dialog"
  aria-label="Final Touch"
  tabindex="-1"
  onkeydown={(e) => e.stopPropagation()}>
  <AppHeader title="Final Touch" icon="star" {onHome} {onMenu} {onClose}>
    {#snippet crumb()}
      {#if bench.email}
        <span class="truncate-1 max-w-55 text-fg-2" title={bench.email.name}>{bench.email.name}</span>
        <IconButton size="sm" icon="upload" label="Open another file" onclick={pick} />
      {/if}
    {/snippet}
    {#snippet actions()}
      {#if bench.email}
        <Button variant="ghost" icon="export" title="Save the output as a file" onclick={download}><span class="max-[900px]:sr-only">Download</span></Button>
        <Button variant="ghost" icon="send" title="Send the output as a test" data-open-send onclick={openSend}><span class="max-[900px]:sr-only">Send</span></Button>
      {/if}
    {/snippet}
  </AppHeader>

  {#if bench.email}
    <main class="flex min-h-0 max-[700px]:flex-col">
      <section class="flex min-h-0 min-w-0 flex-1 flex-col" aria-label="Input and output">
        <div class="flex flex-none divide-x divide-line-2 border-b border-line">
          {@render head('input', 'Input', size.input)}
          {@render head('output', 'Output', [size.output, size.change].filter(Boolean).join(', '))}
        </div>
        <div class="codes relative min-h-0 flex-1 overflow-hidden">
          <div class="absolute inset-0 flex" {@attach host}></div>
          {#if bench.views.input === 'email'}<div class="absolute inset-y-0 left-0 w-1/2 bg-ground" data-side="input"><EmailFrame title="The input" html={shown(bench.email.text)} /></div>{/if}
          {#if bench.views.output === 'email'}<div class="absolute inset-y-0 right-0 w-1/2 border-l border-line-2 bg-ground" data-side="output"><EmailFrame title="The output" html={shown(bench.run?.html ?? '')} /></div>{/if}
        </div>
      </section>
      <aside class="w-72 flex-none overflow-y-auto border-l border-line-2 bg-chrome px-3.5 py-2 text-xs max-[900px]:w-60 max-[700px]:max-h-2/5 max-[700px]:w-full max-[700px]:border-l-0 max-[700px]:border-t" aria-label="Tools" data-final-tools>
        {#if bench.failed}<p class="pb-2 text-danger" role="alert">The tools didn’t run on this email. Turn one off and try again.</p>{/if}
        <ToolRows settings={bench.settings} steps={bench.steps} bind:chars={bench.chars} onTool={bench.tool} onChar={bench.char} onpoint={bench.point} onplace={bench.next} />
      </aside>
    </main>
  {:else}
    <section class="grid place-items-center bg-ground">
      <EmptyState scene="studio" title="Drop an email to finish it" text="An .html or .vm file: repaired, cleaned up and ready to copy.">
        <Button variant="primary" icon="plus" onclick={pick}>Choose a file</Button>
        <span class="text-2xs text-fg-2">or paste its HTML with <Kbd>{mod}</Kbd> <Kbd>V</Kbd></span>
      </EmptyState>
    </section>
  {/if}

  {#if send.to}<SendDialog {send} to={send.to} />{/if}

  <input
    bind:this={input}
    type="file"
    accept=".html,.htm,.vm,text/html,image/*"
    multiple
    hidden
    onchange={(e) => {
      void addFiles(Array.from(e.currentTarget.files || []));
      e.currentTarget.value = '';
    }} />
</div>

<style>
  /* The row above both names them. */
  .codes :global(.mhw-out-sub),
  .codes :global(.mhw-editor-box[hidden]) {
    display: none;
  }
</style>
