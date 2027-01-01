<!--
  The review as a mailbox: Pending, To send, Working, Settled. A row is one
  problem, however many screens have it; its button settles it, or takes that back.
-->
<script lang="ts">
  import { context } from '../src/core/contextMenu';
  import Icon from '../src/ui/kit/Icon.svelte';
  import IconButton from '../src/ui/kit/IconButton.svelte';
  import SearchField from '../src/ui/kit/SearchField.svelte';
  import { type Folder, FOLDERS, folderOf, isSmall, whereText } from './logic';
  import type { Prefs } from './prefs';
  import type { Problem, Review } from './types';
  import { TONE, WHO, ago, statusOf } from './words';

  type Props = {
    rv: Review;
    /** Of every folder, in order, as the settings and the template leave them. */
    problems: Problem[];
    folder: Folder;
    onfolder: (f: Folder) => void;
    selected: string | null;
    onselect: (id: string) => void;
    prefs: Prefs;
    act: (action: string, body: object) => Promise<boolean>;
  };
  let { rv, problems, folder, onfolder, selected, onselect, prefs, act }: Props = $props();

  const settled = (p: Problem) => p.state === 'settled';
  const folded = (p: Problem) => isSmall(p, prefs) && folderOf(p) === 'you';
  const count = (f: Folder) => problems.filter((p) => folderOf(p) === f && !folded(p)).length;

  let searching = $state(false);
  let search = $state('');
  const q = $derived(searching ? search.trim().toLowerCase() : '');
  /** A search looks in every folder. */
  const here = $derived(problems.filter((p) => (q ? `${p.title} ${p.names.join(' ')} ${p.note ?? ''}`.toLowerCase().includes(q) : folderOf(p) === folder)));
  const small = $derived(prefs.small === 'hidden' || q ? [] : here.filter(folded));
  const main = $derived(q ? here : here.filter((p) => !folded(p)));
  const groups = $derived.by(() => {
    if (q || folder !== 'you' || rv.round === 1) return [{ title: '', list: main }];
    const of = (title: string, test: (p: Problem) => boolean) => ({ title, list: main.filter(test) });
    return [of('Your agent’s answers', (p) => !!p.verdict), of('Also changed', (p) => !p.verdict && !!p.change), of('New since the fixes', (p) => !p.verdict && !p.change && !!p.broke), of('Not decided yet', (p) => !p.verdict && !p.change && !p.broke)].filter((g) => g.list.length);
  });
  let unfolded = $state<boolean>();
  const open = $derived(unfolded ?? prefs.small === 'open');

  const toggle = (p: Problem) => act(settled(p) ? 'unsettle' : 'settle', { id: p.id });
  const EMPTY: Record<Folder, string> = {
    you: 'Nothing waits for you.',
    queued: 'Nothing to send. Choose Fix on a problem, or click in an email to comment.',
    agent: 'Your agent has nothing to do.',
    settled: 'Nothing settled yet.',
  };
  const focus = (el: HTMLElement) => el.querySelector('input')?.focus();
</script>

{#snippet folders(tabs: boolean)}
  {#each FOLDERS as f (f.id)}
    {const n = $derived(count(f.id))}
    <button
      type="button"
      data-ds="row"
      aria-current={folder === f.id && !q ? 'true' : undefined}
      title={f.title}
      class={['flex h-7 items-center gap-1 text-2xs whitespace-nowrap aria-[current]:font-semibold', tabs ? 'flex-none px-1.5' : 'w-full flex-none px-2.5 text-left', folder !== f.id && 'text-fg-3']}
      onclick={() => ((searching = false), onfolder(f.id))}>
      <span class={[!tabs && 'flex-1']}>{f.label}</span>{#if n}<span class="tabular-nums opacity-70">{n}</span>{/if}
    </button>
  {/each}
{/snippet}

{#snippet row(p: Problem)}
  {const st = $derived(statusOf(p))}
  {const bold = $derived(p.unread && !settled(p))}
  <li
    class={['group relative rounded-md', selected === p.id ? 'bg-active' : 'hover:bg-hover']}
    {@attach context(() => [
      { label: p.title, title: true },
      { label: 'Open', icon: 'eye', run: () => onselect(p.id) },
      ...(['new', 'check'].includes(p.state) ? [{ label: p.verdict || p.change ? 'Send back' : 'Fix', icon: 'send' as const, run: () => act('decide', { id: p.id, decision: 'fix', scope: prefs.scope, sync: prefs.sync, from: { t: p.at[0]?.[0] ?? 0, c: p.at[0]?.[1] ?? 0 } }) }, { label: 'Fine as it is', icon: 'check' as const, run: () => act('decide', { id: p.id, decision: 'fine' }) }] : []),
      { label: settled(p) ? 'Put back in Pending' : 'Settle', icon: settled(p) ? 'undo' : 'check', run: () => toggle(p) },
      { label: p.unread ? 'Mark as read' : 'Mark as unread', icon: 'mail', run: () => act('seen', { id: p.id, unread: !p.unread }) },
    ])}>
    <button type="button" class={['block w-full min-w-0 rounded-md pr-7 pl-2.5 text-left', prefs.rows === 'one' ? 'py-1' : 'py-1.5']} aria-current={selected === p.id ? 'true' : undefined} title={prefs.rows === 'full' ? undefined : `${p.title}\n${whereText(rv, p)}`} onclick={() => onselect(p.id)}>
      {#if prefs.rows === 'full'}<span class="flex gap-2 text-2xs text-fg-3"><span class="flex-1">{WHO[p.who]}</span><span class="tabular-nums">{ago(p.updated)}</span></span>{/if}
      <span class={['block text-xs', prefs.rows === 'full' ? 'line-clamp-2' : 'truncate-1', bold ? 'font-semibold text-fg' : settled(p) ? 'text-fg-3' : 'text-fg-2']}>{p.title}</span>
      {#if prefs.rows !== 'one'}<span class="block truncate-1 text-2xs {TONE[st.tone]}">{st.text}</span>{/if}
      {#if prefs.rows === 'full'}<span class="block truncate-1 text-2xs text-fg-3">{whereText(rv, p)}</span>{/if}
    </button>
    <button
      type="button"
      class="absolute top-1 right-1 grid size-6 place-items-center rounded-md text-fg-3 opacity-0 group-hover:opacity-100 hover:text-fg focus-visible:opacity-100 pointer-coarse:opacity-100"
      title={settled(p) ? 'Put back (E)' : 'Settle (E)'}
      aria-label={settled(p) ? `Put back: ${p.title}` : `Settle: ${p.title}`}
      onclick={() => toggle(p)}><Icon name={settled(p) ? 'undo' : 'check'} size={13} /></button>
  </li>
{/snippet}

<div class="flex min-h-0 flex-1">
  {#if prefs.folders === 'column'}<nav aria-label="Folders" class="flex w-28 flex-none flex-col gap-px border-r border-line p-1.5">{@render folders(false)}</nav>{/if}
  <div class="flex min-w-0 flex-1 flex-col">
    <div class={['flex flex-none items-center px-1.5 pt-1.5', prefs.folders === 'list' && 'items-start']}>
      {#if searching}
        <div class="min-w-0 flex-1" {@attach focus}><SearchField bind:value={search} placeholder="Search every folder" aria-label="Search the problems" onkeydown={(e) => e.key === 'Escape' && (e.stopPropagation(), (searching = false))} /></div>
      {:else if prefs.folders !== 'column'}<nav aria-label="Folders" class={['flex min-w-0 flex-1', prefs.folders === 'list' ? 'flex-col' : 'overflow-x-auto']}>{@render folders(prefs.folders === 'tabs')}</nav>
      {:else}<span class="flex-1"></span>{/if}
      <IconButton size="sm" icon={searching ? 'close' : 'search'} label={searching ? 'Close the search' : 'Search'} onclick={() => ((searching = !searching), (search = ''))} />
    </div>
    <div class="min-h-0 flex-1 overflow-y-auto p-1.5" data-list>
      {#if !here.length}<p class="px-2.5 py-3 text-xs text-fg-3">{q ? 'Nothing found.' : EMPTY[folder]}</p>{/if}
      {#each groups as g, i (g.title)}
        {#if g.title}<h3 class={['px-2.5 pb-0.5 text-2xs text-fg-3', i ? 'pt-3' : 'pt-1']}>{g.title}</h3>{/if}
        <ul class="m-0 flex list-none flex-col gap-px p-0">{#each g.list as p (p.id)}{@render row(p)}{/each}</ul>
      {/each}
      {#if small.length}
        <button type="button" class="mt-2 flex h-7 w-full items-center gap-1 px-2 text-left text-2xs text-fg-3 hover:text-fg" aria-expanded={open} title="Up to {prefs.smallPx} px, and nobody asked for it" onclick={() => (unfolded = !open)}><Icon name={open ? 'chevron' : 'chevronRight'} size={12} />{small.length} small change{small.length === 1 ? '' : 's'}</button>
        {#if open}<ul class="m-0 flex list-none flex-col gap-px p-0">{#each small as p (p.id)}{@render row(p)}{/each}</ul>{/if}
      {/if}
      {#if rv.changesCut && folder === 'you' && !q}<p class="px-2.5 py-2 text-2xs text-fg-3">{rv.changesCut} more changes, on fewer screens, are left out.</p>{/if}
    </div>
  </div>
</div>
