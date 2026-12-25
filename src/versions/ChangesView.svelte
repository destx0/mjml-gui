<!--
  What changed since the last version: save them as one, look at the diffs, or
  put files back. The same in a project's code view and in Studio's drawer.
-->
<script lang="ts">
  import { SEP, context, tidy, titled } from '../core/contextMenu';
  import Button from '../ui/kit/Button.svelte';
  import Icon from '../ui/kit/Icon.svelte';
  import IconButton from '../ui/kit/IconButton.svelte';
  import type { UiIconName } from '../icons';
  import type { Versions } from './controller';
  import Missing from './Missing.svelte';
  import { LETTER, LETTER_CLASS, LETTER_TITLE, dirOf, leaf } from './types';

  /** `onhistory`: shows the versions of one file. */
  let { versions, onhistory }: { versions: Versions; onhistory?: (path: string) => void } = $props();
  // The controller stays the same for as long as the view is there.
  // svelte-ignore state_referenced_locally
  const { state: s, actions } = versions;
  const count = $derived(s.changes.length);
  const taken = $derived(s.changes.filter((c) => !s.left.has(c.path)).length);
  const allTitle = $derived(taken === count ? 'Leave every file out of the next version' : 'Put every file in the next version');

  const kindIcon = (path: string): UiIconName =>
    /\.(s[ac]ss|css)$/i.test(path) ? 'palette' : /\.(png|jpe?g|gif|webp|svg|ico|bmp)$/i.test(path) ? 'tImage' : /\.(xml|json)$/i.test(path) ? 'data' : path.startsWith('components/') ? 'component' : /\.vm$|\.html?$|\.mah$/i.test(path) && leaf(path) !== 'derived.vm' ? 'mail' : 'code';

  function onKey(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    void actions.commit();
  }
</script>

<div class="ui flex h-full min-h-0 flex-col overflow-auto text-xs text-fg" data-changes role="group" aria-label="Changes">
  {#if !s.on}
    <Missing missing={s.missing} />
  {:else}
    <div class="flex flex-none flex-col gap-1.5 p-2">
      <textarea
        class="min-h-11 resize-y rounded-md bg-field px-2 py-1.5 outline-none focus:outline-1 focus:outline-primary"
        rows="2"
        placeholder="Describe this version"
        aria-label="Version description"
        title="Ctrl+Enter saves the version"
        bind:value={s.message}
        onkeydown={onKey}></textarea>
      <Button variant="primary" icon="check" class="w-full" disabled={!taken || s.saving} title={taken === count ? 'Save a version with every change below: it stays in the graph' : 'Save a version with the ticked files; the others wait'} onclick={actions.commit}>{s.saving ? 'Saving…' : taken === count || !taken ? 'Save version' : `Save ${taken} of ${count}`}</Button>
    </div>
    {#if !count}
      <p class="px-3 py-1 text-fg-3">No changes since the last version</p>
    {:else}
      <div class="flex h-7 flex-none items-center gap-0.5 pl-3 pr-2">
        {#if count > 1}
          <input
            type="checkbox"
            class="m-0 mr-1.5 size-3 flex-none"
            title={allTitle}
            aria-label={allTitle}
            checked={taken === count}
            indeterminate={taken > 0 && taken < count}
            onchange={() => actions.leaveOut(s.changes.map((c) => c.path), taken === count)} />
        {/if}
        <span class="flex-1 font-semibold text-fg-2" data-count={count}>{count} changed file{count === 1 ? '' : 's'}</span>
        <IconButton size="sm" icon="compare" label="Show all changes" onclick={() => actions.openWorkingDiff()} />
        <IconButton size="sm" icon="undo" label="Discard all changes" onclick={() => actions.discard()} />
      </div>
      <ul class="flex-none list-none px-1.5 pb-2">
        {#each s.changes as c (c.path)}
          <li class="group flex h-6 items-center gap-0.5 rounded-sm pr-2 hover:bg-hover" data-change={c.path} {@attach context(() =>
              tidy([
                titled(leaf(c.path), kindIcon(c.path), c.state),
                { label: 'Show changes', icon: 'compare', run: () => actions.openWorkingDiff(c.path) },
                c.state !== 'added' && onhistory && { label: 'Its versions', icon: 'history', run: () => onhistory(c.path) },
                c.state !== 'deleted' && { label: 'Open the file', icon: 'code', run: () => actions.open(c.path) },
                count > 1 && { label: 'In the next version', checked: !s.left.has(c.path), run: () => actions.leaveOut([c.path], !s.left.has(c.path)) },
                count > 1 && { label: 'Only this one in it', icon: 'check', run: () => (actions.leaveOut(s.changes.map((x) => x.path), true), actions.leaveOut([c.path], false)) },
                { label: 'Copy its path', icon: 'copy', run: () => navigator.clipboard?.writeText(c.path) },
                SEP,
                { label: 'Discard changes…', icon: 'undo', danger: true, run: () => actions.discard([c.path]) },
              ]),
            )}>
            {#if count > 1}
              <input
                type="checkbox"
                class="m-0 ml-1.5 size-3 flex-none"
                title={s.left.has(c.path) ? 'Not in the next version' : 'In the next version'}
                aria-label={`${leaf(c.path)} in the next version`}
                checked={!s.left.has(c.path)}
                onchange={(e) => actions.leaveOut([c.path], !e.currentTarget.checked)} />
            {/if}
            <button type="button" class={['flex h-full min-w-0 flex-1 items-center gap-1.5 pl-1.5 text-left', s.left.has(c.path) && 'opacity-55']} title={`Show changes in ${c.path}`} onclick={() => actions.openWorkingDiff(c.path)}>
              <Icon name={kindIcon(c.path)} size={14} class="text-fg-3" />
              <span class={['truncate-1 flex-none max-w-full', c.state === 'deleted' && 'line-through']}>{leaf(c.path)}</span>
              <span class="truncate-1 min-w-0 text-2xs text-fg-3">{dirOf(c.path)}</span>
            </button>
            <span class="hidden flex-none group-hover:inline-flex group-focus-within:inline-flex">
              {#if c.state !== 'deleted'}<IconButton size="sm" icon="code" class="size-5" label={`Open ${leaf(c.path)}`} onclick={() => actions.open(c.path)} />{/if}
              <IconButton size="sm" icon="undo" class="size-5" label={`Discard changes to ${leaf(c.path)}`} onclick={() => actions.discard([c.path])} />
            </span>
            <span class={['w-3 flex-none text-center font-mono text-2xs font-semibold', LETTER_CLASS[c.state]]} title={`${LETTER_TITLE[c.state]} since the last version`}>{LETTER[c.state]}</span>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
</div>
