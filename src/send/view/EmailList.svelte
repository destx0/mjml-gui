<!--
  The emails that can be sent: the open design, the files added, and one
  folder on disk. Tick several to send them together.
-->
<script lang="ts">
  import { SEP, context, tidy, titled } from '../../core/contextMenu';
  import Button from '../../ui/kit/Button.svelte';
  import Icon from '../../ui/kit/Icon.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import { MAX_FOLDER_FILES } from '../folder';
  import type { SendItem } from '../item.svelte';
  import type { Sender } from '../sender.svelte';
  import Tick from './Tick.svelte';

  type Props = { sender: Sender; dropping: boolean; onAdd: () => void; onFolder: () => void };
  let { sender, dropping, onAdd, onFolder }: Props = $props();

  const folder = $derived(sender.folder);
  const inFolder = $derived(sender.inFolder);
  const folderTicks = $derived(inFolder.filter((it) => it.ticked).length);
  const anyTicked = $derived(sender.ticked.length > 0);

  const sentText = (t: number) => {
    const d = new Date(t);
    const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return d.toDateString() === new Date().toDateString() ? `Sent ${time}` : `Sent ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
  };
  const state = (it: SendItem) => (it.error && !it.isDesign ? { text: 'Can’t send', bad: true } : it.sendError ? { text: 'Not sent', bad: true } : it.sentAt ? { text: sentText(it.sentAt), bad: false } : null);
</script>

{#snippet row(item: SendItem)}
  {const title = $derived(item.subjectLine || item.name)}
  {const now = $derived(state(item))}
  <li
    class={['group relative rounded-md', item === sender.selected ? 'bg-active' : 'hover:bg-hover']}
    data-email={item.name}
    data-selected={item === sender.selected || undefined}
    {@attach context(() =>
      tidy([
        titled(title.slice(0, 40), 'mail'),
        { label: 'Show it', icon: 'mail', run: () => sender.select(item) },
        { label: item.ticked ? 'Leave out of this send' : 'Tick to send with others', icon: 'check', run: () => sender.toggle(item) },
        SEP,
        { label: 'Copy its subject', icon: 'copy', run: () => navigator.clipboard?.writeText(item.subjectLine || item.name) },
        item.changed && { label: 'Back to the file’s subject', icon: 'reset', run: () => sender.setSubject(item, undefined) },
        SEP,
        !item.isDesign && item.path === undefined && { label: 'Remove from the list', icon: 'close', danger: true, run: () => sender.removeFile(item) },
      ]),
    )}>
    <button
      type="button"
      class="block w-full py-1.5 pl-8.5 pr-8 text-left"
      aria-current={item === sender.selected}
      title={item.error || item.sendError || title}
      data-pick
      onclick={(e) => (e.shiftKey || e.ctrlKey || e.metaKey ? sender.toggle(item, e.shiftKey) : sender.select(item))}>
      <span class={['truncate-1 block font-medium', item.isDesign ? 'text-primary' : 'text-fg']} data-subject>{title}</span>
      <span class="flex gap-2 text-2xs text-fg-3">
        <span class="truncate-1 min-w-0 flex-1" data-file>{item.name}</span>
        {#if now}<span class={['flex-none', now.bad ? 'text-danger' : 'text-success']}>{now.text}</span>{/if}
      </span>
    </button>
    <button
      type="button"
      role="checkbox"
      aria-checked={item.ticked}
      aria-label={`Send ${title}`}
      title={item.ticked ? 'Leave out of this send' : 'Tick to send with others (Shift for a range)'}
      class={['group/tick absolute left-1.5 top-1.5 grid size-6 place-items-center rounded-sm focus-visible:opacity-100 group-hover:opacity-100', anyTicked || item.path !== undefined ? 'opacity-100' : 'opacity-0']}
      data-tick
      onclick={(e) => sender.toggle(item, e.shiftKey)}>
      <Tick on={item.ticked} />
    </button>
    {#if !item.isDesign && item.path === undefined}
      <IconButton size="sm" icon="close" label={`Remove ${item.name}`} class="absolute right-1.5 top-1.5 size-6 opacity-0 focus-visible:opacity-100 group-hover:opacity-100" data-remove onclick={() => sender.removeFile(item)} />
    {/if}
  </li>
{/snippet}

<aside class={['flex min-h-0 flex-col border-r border-line text-xs max-md:max-h-48 max-md:border-b max-md:border-r-0', dropping && 'bg-primary-soft']} aria-label="Emails" data-emails>
  <div class="min-h-0 flex-1 overflow-auto p-2">
    <ul class="grid list-none grid-cols-1 gap-0.5">
      {@render row(sender.design)}
      {#each sender.library as item (item.id)}{@render row(item)}{/each}
    </ul>
    {#if folder}
      <div class="mt-3 flex h-7 items-center gap-1 pl-1.5 text-fg-2" data-folder={folder.name}>
        {#if inFolder.length}
          {const all = $derived(folderTicks === inFolder.length)}
          <button
            type="button"
            role="checkbox"
            aria-checked={all ? 'true' : folderTicks ? 'mixed' : 'false'}
            aria-label={`Tick every email in ${folder.name}`}
            title={all ? 'Untick the whole folder' : 'Tick the whole folder'}
            class="group/tick grid size-6 flex-none place-items-center"
            data-tick
            onclick={() => sender.tick(inFolder, !all)}>
            <Tick on={all || (folderTicks ? 'mixed' : false)} />
          </button>
        {:else}
          <span class="grid size-6 flex-none place-items-center text-fg-3"><Icon name="folder" size={14} /></span>
        {/if}
        <span class="truncate-1 min-w-0 flex-1 font-semibold" title={folder.handle ? `${folder.name}: read in place, rescanned when you come back to this page` : `${folder.name}: a copy, read once`} data-name>{folder.name}</span>
        {#if folder.state === 'locked'}
          <Button variant="ghost" size="sm" class="text-primary" title="The browser asks again for access after a restart" data-reconnect onclick={() => sender.rescan(true)}>Reconnect</Button>
        {:else}
          <span class="tabular mr-1 flex-none text-fg-3" title={folder.truncated ? `Showing the newest ${MAX_FOLDER_FILES} .eml files` : `${inFolder.length} .eml file${inFolder.length === 1 ? '' : 's'}`} data-count>{folder.state === 'scanning' && !inFolder.length ? '…' : `${inFolder.length}${folder.truncated ? '+' : ''}`}</span>
          {#if folder.handle}
            <IconButton size="sm" icon="reset" label="Look for new and changed files" class={folder.state === 'scanning' ? '[&_svg]:animate-spin' : ''} onclick={() => sender.rescan(true)} />
          {/if}
        {/if}
        <IconButton size="sm" icon="close" label={`Close ${folder.name} (files stay on disk)`} onclick={() => sender.closeFolder()} />
      </div>
      {#if folder.state === 'error'}
        <p class="px-2 py-1 text-danger">{folder.error}</p>
      {:else if folder.state === 'ok' && !inFolder.length}
        <p class="px-2 py-1 text-fg-3">No .eml files in this folder.</p>
      {/if}
      <ul class="grid list-none grid-cols-1 gap-0.5" data-folder-emails>
        {#each inFolder as item (item)}{@render row(item)}{/each}
      </ul>
    {/if}
  </div>

  {#if anyTicked}
    <div class="flex h-8 flex-none items-center gap-0.5 border-t border-line pl-4 pr-2" data-ticked={sender.ticked.length}>
      <span class="flex-1 font-semibold text-fg-2">{sender.ticked.length} selected</span>
      {#if sender.ticked.length < sender.items.length}<Button variant="ghost" size="sm" title="Tick every email" onclick={() => sender.tick(sender.items, true)}>All</Button>{/if}
      <Button variant="ghost" size="sm" title="Untick all, and send just the open email" data-untick onclick={() => sender.tick(sender.items, false)}>Clear</Button>
    </div>
  {/if}
  <div class="grid flex-none grid-cols-2 gap-1.5 p-2">
    <Button icon="upload" title="Choose .eml files, or drop them anywhere here" onclick={onAdd}>Add files</Button>
    <Button icon="folder" title="List every .eml in a folder on this computer, read in place. Or drop a folder here." data-open-folder onclick={onFolder}>Open folder</Button>
  </div>
</aside>
