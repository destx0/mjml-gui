<!--
  The versions as a graph, every branch a line: what each one changed, its
  diffs, a preview, and going back to it. In a project's History tab and code
  view, and in Studio's drawer.
-->
<script lang="ts">
  import { type MenuItem, SEP, context, tidy, titled } from '../core/contextMenu';
  import Button from '../ui/kit/Button.svelte';
  import Icon from '../ui/kit/Icon.svelte';
  import SearchField from '../ui/kit/SearchField.svelte';
  import Segmented from '../ui/kit/Segmented.svelte';
  import type { GraphVersion } from '../workspace/git';
  import { ago } from '../workspace/ui/kit';
  import type { Versions } from './controller';
  import FileList from './FileList.svelte';
  import { GRAPH_COLORS, type GitGraphRow, computeGitGraph, graphWidthFor, renderContinuationRailHtml, renderGraphCellHtml } from './gitGraph';
  import Missing from './Missing.svelte';
  import { leaf } from './types';

  let { versions }: { versions: Versions } = $props();
  // The controller stays the same for as long as the view is there.
  // svelte-ignore state_referenced_locally
  const { state: s, actions, branches } = versions;

  /** One file's versions: what happens here happens to that file. */
  const only = $derived(s.scope === 'file' ? s.path : null);
  const layout = $derived(computeGitGraph(s.commits, { headOid: s.head, hasWorkingChanges: only ? s.changes.some((c) => c.path === only) : s.changes.length > 0 }));
  const railW = $derived(graphWidthFor(layout.laneCount));

  const scopes = $derived([
    { value: 'all' as const, label: 'All', title: 'Versions of every branch' },
    { value: 'one' as const, label: 'Branch', title: 'Only this branch' },
    ...(s.open || only ? [{ value: 'file' as const, label: 'File', title: `Only the versions that changed ${leaf(only ?? s.open!)}` }] : []),
  ]);
  const away = $derived(s.tracking && s.tracking.ahead + s.tracking.behind ? s.tracking : null);

  let query = $state('');
  let branchEl = $state<HTMLElement | null>();
  let listEl = $state<HTMLElement>();
  const words = $derived(query.toLowerCase().split(/\s+/).filter(Boolean));
  const textOf = (v: GraphVersion | null) =>
    (v
      ? [v.message, v.author, v.oid, new Date(v.timestamp).toLocaleString(), ago(v.timestamp), ...v.refs.map((r) => r.name), ...(s.files[v.oid] ?? []).map((d) => d.path)]
      : ['uncommitted changes', ...s.changes.map((c) => c.path)]
    )
      .join(' ')
      .toLowerCase();
  const rows = $derived(words.length ? layout.rows.filter((r) => ((text) => words.every((w) => text.includes(w)))(textOf(r.commit))) : layout.rows);

  const menuFor = (v: GraphVersion | null): MenuItem[] =>
    v
      ? tidy([
          titled(v.message.split('\n')[0].slice(0, 40) || 'Version', 'history', ago(v.timestamp)),
          { label: 'Show what changed', icon: 'compare', run: () => actions.openCommitDiff(v, only ?? undefined) },
          { label: 'Preview the emails', icon: 'eye', run: () => actions.openPreview(v) },
          { label: 'Compare with now', icon: 'compare', run: () => actions.openCompare(v, only ?? undefined) },
          SEP,
          !!(only ?? s.open) && { label: `Put ${leaf((only ?? s.open)!)} back as it was`, icon: 'undo', run: () => actions.restoreFile(v, (only ?? s.open)!) },
          (v.oid !== s.head || s.changes.length > 0) && { label: 'Restore every file…', icon: 'history', run: () => actions.restore(v) },
          SEP,
          { label: 'Copy its description', icon: 'copy', run: () => navigator.clipboard?.writeText(v.message) },
          { label: 'Copy its ID', icon: 'copy', hint: v.oid.slice(0, 7), run: () => navigator.clipboard?.writeText(v.oid) },
        ])
      : [
          titled('Not saved yet', 'compare', `${s.changes.length} changed`),
          { label: 'Save version…', icon: 'history', run: () => actions.saveVersion() },
          { label: 'Show changes', icon: 'compare', run: () => actions.openWorkingDiff() },
          SEP,
          { label: 'Discard all changes…', icon: 'undo', danger: true, run: () => actions.discard() },
        ];

  function onSearchKey(e: KeyboardEvent & { currentTarget: HTMLInputElement }) {
    e.stopPropagation();
    if (e.key === 'Escape') {
      if (query) query = '';
      else e.currentTarget.blur();
    } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      listEl?.querySelector<HTMLElement>('button[aria-expanded]')?.focus();
    }
  }
</script>

{#snippet rail(row: GitGraphRow, only = false)}
  <!-- The markup is this module's own (gitGraph.ts): numbers and colours only. -->
  <span class="flex flex-none flex-col items-start [&_[data-node]]:flex-none [&_[data-rail]]:min-h-0 [&_[data-rail]]:flex-1" style:width={`${railW}px`}>{@html (only ? '' : renderGraphCellHtml(row, layout.laneCount)) + renderContinuationRailHtml(row, layout.laneCount)}</span>
{/snippet}

<div class="ui flex h-full min-h-0 flex-col text-xs text-fg" data-graph role="group" aria-label="Versions">
  {#if !s.on}
    <Missing missing={s.missing} />
  {:else}
    <div class="@container flex flex-none items-center gap-2 pl-1.5 pr-2 pt-2">
      <button
        type="button"
        bind:this={branchEl}
        class="flex h-6 min-w-0 flex-1 items-center gap-1.5 rounded-sm px-1.5 text-left font-semibold hover:bg-hover"
        title={`Branch: ${s.branch}. Switch, create, merge or delete branches${away ? `.\n${away.ahead} not on ${away.name} yet, ${away.behind} only there` : ''}${s.own ? '.\nThis history is mahMail’s own (.mahmail-history): the browser can’t open a .git folder here' : ''}`}
        aria-haspopup="menu"
        data-branch
        onclick={() => branchEl && branches.menu(branchEl)}>
        <Icon name="branch" size={13} class="text-primary" />
        <span class="truncate-1">{s.branch}</span>
        {#if away}<span class="hidden flex-none font-normal text-fg-3 @[270px]:inline">{away.ahead ? `↑${away.ahead}` : ''}{away.behind ? `↓${away.behind}` : ''}</span>{/if}
        <Icon name="chevron" size={11} class="text-fg-3" />
      </button>
      <Segmented size="sm" label="Graph branches" value={s.scope} options={scopes} onchange={(v) => actions.setScope(v)} />
    </div>
    <div class="flex-none px-2 py-2"><SearchField bind:value={query} placeholder={only ? `Versions of ${leaf(only)}` : 'Search versions'} aria-label="Search versions" onkeydown={onSearchKey} /></div>

    <ol bind:this={listEl} class="min-h-0 flex-1 list-none overflow-auto pb-8" aria-label="Versions, newest first">
      {#each rows as row (row.oid)}
        {const v = $derived(row.commit)}
        {const open = $derived(v ? s.selected === v.oid : s.selected === null)}
        <li data-version={v ? v.oid : 'working'} {@attach context(() => menuFor(v))}>
          <button
            type="button"
            class={['flex w-full items-stretch pl-1.5 pr-2.5 text-left', open ? 'bg-active' : 'hover:bg-hover']}
            aria-expanded={open}
            title={v ? `${v.message}\n${v.oid}\n${new Date(v.timestamp).toLocaleString()}` : undefined}
            onclick={() => actions.select(v)}>
            {@render rail(row)}
            <span class="grid min-w-0 flex-1 gap-0.5 py-[7px] pl-1">
              {#if v}
                <span class="flex min-w-0 flex-wrap items-center gap-1">
                  {#each v.refs as r (r.name)}
                    <span
                      class={['inline-flex h-4 max-w-full items-center rounded-sm px-1.5 text-[11px] font-semibold', r.current ? 'text-fg' : 'bg-raised-2 text-fg-2']}
                      style:background={r.current ? `color-mix(in srgb, ${GRAPH_COLORS[row.color % GRAPH_COLORS.length]} 26%, transparent)` : undefined}><span class={['truncate-1', r.remote && 'font-normal']}>{r.name}</span></span>
                  {/each}
                  <span class="line-clamp-2 min-w-0 font-medium [overflow-wrap:anywhere]">{v.message}</span>
                </span>
                <span class="truncate-1 text-2xs text-fg-3"><code>{v.oid.slice(0, 7)}</code> · {v.author} · {ago(v.timestamp)}{v.parents.length > 1 ? ' · merge' : ''}</span>
              {:else}
                <span class="font-medium text-warn">Uncommitted changes</span>
                <span class="text-2xs text-fg-3">{s.changes.length} changed file{s.changes.length === 1 ? '' : 's'}</span>
              {/if}
            </span>
          </button>
          {#if open}
            {const files = $derived(v ? s.files[v.oid] : s.changes)}
            <div class="flex items-stretch pl-1.5 pr-2.5">
              {@render rail(row, true)}
              <div class="grid min-w-0 flex-1 gap-1.5 pb-2.5 pl-1 pt-1">
                {#if files?.length}
                  <FileList label="Changed files" class="max-h-44 overflow-auto" {files} onpick={(path) => (v ? actions.openCommitDiff(v, path) : actions.openWorkingDiff(path))} />
                {:else}
                  <p class="px-1.5 text-fg-3">{files ? 'No file changes' : 'Reading the changes…'}</p>
                {/if}
                <div class="flex flex-wrap gap-1 [&_button]:px-1.5">
                  {#if v}
                    <Button size="sm" title="What this version changed" onclick={() => actions.openCommitDiff(v, only ?? undefined)}>Diff</Button>
                    <Button size="sm" title="The emails as they were" onclick={() => actions.openPreview(v)}>Preview</Button>
                    <Button size="sm" title="This version beside the files as they are now" onclick={() => actions.openCompare(v, only ?? undefined)}>Compare</Button>
                    {#if only}<Button size="sm" title={`Put ${leaf(only)} back as it was; the other files stay`} onclick={() => actions.restoreFile(v, only)}>Restore</Button>
                    {:else if v.oid !== s.head || s.changes.length}<Button size="sm" title="Put these files back, as changes you can save or discard" onclick={() => actions.restore(v)}>Restore</Button>{/if}
                  {:else}
                    <Button size="sm" variant="primary" onclick={actions.saveVersion}>Save…</Button>
                    <Button size="sm" onclick={() => actions.openWorkingDiff()}>Diff</Button>
                    <Button size="sm" variant="ghost" onclick={() => actions.discard()}>Discard</Button>
                  {/if}
                </div>
              </div>
            </div>
          {/if}
        </li>
      {/each}
      {#if !rows.length && s.loaded}
        <li class="px-4 py-3 text-fg-3">{words.length ? `No version with “${query.trim()}”` : only ? `No version with ${leaf(only)} yet` : 'No versions yet: save the first one in Changes'}</li>
      {/if}
    </ol>
  {/if}
</div>
