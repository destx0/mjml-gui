<!--
  The review as a mailbox: Pending, To send, Working, Settled. A row is one
  problem, however many screens have it; its button settles it, or takes that back.
  In sections, what waits for the person fills it, and the rest is folded below.
  Three levels: a section, the reviews in it (their name stays on top while one
  scrolls, a click folds it), and their problems, further in.
-->
<script lang="ts">
  import { context } from '../src/core/contextMenu';
  import Icon from '../src/ui/kit/Icon.svelte';
  import IconButton from '../src/ui/kit/IconButton.svelte';
  import SearchField from '../src/ui/kit/SearchField.svelte';
  import { type Folder, FOLDERS, folderOf, isSmall, plural, screensOf, shown, sorted, whereText } from './logic';
  import { change, home, inFolder, isLost, saysOf, stageOf, whoText } from './home.svelte';
  import type { Prefs } from './prefs';
  import type { Brief, Problem, Review } from './types';
  import { TONE, ago, statusOf } from './words';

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
    /** To another review of the group, at one of its problems. */
    onreview: (id: string, problem?: string) => void;
  };
  let { onreview, rv, problems, folder, onfolder, selected, onselect, prefs, act }: Props = $props();

  const settled = (p: Problem) => p.state === 'settled';
  const folded = (p: Problem) => isSmall(p, prefs) && folderOf(p) === 'you';
  /** All open reviews of this project: one group, each with a part of the list. */
  const group = $derived(prefs.group === 'off' ? [] : home.group(rv.id, prefs));
  const many = $derived(group.length > 1);
  const full = $derived(prefs.group === 'all' || prefs.group === 'project');
  const others = $derived(many && full ? group.filter((b) => b.id !== rv.id) : []);
  const sections = $derived(prefs.list === 'sections');
  /** The folder that is above, in full. */
  const top = $derived<Folder>(sections ? 'you' : folder);
  const count = (f: Folder) => problems.filter((p) => folderOf(p) === f && !folded(p)).length + others.reduce((n, b) => n + inFolder(b, f, prefs).length, 0);
  const linesOf = (b: Brief) => (prefs.group === 'names' ? [] : sorted(q ? b.problems.filter((p) => shown(p, prefs) && found(p)) : inFolder(b, top, prefs), prefs.sort));
  /** Of one that isn't open only the first few, until asked. */
  const FEW = 5;
  let whole = $state.raw<string[]>([]);
  let problem = $state('');
  const other = (id: string, action: string, body: object = {}) => change(id, action, body).then(() => (problem = ''), (err: Error) => void (problem = err.message));

  let searching = $state(false);
  let search = $state('');
  const q = $derived(searching ? search.trim().toLowerCase() : '');
  /** A search looks in every folder. */
  const found = (p: Problem) => `${p.title} ${p.names.join(' ')} ${p.note ?? ''}`.toLowerCase().includes(q);
  const here = $derived(problems.filter((p) => (q ? found(p) : folderOf(p) === top)));
  const small = $derived(prefs.small === 'hidden' || q ? [] : here.filter(folded));
  const main = $derived(q ? here : here.filter((p) => !folded(p)));
  const groups = $derived.by(() => {
    if (q || top !== 'you' || rv.round === 1) return [{ title: '', list: main }];
    const of = (title: string, test: (p: Problem) => boolean) => ({ title, list: main.filter(test) });
    return [of('Answered', (p) => !!p.verdict), of('Also changed', (p) => !p.verdict && !!p.change), of('New', (p) => !p.verdict && !p.change && !!p.broke), of('Undecided', (p) => !p.verdict && !p.change && !p.broke)].filter((g) => g.list.length);
  });
  let unfolded = $state<boolean>();
  const open = $derived(unfolded ?? prefs.small === 'open');

  const toggle = (p: Problem, of?: string) => (of ? other(of, settled(p) ? 'unsettle' : 'settle', { id: p.id }) : act(settled(p) ? 'unsettle' : 'settle', { id: p.id }));
  const EMPTY: Record<Folder, string> = {
    you: 'All done.',
    queued: 'Nothing to send.',
    agent: 'Nothing.',
    settled: 'Nothing.',
  };

  /** Below: of every review of the group, in its order. */
  const LOW: Folder[] = ['queued', 'agent', 'settled'];
  type Line = { p: Problem; of?: Brief };
  const low = (f: Folder): Line[] => (many && full ? group : [home.of(rv.id)]).flatMap((b): Line[] => (!b || b.id === rv.id ? problems.filter((p) => folderOf(p) === f).map((p) => ({ p, of: b })) : inFolder(b, f, prefs).map((p) => ({ p, of: b }))));
  const lower = $derived(LOW.map((id) => ({ id, lines: low(id) })).filter((l) => l.lines.length));
  const MOST = 40;

  /** The reviews as the list shows them: while one searches, only where something is found. */
  const parts = $derived(
    group
      .map((b) => ({ b, mine: b.id === rv.id, lines: b.id === rv.id ? [] : linesOf(b), n: b.id === rv.id ? here.length : 0 }))
      .map((g) => ({ ...g, n: g.n || g.lines.length }))
      .filter((g) => !q || g.n),
  );
  const isShut = (b: Brief) => !q && (home.folded.has(b.id) || (b.id !== rv.id && prefs.group === 'names'));
  const canFold = $derived(parts.filter((g) => g.n).map((g) => g.b.id));
  const allShut = $derived(canFold.length > 0 && canFold.every((id) => home.folded.has(id)));
  /** Its problems, or, where it has none here, the review itself. */
  const press = (g: (typeof parts)[number], all: boolean) => {
    if (!g.mine && (prefs.group === 'names' || !g.n)) return onreview(g.b.id);
    home.fold(all ? canFold : [g.b.id], !isShut(g.b));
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
      class={['flex h-7 items-center gap-1 text-2xs whitespace-nowrap aria-[current]:font-semibold', tabs ? 'flex-none px-1' : 'w-full flex-none px-2.5 text-left', folder !== f.id && 'text-fg-3']}
      onclick={() => ((searching = false), onfolder(f.id))}>
      <span class={[!tabs && 'flex-1']}>{f.label}</span>{#if n}<span class="tabular-nums opacity-70">{n}</span>{/if}
    </button>
  {/each}
{/snippet}

<!-- `of`: another review, which it is a problem of. -->
{#snippet row(p: Problem, of?: string)}
  {const st = $derived(statusOf(p))}
  {const bold = $derived(p.unread && !settled(p))}
  {const n = $derived(screensOf(p))}
  <li
    {@attach (el: HTMLElement) => void (!of && selected === p.id && el.scrollIntoView({ block: 'nearest' }))}
    class={['group relative scroll-my-10 rounded-md', !of && selected === p.id ? 'bg-active' : 'hover:bg-hover']}
    {@attach context(() => [
      { label: p.title, title: true },
      { label: 'Open', icon: 'eye', run: () => (of ? onreview(of, p.id) : onselect(p.id)) },
      ...(!of && ['new', 'check'].includes(p.state) ? [{ label: p.verdict || p.change ? 'Send back' : 'Fix', icon: 'send' as const, run: () => act('decide', { id: p.id, decision: 'fix', scope: prefs.scope, sync: prefs.sync, from: { t: p.at[0]?.[0] ?? 0, c: p.at[0]?.[1] ?? 0 } }) }, { label: 'Fine as it is', icon: 'check' as const, run: () => act('decide', { id: p.id, decision: 'fine' }) }] : []),
      { label: settled(p) ? 'Put back in Pending' : 'Settle', icon: settled(p) ? 'undo' : 'check', run: () => toggle(p, of) },
      { label: p.unread ? 'Mark as read' : 'Mark as unread', icon: 'mail', run: () => (of ? other(of, 'seen', { id: p.id, unread: !p.unread }) : act('seen', { id: p.id, unread: !p.unread })) },
    ])}>
    <button type="button" class={['flex w-full min-w-0 items-start rounded-md pr-2 text-left', many ? 'pl-6.5' : 'pl-2', prefs.rows === 'one' ? 'py-1' : 'py-1.5']} aria-current={!of && selected === p.id ? 'true' : undefined} title={[p.title, st.text, of ? plural(n, 'screen') : whereText(rv, p), ago(p.updated, home.now)].filter(Boolean).join('\n')} onclick={() => (of ? onreview(of, p.id) : onselect(p.id))}>
      <span class="min-w-0 flex-1 self-center">
        <span class={['name block', prefs.rows === 'one' ? 'truncate-1' : prefs.rows === 'full' ? 'line-clamp-3' : 'line-clamp-2', !of && selected === p.id ? 'text-fg' : settled(p) ? 'text-fg-3' : bold ? 'text-fg' : 'text-fg-2']}>{p.title}</span>
        <!-- Only what the title, the section and the number don't say. -->
        {#if prefs.rows !== 'one' && st.tone !== 'none' && folderOf(p) === 'you' && !/^\d+ screens?$/.test(st.text)}<span class="block truncate-1 text-2xs {TONE[st.tone]}">{st.text}</span>{/if}
        {#if prefs.rows === 'full' && !of}<span class="block truncate-1 text-2xs text-fg-3">{whereText(rv, p)}</span>{/if}
      </span>
    </button>
    <button
      type="button"
      class={['absolute right-1 grid size-6 place-items-center rounded-md text-fg-3 opacity-0 group-hover:opacity-100 hover:text-fg focus-visible:opacity-100 pointer-coarse:opacity-100', prefs.rows === 'one' ? 'top-1' : 'top-1.5']}
      title={settled(p) ? 'Put back (E)' : 'Settle (E)'}
      aria-label={settled(p) ? `Put back: ${p.title}` : `Settle: ${p.title}`}
      onclick={() => toggle(p, of)}><Icon name={settled(p) ? 'undo' : 'check'} size={13} /></button>
  </li>
{/snippet}

<div class="flex min-h-0 flex-1">
  {#if prefs.list === 'column'}<nav aria-label="Folders" class="flex w-28 flex-none flex-col gap-px border-r border-line p-1.5">{@render folders(false)}</nav>{/if}
  <div class="flex min-w-0 flex-1 flex-col">
    <div class={['flex min-h-10 flex-none gap-0.5 border-b border-line px-1.5', prefs.list === 'list' ? 'items-start py-1.5' : 'items-center']}>
      {#if searching}
        <div class="min-w-0 flex-1" {@attach focus}><SearchField bind:value={search} placeholder="Search" aria-label="Search the problems" onkeydown={(e) => e.key === 'Escape' && (e.stopPropagation(), (searching = false))} /></div>
      {:else if sections}<h2 class="flex flex-1 items-center gap-2 px-2 text-xs font-semibold text-fg" title={FOLDERS[0].title}>{FOLDERS[0].label}<span class="font-normal text-fg-3 tabular-nums">{count('you') || ''}</span></h2>
      {:else if prefs.list !== 'column'}<nav aria-label="Folders" class={['flex min-w-0 flex-1', prefs.list === 'list' ? 'flex-col' : 'overflow-x-auto']}>{@render folders(prefs.list === 'tabs')}</nav>
      {:else}<span class="flex-1"></span>{/if}
      {#if !q && prefs.group !== 'names' && canFold.length > 1}<IconButton size="sm" icon={allShut ? 'chevron' : 'chevronUp'} label={allShut ? 'Unfold all reviews' : 'Fold all reviews'} onclick={() => home.fold(canFold, !allShut)} />{/if}
      <IconButton size="sm" icon={searching ? 'close' : 'search'} label={searching ? 'Close the search' : 'Search'} onclick={() => ((searching = !searching), (search = ''))} />
    </div>
    <div class="min-h-0 flex-1 overflow-y-auto" data-list>
      {#if problem}<p class="px-3.5 py-1.5 text-2xs text-danger" role="alert">{problem}</p>{/if}
      {#if many}
        {#each parts as g (g.b.id)}
          {const b = $derived(g.b)}
          {const closed = $derived(isShut(b))}
          {const st = $derived(saysOf(b, prefs, home.now))}
          {const pending = $derived(g.mine && !q ? main.length : g.lines.length || (prefs.group === 'names' ? inFolder(b, top, prefs).length : g.n))}
          <section class="border-line not-first:border-t" aria-label={b.title}>
            <h3
              class="sticky top-0 z-1 bg-chrome px-1.5 py-1"
              {@attach context(() => [
                { label: b.title, title: true },
                ...(g.mine ? [] : [{ label: 'Open', icon: 'eye' as const, run: () => onreview(b.id) }]),
                ...(g.n && prefs.group !== 'names' ? [{ label: closed ? 'Unfold' : 'Fold', run: () => home.fold([b.id], !closed) }, { label: 'Fold the others', run: () => (home.fold(canFold.filter((id) => id !== b.id), true), home.fold([b.id], false)) }] : []),
              ])}>
              <button
                type="button"
                aria-current={g.mine ? 'true' : undefined}
                aria-expanded={g.n ? !closed : undefined}
                class="flex h-7 w-full min-w-0 items-center gap-1.5 rounded-md pr-2 pl-1 text-left text-xs hover:bg-hover"
                title={[b.title, st.text, whoText(b), b.templates.join(', '), g.n > 0 && prefs.group !== 'names' && 'Shift+click folds all'].filter(Boolean).join('\n')}
                onclick={(e) => press(g, e.shiftKey)}>
                <span class="grid w-3.5 flex-none place-items-center">{#if g.n}<Icon name={closed ? 'chevronRight' : 'chevron'} size={12} />{/if}</span>
                <span class="truncate-1 flex-1 font-semibold text-fg">{b.title}</span>
                {#if pending}<span class="flex-none text-2xs text-fg-3 tabular-nums">{pending}</span>{:else if stageOf(b) !== 'you'}<span class="flex-none text-2xs {st.tone}">{st.text}</span>{/if}
              </button>
            </h3>
            {#if !closed && g.n}
              <div class="px-1.5 pb-2">
                {#if g.mine}{@render own()}
                {:else}
                  <ul class="m-0 flex list-none flex-col gap-px p-0">{#each whole.includes(b.id) || q || g.n <= FEW + 1 ? g.lines : g.lines.slice(0, FEW) as p (p.id)}{@render row(p, b.id)}{/each}</ul>
                  {#if g.n > FEW + 1 && !q && !whole.includes(b.id)}<button type="button" class="h-7 pl-6.5 text-2xs text-fg-3 hover:text-fg hover:underline" onclick={() => (whole = [...whole, b.id])}>{g.n - FEW} more</button>{/if}
                {/if}
              </div>
            {/if}
          </section>
        {:else}<p class="px-3.5 py-3 text-xs text-fg-3">Nothing found.</p>{/each}
      {:else}<div class="p-1.5">{@render own()}</div>{/if}
    </div>
    {#if sections && !q && lower.length}
      <div class="flex max-h-1/2 flex-none flex-col">
        {#each lower as { id, lines } (id)}
          {const open = $derived(home.sections.has(id))}
          <section class={['flex min-h-9 flex-col border-t border-line', open ? 'shrink' : 'flex-none']} aria-label={FOLDERS.find((x) => x.id === id)!.label}>
            <div class="flex h-9 flex-none items-center px-1.5">{@render bar(id, open, lines.length)}</div>
            {#if open}
              <div class="min-h-0 overflow-y-auto px-1.5 pb-2">
                <ul class="m-0 flex list-none flex-col gap-px p-0">
                  {#each lines.slice(0, MOST) as { p, of }, i (`${of?.id}${p.id}`)}
                    {#if many && of && of.id !== lines[i - 1]?.of?.id}<li class={['truncate-1 pb-0.5 pl-6.5 text-2xs text-fg-3', i && 'mt-1.5 border-t border-line pt-2']}>{of.title}</li>{/if}
                    {@render row(p, of && of.id !== rv.id ? of.id : undefined)}
                  {/each}
                </ul>
                {#if lines.length > MOST}<p class="px-2 py-1 text-2xs text-fg-3">{lines.length - MOST} more: search finds them.</p>{/if}
              </div>
            {/if}
          </section>
        {/each}
      </div>
    {/if}
  </div>
</div>

<!-- The name of a section, which opens and folds it. -->
{#snippet bar(id: Folder, open: boolean, n: number)}
  {const f = $derived(FOLDERS.find((x) => x.id === id)!)}
  <h2 class="min-w-0 flex-1"><button type="button" class="flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-xs font-semibold text-fg hover:bg-hover" aria-expanded={open} title={f.title} onclick={() => home.toggle(id)}>
    {f.label}{#if n}<span class="font-normal text-fg-3 tabular-nums">{n}</span>{/if}<span class="flex-1"></span><Icon name={open ? 'chevron' : 'chevronRight'} size={12} />
  </button></h2>
{/snippet}

<!-- The problems of the review that is open. -->
{#snippet own()}
      {#if !here.length && !many}<p class="px-2.5 py-3 text-xs text-fg-3">{q ? 'Nothing found.' : EMPTY[top]}</p>{/if}
      {#each groups as g, i (g.title)}
        {#if g.title}<h4 class={['pb-0.5 text-2xs text-fg-3', many ? 'pl-6.5' : 'pl-2', i ? 'pt-3' : 'pt-1']}>{g.title}</h4>{/if}
        <ul class="m-0 flex list-none flex-col gap-px p-0">{#each g.list as p (p.id)}{@render row(p)}{/each}</ul>
      {/each}
      {#if small.length}
        <button type="button" class="mt-1 flex h-7 w-full items-center gap-1.5 pl-1 text-left text-2xs text-fg-3 hover:text-fg" aria-expanded={open} title="Up to {prefs.smallPx} px, and nobody asked for it" onclick={() => (unfolded = !open)}><span class="grid w-3.5 place-items-center"><Icon name={open ? 'chevron' : 'chevronRight'} size={12} /></span>{small.length} small change{small.length === 1 ? '' : 's'}</button>
        {#if open}<ul class="m-0 flex list-none flex-col gap-px p-0">{#each small as p (p.id)}{@render row(p)}{/each}</ul>{/if}
      {/if}
      {#if rv.changesCut && top === 'you' && !q}<p class={['py-2 pr-2 text-2xs text-fg-3', many ? 'pl-6.5' : 'pl-2']}>{rv.changesCut} smaller changes left out</p>{/if}
{/snippet}

<style>
  .name {
    font-size: 13px;
    line-height: 18px;
  }
</style>
