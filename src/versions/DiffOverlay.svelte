<!-- Changed files as diffs (Monaco's diff editor, loaded with the first one), or an email drawn before and after. -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { lazy } from '../core/lazy';
  import Button from '../ui/kit/Button.svelte';
  import IconButton from '../ui/kit/IconButton.svelte';
  import Segmented from '../ui/kit/Segmented.svelte';
  import { type DiffStyleMode, readDiffStyle, storeDiffStyle } from './diffStyle';
  import type { DiffHandle } from './diffView';
  import PageRail from '../ui/kit/PageRail.svelte';
  import FileList from './FileList.svelte';
  import Overlay from './Overlay.svelte';
  import type { DiffView, Side } from './types';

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

  /** Both branches changed these: ours is kept until theirs is picked. */
  const { choice } = untrack(() => view);
  const picks = $state<Record<string, Side>>(untrack(() => Object.fromEntries(choice ? view.diffs.map((d) => [d.path, 'ours' as Side]) : [])));
  const files = $derived(choice ? view.diffs.map((d) => ({ path: d.path, note: choice[picks[d.path]] })) : view.diffs);
  const sideTitle = (side: Side) => (file && file[side === 'ours' ? 'before' : 'after'] == null && !file.binary ? `Not in “${choice![side]}”: the file goes` : `${side === 'ours' ? 'Left' : 'Right'}: as it is in “${choice![side]}”`);
  const finish = () => {
    choice?.done({ ...picks });
    close();
  };

  /** Text to compare: not a binary file, nor one that is the same on both sides (renamed). */
  const note = $derived(!file ? '' : file.binary ? 'A binary file: there is no text to compare' : file.before === file.after ? 'The text is the same' : '');

  /** A new or deleted file: nothing to put beside it. */
  const oneSided = $derived(!!file && (file.before == null || file.after == null));

  let diff = $state.raw<DiffHandle | null>(null);
  const mountDiff = (host: HTMLElement) => {
    const shown = file;
    // Split or Unified changes in the diff that is there.
    const diffStyle = untrack(() => layout);
    let gone = false;
    let handle: DiffHandle | null = null;
    if (shown)
      loadDiffView()
        .then((lib) => (gone ? null : lib.createDiff(host, { path: shown.path, before: shown.before, after: shown.after, diffStyle })))
        .then((made) => {
          if (gone) return made?.destroy();
          diff = handle = made;
          handle?.setDiffStyle(layout);
        })
        .catch(() => gone || (host.textContent = 'The diff view didn’t load. Reload the page and try again.'));
    return () => {
      gone = true;
      diff = null;
      handle?.destroy();
      host.replaceChildren();
    };
  };
  const pickLayout = (next: DiffStyleMode) => {
    layout = next;
    storeDiffStyle(next);
    diff?.setDiffStyle(next);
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
    {#if file && !drawn && !note && !oneSided}
      <div class="flex">
        <IconButton size="sm" icon="chevron" label="Previous change (Shift+F7)" class="rotate-180" disabled={!diff} onclick={() => diff?.go('previous')} />
        <IconButton size="sm" icon="chevron" label="Next change (F7)" disabled={!diff} onclick={() => diff?.go('next')} />
      </div>
      <Segmented size="sm" label="Diff layout" value={layout} options={[{ value: 'split', label: 'Split' }, { value: 'unified', label: 'Unified' }]} onchange={pickLayout} />
    {/if}
    {#if choice && file}
      <Segmented size="sm" label="Which one is kept" value={picks[file.path]} options={[{ value: 'ours', label: `Keep “${choice.ours}”`, title: sideTitle('ours') }, { value: 'theirs', label: `Take “${choice.theirs}”`, title: sideTitle('theirs') }]} onchange={(v) => (picks[file.path] = v)} />
      <Button size="sm" variant="primary" onclick={finish}>{choice.label}</Button>
    {/if}
    {#if view.action && view.diffs.length}
      <Button size="sm" variant={view.action.primary ? 'primary' : 'secondary'} onclick={() => view.action?.run(close)}>{view.action.label}</Button>
    {/if}
  {/snippet}

  {#if !file}
    <p class="flex-1 p-7 text-center text-fg-3">No differences</p>
  {:else}
    {#if view.diffs.length > 1}
      <PageRail label="Changed files" class="flex flex-col gap-1.5 max-[760px]:max-h-40 max-[760px]:w-full max-[760px]:border-r-0 max-[760px]:border-b">
        <p class="px-2 pt-1" data-ds="label">{view.diffs.length} {choice ? 'files changed on both' : 'changed files'}</p>
        <FileList label="Changed files" files={files} active={path} onpick={(p) => (path = p)} />
      </PageRail>
    {/if}
    <div class="min-h-0 min-w-0 flex-1 {drawn ? 'overflow-auto px-4 py-3.5' : 'overflow-hidden'}" data-diff-pane>
      {#key path}
        {#if drawn}
          {#await view.pair(path)}
            <p class="p-7 text-center text-fg-3">Drawing the email…</p>
          {:then pair}
            <div class="grid h-full grid-cols-2 gap-4 max-[760px]:grid-cols-1">{@render frame(pair.before)}{@render frame(pair.after)}</div>
          {:catch err}
            <p class="p-7 text-center text-danger">{err?.message || err}</p>
          {/await}
        {:else if note}
          <p class="p-7 text-center text-fg-3">{note}</p>
        {:else}
          <div class="h-full" {@attach mountDiff}></div>
        {/if}
      {/key}
    </div>
  {/if}
</Overlay>

<style>
  /* Unified: Monaco leaves the old line numbers' side red beside added lines. */
  [data-diff-pane] :global(.monaco-diff-editor:not(.side-by-side) .editor.original .margin-view-zones .gutter-delete) {
    background: none;
  }
</style>
