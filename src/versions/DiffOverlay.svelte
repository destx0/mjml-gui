<!-- Changed files as diffs (@pierre/diffs, loaded with the first one), or an email drawn before and after. -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { lazy } from '../core/lazy';
  import Button from '../ui/kit/Button.svelte';
  import Segmented from '../ui/kit/Segmented.svelte';
  import { type DiffStyleMode, readDiffStyle, storeDiffStyle } from './diffStyle';
  import FileList from './FileList.svelte';
  import Overlay from './Overlay.svelte';
  import type { DiffView } from './types';

  type Props = { view: DiffView; close: () => void };
  let { view, close }: Props = $props();

  const loadDiffView = lazy(() => import('./diffView'));

  const first = () => (view.diffs.some((d) => d.path === view.path) ? view.path! : view.diffs[0]?.path ?? '');
  let path = $state(first());
  let layout = $state<DiffStyleMode>(readDiffStyle());
  let visual = $state(false);
  const file = $derived(view.diffs.find((d) => d.path === path) ?? null);
  const canDraw = $derived(!!file && view.isVisual(file.path));
  const drawn = $derived(visual && canDraw);

  const mountDiff = (host: HTMLElement) => {
    const shown = file;
    // Split or Unified changes in the diff that is there.
    const style = untrack(() => layout);
    let gone = false;
    let handle: { setDiffStyle: (s: DiffStyleMode) => void; cleanUp: () => void } | null = null;
    if (shown)
      void loadDiffView()
        .catch(() => null)
        .then((lib) => {
          if (gone) return;
          if (!lib) return void (host.textContent = 'The diff view didn’t load. Reload the page and try again.');
          handle = lib.mountPierreDiff(host, { path: shown.path, before: shown.before, after: shown.after, binary: shown.binary, diffStyle: style });
          setLayout = handle.setDiffStyle;
        });
    return () => {
      gone = true;
      setLayout = null;
      handle?.cleanUp();
      host.replaceChildren();
    };
  };
  let setLayout: ((s: DiffStyleMode) => void) | null = null;
  const pickLayout = (next: DiffStyleMode) => {
    layout = next;
    storeDiffStyle(next);
    setLayout?.(next);
  };
</script>

{#snippet frame(side: { label: string; html: string | null })}
  <figure class="flex min-h-0 min-w-0 flex-col">
    <figcaption class="truncate-1 pb-2 font-medium text-fg-2">{side.label}</figcaption>
    {#if side.html}
      <iframe class="min-h-0 flex-1 rounded-sm border-0 bg-white" title={side.label} sandbox="allow-same-origin" srcdoc={side.html}></iframe>
    {:else}
      <p class="p-7 text-center text-fg-3">Not in this version</p>
    {/if}
  </figure>
{/snippet}

<Overlay title={view.title} sub={view.sub} {close}>
  {#snippet tools()}
    {#if canDraw}
      <Segmented size="sm" label="Show" value={visual ? 'visual' : 'code'} options={[{ value: 'code', label: 'Code' }, { value: 'visual', label: 'Email', title: 'The email drawn before and after' }]} onchange={(v) => (visual = v === 'visual')} />
    {/if}
    {#if file && !drawn}
      <Segmented size="sm" label="Diff layout" value={layout} options={[{ value: 'split', label: 'Split' }, { value: 'unified', label: 'Unified' }]} onchange={pickLayout} />
    {/if}
    {#if view.action && view.diffs.length}
      <Button size="sm" variant={view.action.primary ? 'primary' : 'secondary'} onclick={() => view.action?.run(close)}>{view.action.label}</Button>
    {/if}
  {/snippet}

  {#if !file}
    <p class="flex-1 p-7 text-center text-fg-3">No differences</p>
  {:else}
    {#if view.diffs.length > 1}
      <aside class="flex w-60 flex-none flex-col gap-1.5 overflow-auto border-r border-line bg-chrome px-2 py-2.5 max-[760px]:max-h-40 max-[760px]:w-auto max-[760px]:border-r-0 max-[760px]:border-b" aria-label="Changed files">
        <p class="px-1.5 text-fg-3">{view.diffs.length} changed files</p>
        <FileList label="Changed files" files={view.diffs} active={path} onpick={(p) => (path = p)} />
      </aside>
    {/if}
    <div class="min-h-0 min-w-0 flex-1 overflow-auto px-4 py-3.5" data-diff-pane>
      {#key path}
        {#if drawn}
          {#await view.pair(path)}
            <p class="p-7 text-center text-fg-3">Drawing the email…</p>
          {:then pair}
            <div class="grid h-full grid-cols-2 gap-4 max-[760px]:grid-cols-1">{@render frame(pair.before)}{@render frame(pair.after)}</div>
          {:catch err}
            <p class="p-7 text-center text-danger">{err?.message || err}</p>
          {/await}
        {:else}
          <div class="overflow-hidden rounded-md" {@attach mountDiff}></div>
        {/if}
      {/key}
    </div>
  {/if}
</Overlay>
