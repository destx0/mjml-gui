<!--
  The review as a mailbox: Pending, To send, Working, Settled. A row is
  one problem, however many screens have it; its button settles it, or takes that
  back. Not read yet: bold. What the person has dealt with is in Pending no more,
  and neither is a review without anything that waits.
  In sections, what waits for the person fills it, and the rest is folded below.
  Problems that are alike come first, as one group across templates and reviews.
  Three levels: a section, the groups and reviews in it (their name stays on top
  while one scrolls, a click folds it), and their problems, further in. At the
  bottom are the sessions (Spaces.svelte).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { context } from '../src/core/contextMenu';
  import Icon from '../src/ui/kit/Icon.svelte';
  import IconButton from '../src/ui/kit/IconButton.svelte';
  import SearchField from '../src/ui/kit/SearchField.svelte';
  import { type Folder, FOLDERS, T, folderOf, isSmall, placesOf, plural, screensOf, shown, sorted, whereText } from './logic';
  import Spaces from './Spaces.svelte';
  import { type Group, type Line, groupKey, groupsOf } from './groups';
  import { change, home, inFolder, isLost, isOver, saysOf, stageOf, whoText } from './home.svelte';
  import { prompt } from '../src/workspace/ui/kit';
  import type { MenuItem } from '../src/core/contextMenu';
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
    /** Every review there is. */
    onall: () => void;
  };
  let { onall, onarchive, onreview, rv, problems, folder, onfolder, selected, onselect, prefs, act }: Props = $props();

  const settled = (p: Problem) => p.state === 'settled';
  const folded = (p: Problem) => isSmall(p, prefs) && folderOf(p) === 'you';
  /** The reviews of the session, or of all: each has a part of the list. */
  const group = $derived(home.group(rv.id));
  /** Not when a group led here from another session. */
  const inside = $derived(!group.length || group.some((b) => b.id === rv.id));
  const others = $derived(group.filter((b) => b.id !== rv.id));
  const sections = $derived(prefs.list === 'sections');
  /** The folder that is above, in full. */
  const top = $derived<Folder>(sections ? 'you' : folder);
  const count = (f: Folder) => (inside ? problems : []).filter((p) => folderOf(p) === f && !folded(p)).length + others.reduce((n, b) => n + inFolder(b, f, prefs).length, 0);
  const linesOf = (b: Brief) => sorted(q ? b.problems.filter((p) => shown(p, prefs) && found(p)) : inFolder(b, top, prefs).filter((p) => (!fresh || p.unread) && !isGrouped(b.id, p)), prefs.sort);
  /** Of one that isn't open only the first few, until asked. */
  const FEW = 5;
  let whole = $state.raw<string[]>([]);
  let problem = $state('');
  const other = (id: string, action: string, body: object = {}) => change(id, action, body).then(() => (problem = ''), (err: Error) => void (problem = err.message));

  /** Only what wasn't read yet, and what is being read. */
  let asked = $state(false);
  const unreadIn = (list: Problem[]) => list.filter((p) => p.unread && folderOf(p) === 'you').length;
  const unread = $derived(unreadIn((inside ? problems : []).filter((p) => !folded(p))) + others.reduce((n, b) => n + unreadIn(inFolder(b, 'you', prefs)), 0));
  const fresh = $derived(asked && top === 'you');

  let searching = $state(false);
  let search = $state('');
  const q = $derived(searching ? search.trim().toLowerCase() : '');
  /** A search looks in every folder. */
  const found = (p: Problem) => `${p.title} ${p.names.join(' ')} ${p.note ?? ''}`.toLowerCase().includes(q);
  /** Alike, in several templates or reviews: together on top. While one searches everything is where it belongs. */
  const alike = $derived(q ? [] : groupsOf(rv.id, problems, top, prefs).map((g) => ({ ...g, lines: fresh ? g.lines.filter((l) => l.p.unread || (l.of === rv.id && l.p.id === selected)) : g.lines })).filter((g) => g.lines.length));
  /** Each review under its name: with groups above, one alone too. */
  const many = $derived(group.length > 1 || !inside || alike.length > 0);
  const grouped = $derived(new Set(alike.flatMap((g) => g.lines.map((l) => `${l.of}/${l.p.id}`))));
  const isGrouped = (of: string, p: Problem) => grouped.has(`${of}/${p.id}`);
  const here = $derived((inside ? problems : []).filter((p) => (q ? found(p) : folderOf(p) === top && !isGrouped(rv.id, p) && (!fresh || p.unread || p.id === selected))));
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
  type Low = { p: Problem; of?: Brief };
  const low = (f: Folder): Low[] => (many ? group.filter((b) => b.id === rv.id || !isOver(b)) : [home.of(rv.id)]).flatMap((b): Low[] => (!b || b.id === rv.id ? problems.filter((p) => folderOf(p) === f).map((p) => ({ p, of: b })) : inFolder(b, f, prefs).map((p) => ({ p, of: b }))));
  const lower = $derived(LOW.map((id) => ({ id, lines: low(id) })).filter((l) => l.lines.length));
  const MOST = 40;

  /** The reviews as the list shows them: while one searches, only where something is found. */
  const parts = $derived(
    group
      .map((b) => ({ b, mine: b.id === rv.id, lines: b.id === rv.id ? [] : linesOf(b), n: b.id === rv.id ? here.length : 0 }))
      .map((g) => ({ ...g, n: g.n || g.lines.length }))
      // Dealt with: it is below. Only one that is being drawn, or has nothing at all, has no other place.
      .filter((g) => g.n || (!q && !fresh && !isOver(g.b) && (g.b.drawing || !(g.mine ? problems : g.b.problems).length))),
  );
  const isShut = (b: Brief) => !q && home.folded.has(b.id);
  const canFold = $derived([...alike.map((g) => g.key), ...(many ? parts.filter((g) => g.n).map((g) => g.b.id) : [])]);
  const allShut = $derived(canFold.length > 0 && canFold.every((id) => home.folded.has(id)));
  /** Its problems, or, where it has none here, the review itself. */
  const press = (g: (typeof parts)[number], all: boolean) => {
    if (!g.mine && !g.n) return onreview(g.b.id);
    home.fold(all ? canFold : [g.b.id], !isShut(g.b));
  };
  /** Something in it can be put off. */
  const waits = (b: Brief) => (b.id === rv.id ? problems : b.problems).some((p) => folderOf(p) === 'you');
  /** To all of a group, each in its own review. */
  const toAll = (g: Group, action: string, body: object = {}) => {
    for (const l of g.lines) void (l.of === rv.id ? act(action, { ...body, id: l.p.id }) : other(l.of, action, { ...body, id: l.p.id }));
  };
  /** The same name for all of these, in every review they are in; '': by themselves again. */
  const regroup = (lines: Line[], name: string) => {
    for (const of of new Set(lines.map((l) => l.of))) {
      const body = { name, ids: lines.filter((l) => l.of === of).map((l) => l.p.id) };
      void (of === rv.id ? act('group', body) : other(of, 'group', body));
    }
  };
  const nameIt = async (lines: Line[], was = '') => {
    const name = (await prompt(was ? 'Rename the group' : 'New group', { value: was, ok: 'Save' }))?.trim();
    if (name && name !== was) regroup(lines, name);
  };
  const groupMenu = (line: Line): MenuItem[] => {
    const names = [...new Set(home.everything(rv.id).flatMap((b) => b.problems).concat(problems).map((p) => p.group).filter((n): n is string => !!n))];
    return [
      ...names.map((name) => ({ label: name, checked: name === line.p.group, run: () => regroup([line], name) })),
      { label: 'New group…', icon: 'plus', run: () => nameIt([line]) },
      ...(line.p.group ? [{ label: 'Out of the group', icon: 'undo' as const, run: () => regroup([line], '') }] : []),
    ];
  };
  /** The templates a problem is in. */
  const onText = (l: Line) => {
    const on = l.of === rv.id ? [...new Set(placesOf(l.p).map((a) => rv.templates[a[T]].name))] : (l.p.on ?? []);
    return on.length > 2 ? plural(on.length, 'template') : on.join(', ') || (home.of(l.of)?.title ?? '');
  };
  /** All of a group, also what isn't in this folder. */
  const groupLines = (g: Group): Line[] => home.everything(rv.id).flatMap((b) => (b.id === rv.id ? problems : b.problems).filter((p) => p.group && groupKey(b.id, p) === g.key).map((p) => ({ of: b.id, p })));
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
{#snippet row(p: Problem, of?: string, on?: string)}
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
      { label: 'Group', icon: 'group', items: () => groupMenu({ of: of ?? rv.id, p }) },
    ])}>
    <button type="button" class={['flex w-full min-w-0 items-start rounded-md pr-2 text-left', many || on !== undefined ? 'pl-6.5' : 'pl-2', prefs.rows === 'one' ? 'py-1' : 'py-1.5']} aria-current={!of && selected === p.id ? 'true' : undefined} title={[p.title, st.text, snoozeText(p, home.now), of ? plural(n, 'screen') : whereText(rv, p), ago(p.updated, home.now)].filter(Boolean).join('\n')} onclick={() => (of ? (on !== undefined && home.walk(rv.id, of), onreview(of, p.id)) : onselect(p.id))}>
      <span class="min-w-0 flex-1 self-center">
        <span class={['name block', prefs.rows === 'one' ? 'truncate-1' : prefs.rows === 'full' ? 'line-clamp-3' : 'line-clamp-2', !of && selected === p.id ? 'text-fg' : settled(p) ? 'text-fg-3' : bold ? 'text-fg' : 'text-fg-2', bold && 'font-semibold']}>{p.title}</span>
        <!-- Only what the title, the section and the number don't say. -->
        {#if prefs.rows !== 'one' && st.tone !== 'none' && folderOf(p) === 'you' && !/^\d+ screens?$/.test(st.text)}<span class="block truncate-1 text-2xs {TONE[st.tone]}">{st.text}</span>{/if}
        {#if prefs.rows !== 'one' && folderOf(p) === 'snoozed' && typeof p.snoozed === 'number'}<span class="block truncate-1 text-2xs text-fg-3">{snoozeText(p, home.now).replace('Snoozed until', 'Until')}</span>{/if}
        {#if on}<span class="block truncate-1 text-2xs text-fg-3">{on}</span>
        {:else if prefs.rows === 'full' && !of}<span class="block truncate-1 text-2xs text-fg-3">{whereText(rv, p)}</span>{/if}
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
      {#if !q && canFold.length > 1}<IconButton size="sm" icon={allShut ? 'chevron' : 'chevronUp'} label={allShut ? 'Unfold all' : 'Fold all'} onclick={() => home.fold(canFold, !allShut)} />{/if}
      <IconButton size="sm" icon={searching ? 'close' : 'search'} label={searching ? 'Close the search' : 'Search'} onclick={() => ((searching = !searching), (search = ''))} />
    </div>
    <div class="min-h-0 flex-1 overflow-y-auto" data-list>
      {#if problem}<p class="px-3.5 py-1.5 text-2xs text-danger" role="alert">{problem}</p>{/if}
      {#each alike as g (g.key)}
        {const closed = $derived(home.folded.has(g.key))}
        {const news = $derived(top === 'you' ? unreadIn(g.lines.map((l) => l.p)) : 0)}
        {const ready = $derived(g.lines.filter((l) => ['new', 'check'].includes(l.p.state)))}
        <section class="border-line not-first:border-t" aria-label={g.name}>
          <h3
            class="group/head sticky top-0 z-1 flex items-center bg-chrome px-1.5 py-1"
            {@attach context(() => [
              { label: g.name, title: true, hint: `${g.lines.length} of ${g.total}` },
              ...(ready.length ? [{ label: 'Fix all', icon: 'send' as const, run: () => toAll({ ...g, lines: ready }, 'decide', { decision: 'fix', scope: 'all', sync: prefs.sync }) }] : []),
              ...(ready.some((l) => l.p.state === 'new') ? [{ label: 'Fine as they are', icon: 'check' as const, run: () => toAll({ ...g, lines: ready.filter((l) => l.p.state === 'new') }, 'decide', { decision: 'fine' }) }] : []),
              { label: 'Settle all', icon: 'check', run: () => toAll(g, 'settle') },
              ...(ready.length ? [{ label: 'Snooze all', icon: 'clock' as const, items: () => snoozeTimes(Date.now()).map((t) => ({ label: t.label, hint: t.aside, run: () => toAll({ ...g, lines: ready }, 'snooze', { until: t.until }) })) }] : []),
              { label: 'Rename', icon: 'tText', run: () => nameIt(groupLines(g), g.name) },
              { label: 'Ungroup', icon: 'ungroup', run: () => regroup(groupLines(g), '') },
            ])}>
            <button type="button" aria-expanded={!closed} class="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md pr-2 pl-1 text-left text-xs hover:bg-hover" title={[g.name, `Alike: ${g.lines.length} of ${g.total} here`, news && `${news} unread`].filter(Boolean).join('\n')} onclick={(e) => home.fold(e.shiftKey ? canFold : [g.key], !closed)}>
              <span class="grid w-3.5 flex-none place-items-center"><Icon name={closed ? 'chevronRight' : 'chevron'} size={12} /></span>
              <Icon name="group" size={13} class="flex-none" />
              <span class="truncate-1 flex-1 font-semibold text-fg">{g.name}</span>
              <span class={['flex-none text-2xs tabular-nums', news ? 'font-semibold text-primary' : 'text-fg-3']}>{g.lines.length}</span>
            </button>
            {#if top === 'you'}{@render away('Settle all', 'Done with every one of them', () => toAll(g, 'settle'))}{/if}
          </h3>
          {#if !closed}<ul class="m-0 flex list-none flex-col gap-px px-1.5 pt-0 pb-2">{#each g.lines as l (`${l.of}/${l.p.id}`)}{@render row(l.p, l.of === rv.id ? undefined : l.of, onText(l))}{/each}</ul>{/if}
        </section>
      {/each}
      {#if many}
        {#each parts as g (g.b.id)}
          {const b = $derived(g.b)}
          {const closed = $derived(isShut(b))}
          {const st = $derived(saysOf(b, prefs, home.now))}
          {const news = $derived(top === 'you' ? unreadIn(g.mine ? main : g.lines) : 0)}
          {const pending = $derived(g.mine && !q ? main.length : g.lines.length || g.n)}
          <section class="border-line not-first:border-t" aria-label={b.title}>
            <h3
              class="group/head sticky top-0 z-1 flex items-center bg-chrome px-1.5 py-1"
              {@attach context(() => [
                { label: b.title, title: true },
                ...(g.mine ? [] : [{ label: 'Open', icon: 'eye' as const, run: () => onreview(b.id) }]),
                ...(news ? [{ label: 'Mark all as read', icon: 'mail' as const, run: () => other(b.id, 'seen', { all: true, unread: false }) }] : []),
                ...(waits(b) ? [{ label: 'Snooze', icon: 'clock' as const, items: () => times(b.id) }] : []),
                { label: 'Archive', icon: 'check' as const, run: () => onarchive(b.id) },
                ...(g.n ? [{ label: closed ? 'Unfold' : 'Fold', run: () => home.fold([b.id], !closed) }, { label: 'Fold the others', run: () => (home.fold(canFold.filter((id) => id !== b.id), true), home.fold([b.id], false)) }] : []),
              ])}>
              <button
                type="button"
                aria-current={g.mine ? 'true' : undefined}
                aria-expanded={g.n ? !closed : undefined}
                class="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md pr-2 pl-1 text-left text-xs hover:bg-hover"
                title={[b.title, st.text, news && `${news} unread`, whoText(b), b.templates.join(', '), g.n > 0 && 'Shift+click folds all'].filter(Boolean).join('\n')}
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
        {:else}{#if !alike.length}<p class="px-3.5 py-3 text-xs text-fg-3">{q ? 'Nothing found.' : fresh ? 'All read.' : EMPTY[top]}</p>{/if}{/each}
      {:else if here.length || !alike.length}<div class={['p-1.5', alike.length && 'border-t border-line']}>{@render own()}</div>{/if}
    </div>
    {#if sections && !q && lower.length}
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
      </div>
    {/if}
    <Spaces id={rv.id} {prefs} {onreview} {onarchive} {onall} onfail={(text) => (problem = text)} />
  </div>
</div>

<SnoozeMenu bind:open={choosing} anchor={later?.at} snoozed={!!later?.p?.snoozed} onpick={until} />

{#snippet section(id: Folder, label: string, title: string, n: number, list: Snippet)}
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
