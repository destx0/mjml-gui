<!--
  The review as a mailbox: Pending, To send, Working, Settled, Archived. A row is
  one problem, however many screens have it; its button settles it, or takes that
  back. Not read yet: bold. What the person has dealt with is in Pending no more,
  and neither is a review without anything that waits.
  In sections, what waits for the person fills it, and the rest is folded below.
  Three levels: a section, the reviews in it (their name stays on top while one
  scrolls, a click folds it), and their problems, further in.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { context } from '../src/core/contextMenu';
  import Icon from '../src/ui/kit/Icon.svelte';
  import IconButton from '../src/ui/kit/IconButton.svelte';
  import SearchField from '../src/ui/kit/SearchField.svelte';
  import { type Folder, FOLDERS, folderOf, isSmall, plural, screensOf, shown, sorted, whereText } from './logic';
  import { type Low, change, home, inFolder, isLost, isOver, putBack, saysOf, stageOf, whoText } from './home.svelte';
  import type { Prefs } from './prefs';
  import type { Brief, Problem, Review } from './types';
  import SnoozeMenu from './SnoozeMenu.svelte';
  import { type Until, snoozeText, snoozeTimes } from './snooze';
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
    onarchive: (id: string) => void;
  };
  let { onarchive, onreview, rv, problems, folder, onfolder, selected, onselect, prefs, act }: Props = $props();

  const settled = (p: Problem) => p.state === 'settled';
  const folded = (p: Problem) => isSmall(p, prefs) && folderOf(p) === 'you';
  /** All open reviews of this project: one group, each with a part of the list. */
  const group = $derived(prefs.group === 'off' ? [] : home.group(rv.id, prefs));
  const many = $derived(group.length > 0);
  const full = $derived(prefs.group === 'all' || prefs.group === 'project');
  const others = $derived(many && full ? group.filter((b) => b.id !== rv.id) : []);
  const sections = $derived(prefs.list === 'sections');
  /** The folder that is above, in full. */
  const top = $derived<Folder>(sections ? 'you' : folder);
  const count = (f: Folder) => problems.filter((p) => folderOf(p) === f && !folded(p)).length + others.reduce((n, b) => n + inFolder(b, f, prefs).length, 0);
  const linesOf = (b: Brief) => (prefs.group === 'names' ? [] : sorted(q ? b.problems.filter((p) => shown(p, prefs) && found(p)) : inFolder(b, top, prefs).filter((p) => !fresh || p.unread), prefs.sort));
  /** Of one that isn't open only the first few, until asked. */
  const FEW = 5;
  let whole = $state.raw<string[]>([]);
  let problem = $state('');
  const other = (id: string, action: string, body: object = {}) => change(id, action, body).then(() => (problem = ''), (err: Error) => void (problem = err.message));

  /** Only what wasn't read yet, and what is being read. */
  let asked = $state(false);
  const unreadIn = (list: Problem[]) => list.filter((p) => p.unread && folderOf(p) === 'you').length;
  const unread = $derived(unreadIn(problems.filter((p) => !folded(p))) + others.reduce((n, b) => n + unreadIn(inFolder(b, 'you', prefs)), 0));
  const fresh = $derived(asked && top === 'you');

  let searching = $state(false);
  let search = $state('');
  const q = $derived(searching ? search.trim().toLowerCase() : '');
  /** A search looks in every folder. */
  const found = (p: Problem) => `${p.title} ${p.names.join(' ')} ${p.note ?? ''}`.toLowerCase().includes(q);
  const here = $derived(problems.filter((p) => (q ? found(p) : folderOf(p) === top && (!fresh || p.unread || p.id === selected))));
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
  const read = (p: Problem, of?: string) => (of ? other(of, 'seen', { id: p.id, unread: !p.unread }) : act('seen', { id: p.id, unread: !p.unread }));
  /** What the menu of times is about, and where it opens. */
  let later = $state.raw<{ at?: HTMLElement; review?: string; p?: Problem }>();
  let choosing = $state(false);
  const snooze = (at: HTMLElement, review?: string, p?: Problem) => ((later = { at, review, p }), (choosing = true));
  function until(t: Until | null, { review, p } = later!) {
    const [action, body] = [t === null ? 'unsnooze' : 'snooze', { ...(p ? { id: p.id } : { all: true }), until: t }] as const;
    void (review ? other(review, action, body) : act(action, body));
  }
  const times = (review?: string, p?: Problem) => snoozeTimes(Date.now()).map((t) => ({ label: t.label, hint: t.aside, run: () => until(t.until, { review, p }) }));
  const EMPTY: Record<Folder, string> = {
    you: 'All done.',
    queued: 'Nothing to send.',
    agent: 'Nothing.',
    snoozed: 'Nothing.',
    settled: 'Nothing.',
  };

  /** Below: of every review of the group, in its order. */
  const LOW: Folder[] = ['queued', 'agent', 'snoozed', 'settled'];
  type Line = { p: Problem; of?: Brief };
  const low = (f: Folder): Line[] => (many && full ? group.filter((b) => !isOver(b)) : [home.of(rv.id)]).flatMap((b): Line[] => (!b || b.id === rv.id ? problems.filter((p) => folderOf(p) === f).map((p) => ({ p, of: b })) : inFolder(b, f, prefs).map((p) => ({ p, of: b }))));
  const lower = $derived(LOW.map((id) => ({ id, lines: low(id) })).filter((l) => l.lines.length));
  const archived = $derived(prefs.group === 'off' ? [] : home.archived(rv.id, prefs));
  const MOST = 40;

  /** The reviews as the list shows them: while one searches, only where something is found. */
  const parts = $derived(
    group
      .map((b) => ({ b, mine: b.id === rv.id, lines: b.id === rv.id ? [] : linesOf(b), n: b.id === rv.id ? here.length : 0 }))
      .map((g) => ({ ...g, n: g.n || g.lines.length }))
      // Dealt with: it is below. Only one that is being drawn, or has nothing at all, has no other place.
      .filter((g) => g.n || (!q && !fresh && !isOver(g.b) && (g.b.drawing || !(g.mine ? problems : g.b.problems).length || prefs.group === 'names'))),
  );
  const isShut = (b: Brief) => !q && (home.folded.has(b.id) || (b.id !== rv.id && prefs.group === 'names'));
  const canFold = $derived(parts.filter((g) => g.n).map((g) => g.b.id));
  const allShut = $derived(canFold.length > 0 && canFold.every((id) => home.folded.has(id)));
  /** Its problems, or, where it has none here, the review itself. */
  const press = (g: (typeof parts)[number], all: boolean) => {
    if (!g.mine && (prefs.group === 'names' || !g.n)) return onreview(g.b.id);
    home.fold(all ? canFold : [g.b.id], !isShut(g.b));
  };
  /** Something in it can be put off. */
  const waits = (b: Brief) => (b.id === rv.id ? problems : b.problems).some((p) => folderOf(p) === 'you');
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
      ...(p.snoozed ? [{ label: 'Bring back now', icon: 'undo' as const, run: () => (of ? other(of, 'unsnooze', { id: p.id }) : act('unsnooze', { id: p.id })) }] : []),
      ...(['you', 'snoozed'].includes(folderOf(p)) ? [{ label: p.snoozed ? 'Snooze longer' : 'Snooze', icon: 'clock' as const, items: () => times(of, p) }] : []),
      { label: p.unread ? 'Mark as read' : 'Mark as unread', icon: 'mail', run: () => read(p, of) },
    ])}>
    <button type="button" class={['flex w-full min-w-0 items-start rounded-md pr-2 text-left', many ? 'pl-6.5' : 'pl-2', prefs.rows === 'one' ? 'py-1' : 'py-1.5']} aria-current={!of && selected === p.id ? 'true' : undefined} title={[p.title, st.text, snoozeText(p, home.now), of ? plural(n, 'screen') : whereText(rv, p), ago(p.updated, home.now)].filter(Boolean).join('\n')} onclick={() => (of ? onreview(of, p.id) : onselect(p.id))}>
      <span class="min-w-0 flex-1 self-center">
        <span class={['name block', prefs.rows === 'one' ? 'truncate-1' : prefs.rows === 'full' ? 'line-clamp-3' : 'line-clamp-2', !of && selected === p.id ? 'text-fg' : settled(p) ? 'text-fg-3' : bold ? 'text-fg' : 'text-fg-2', bold && 'font-semibold']}>{p.title}</span>
        <!-- Only what the title, the section and the number don't say. -->
        {#if prefs.rows !== 'one' && st.tone !== 'none' && folderOf(p) === 'you' && !/^\d+ screens?$/.test(st.text)}<span class="block truncate-1 text-2xs {TONE[st.tone]}">{st.text}</span>{/if}
        {#if prefs.rows !== 'one' && folderOf(p) === 'snoozed' && typeof p.snoozed === 'number'}<span class="block truncate-1 text-2xs text-fg-3">{snoozeText(p, home.now).replace('Snoozed until', 'Until')}</span>{/if}
        {#if prefs.rows === 'full' && !of}<span class="block truncate-1 text-2xs text-fg-3">{whereText(rv, p)}</span>{/if}
      </span>
    </button>
    <span class={['absolute right-1 flex rounded-md bg-chrome opacity-0 group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100', prefs.rows === 'one' ? 'top-0.5' : 'top-1']}>
      {#if folderOf(p) === 'you'}<IconButton size="sm" icon="mail" label={p.unread ? 'Mark as read' : 'Mark as unread (U)'} onclick={() => read(p, of)} />{/if}
      {#if ['you', 'snoozed'].includes(folderOf(p))}<IconButton size="sm" icon="clock" label={p.snoozed ? 'Bring back, or snooze longer' : 'Snooze'} aria-haspopup="menu" onclick={(e) => snooze(e.currentTarget as HTMLElement, of, p)} />{/if}
      <IconButton size="sm" icon={settled(p) ? 'undo' : 'check'} label={settled(p) ? 'Put back (E)' : 'Settle (E)'} onclick={() => toggle(p, of)} />
    </span>
  </li>
{/snippet}

<div class="flex min-h-0 flex-1">
  {#if prefs.list === 'column'}<nav aria-label="Folders" class="flex w-28 flex-none flex-col gap-px border-r border-line p-1.5">{@render folders(false)}</nav>{/if}
  <div class="flex min-w-0 flex-1 flex-col">
    <div class={['flex min-h-10 flex-none gap-0.5 border-b border-line px-1.5', prefs.list === 'list' ? 'items-start py-1.5' : 'items-center']}>
      {#if searching}
        <div class="min-w-0 flex-1" {@attach focus}><SearchField bind:value={search} placeholder="Search" aria-label="Search the problems" onkeydown={(e) => e.key === 'Escape' && (e.stopPropagation(), (searching = false))} /></div>
      {:else if sections}<h2 class="flex flex-1 items-center gap-2 px-2 text-xs font-semibold text-fg" title={FOLDERS[0].title}>{FOLDERS[0].label}<span class="font-normal text-fg-3 tabular-nums">{count('you') || ''}</span></h2>
        {#if unread || asked}<button type="button" class="h-6 flex-none rounded-md px-1.5 text-2xs text-fg-2 tabular-nums hover:bg-hover hover:text-fg aria-pressed:bg-active aria-pressed:text-primary" aria-pressed={asked} title={asked ? 'Show the read ones too' : 'Show only these'} onclick={() => (asked = !asked)}>{unread} unread</button>{/if}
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
          {const news = $derived(top === 'you' ? unreadIn(g.mine ? main : g.lines) : 0)}
          {const pending = $derived(g.mine && !q ? main.length : g.lines.length || (prefs.group === 'names' ? inFolder(b, top, prefs).length : g.n))}
          <section class="border-line not-first:border-t" aria-label={b.title}>
            <h3
              class="group/head sticky top-0 z-1 flex items-center bg-chrome px-1.5 py-1"
              {@attach context(() => [
                { label: b.title, title: true },
                ...(g.mine ? [] : [{ label: 'Open', icon: 'eye' as const, run: () => onreview(b.id) }]),
                ...(news ? [{ label: 'Mark all as read', icon: 'mail' as const, run: () => other(b.id, 'seen', { all: true, unread: false }) }] : []),
                ...(waits(b) ? [{ label: 'Snooze', icon: 'clock' as const, items: () => times(b.id) }] : []),
                { label: 'Archive', icon: 'check' as const, run: () => onarchive(b.id) },
                ...(g.n && prefs.group !== 'names' ? [{ label: closed ? 'Unfold' : 'Fold', run: () => home.fold([b.id], !closed) }, { label: 'Fold the others', run: () => (home.fold(canFold.filter((id) => id !== b.id), true), home.fold([b.id], false)) }] : []),
              ])}>
              <button
                type="button"
                aria-current={g.mine ? 'true' : undefined}
                aria-expanded={g.n ? !closed : undefined}
                class="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md pr-2 pl-1 text-left text-xs hover:bg-hover"
                title={[b.title, st.text, news && `${news} unread`, whoText(b), b.templates.join(', '), g.n > 0 && prefs.group !== 'names' && 'Shift+click folds all'].filter(Boolean).join('\n')}
                onclick={(e) => press(g, e.shiftKey)}>
                <span class="grid w-3.5 flex-none place-items-center">{#if g.n}<Icon name={closed ? 'chevronRight' : 'chevron'} size={12} />{/if}</span>
                <span class="truncate-1 flex-1 font-semibold text-fg">{b.title}</span>
                {#if pending}<span class={['flex-none text-2xs tabular-nums', news ? 'font-semibold text-primary' : 'text-fg-3']}>{pending}</span>{:else if stageOf(b) !== 'you'}<span class="flex-none text-2xs {st.tone}">{st.text}</span>{/if}
              </button>
              {#if waits(b)}{@render away('Snooze', 'Everything in it that waits for you, for later', (e) => snooze(e.currentTarget as HTMLElement, b.id))}{/if}
              {@render away('Archive', 'Out of the list, until the agent has news', () => onarchive(b.id))}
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
        {:else}<p class="px-3.5 py-3 text-xs text-fg-3">{q ? 'Nothing found.' : fresh ? 'All read.' : EMPTY[top]}</p>{/each}
      {:else}<div class="p-1.5">{@render own()}</div>{/if}
    </div>
    {#if sections && !q && (lower.length || archived.length)}
      <div class="flex max-h-1/2 flex-none flex-col">
        {#each lower as { id, lines } (id)}
          {const f = $derived(FOLDERS.find((x) => x.id === id)!)}
          {#snippet settledOnes()}
            {#each lines.slice(0, MOST) as { p, of }, i (`${of?.id}${p.id}`)}
              {#if many && of && of.id !== lines[i - 1]?.of?.id}{@render name(of, i > 0, id)}{/if}
              {@render row(p, of && of.id !== rv.id ? of.id : undefined)}
            {/each}
            {#if lines.length > MOST}<li class="px-2 py-1 text-2xs text-fg-3">{lines.length - MOST} more: search finds them.</li>{/if}
          {/snippet}
          {@render section(id, f.label, f.title, lines.length, settledOnes)}
        {/each}
        {#if archived.length}{@render section('archived', 'Archived', 'Reviews you put away or approved. News from the agent brings one back.', archived.length, putAway)}{/if}
      </div>
    {/if}
  </div>
</div>

<SnoozeMenu bind:open={choosing} anchor={later?.at} snoozed={!!later?.p?.snoozed} onpick={until} />

{#snippet section(id: Low, label: string, title: string, n: number, list: Snippet)}
  {const open = $derived(home.sections.has(id))}
  <section class={['flex min-h-9 flex-col border-t border-line', open ? 'shrink' : 'flex-none']} aria-label={label}>
    <h2 class="flex h-9 flex-none items-center px-1.5"><button type="button" class="flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-xs font-semibold text-fg hover:bg-hover" aria-expanded={open} {title} onclick={() => home.toggle(id)}>
      {label}<span class="font-normal text-fg-3 tabular-nums">{n}</span><span class="flex-1"></span><Icon name={open ? 'chevron' : 'chevronRight'} size={12} />
    </button></h2>
    {#if open}<div class="min-h-0 overflow-y-auto px-1.5 pb-2"><ul class="m-0 flex list-none flex-col gap-px p-0">{@render list()}</ul></div>{/if}
  </section>
{/snippet}

<!-- Seen when the pointer is there, or the keyboard. -->
{#snippet away(text: string, title: string, run: (e: MouseEvent) => void)}
  <button type="button" class="sr-only h-7 flex-none rounded-md text-2xs text-fg-3 group-hover/head:not-sr-only group-hover/head:px-1.5! hover:bg-hover hover:text-fg focus-visible:not-sr-only focus-visible:px-1.5! pointer-coarse:not-sr-only" {title} onclick={run}>{text}</button>
{/snippet}

<!-- Of which review what follows is. -->
{#snippet name(b: Brief, later: boolean, id: Folder)}
  <li class={['group/head flex h-7 items-center pl-5', later && 'mt-1.5 border-t border-line']}>
    <button type="button" class="truncate-1 min-w-0 flex-1 px-1.5 text-left text-2xs text-fg-3 hover:text-fg" title={[b.title, whoText(b)].filter(Boolean).join('\n')} onclick={() => b.id !== rv.id && onreview(b.id)}>{b.title}</button>
    {#if id === 'snoozed'}{@render away('Bring back', 'All of it, into Pending', () => void other(b.id, 'unsnooze', { all: true }))}
    {:else}
      {#if id === 'agent' && isLost(b, home.now)}<span class="flex-none px-1.5 text-2xs text-warn group-hover/head:hidden">Not picked up</span>{/if}
      {@render away('Archive', 'Out of the list, until the agent has news', () => onarchive(b.id))}
    {/if}
  </li>
{/snippet}

{#snippet putAway()}
  {#each archived.slice(0, MOST) as b (b.id)}
    {const st = $derived(saysOf(b, prefs, home.now))}
    <li class={['group/head flex items-center rounded-md', b.id === rv.id ? 'bg-active' : 'hover:bg-hover']}>
      <button type="button" class="flex h-7 min-w-0 flex-1 items-center gap-2 px-2 text-left" aria-current={b.id === rv.id ? 'true' : undefined} title={[b.title, whoText(b), ago(b.closed?.at ?? b.updated, home.now)].filter(Boolean).join('\n')} onclick={() => b.id !== rv.id && onreview(b.id)}>
        <span class="name truncate-1 flex-1 text-fg-2">{b.title}</span>{#if st.text !== 'Archived'}<span class="flex-none text-2xs {st.tone}">{st.text}</span>{/if}
      </button>
      {@render away('Put back', 'Into the list again', () => void putBack(b).catch((err: Error) => (problem = err.message)))}
    </li>
  {/each}
  {#if archived.length > MOST}<li class="px-2 py-1 text-2xs text-fg-3">{archived.length - MOST} more in All reviews.</li>{/if}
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
