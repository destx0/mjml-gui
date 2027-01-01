<!--
  The review as a mailbox: Pending, To send, Working, Settled. A row is one
  problem, however many screens have it; its button settles it, or takes that back.
  In sections, what waits for the person fills it, and the rest is folded below.
-->
<script lang="ts">
  import { context } from '../src/core/contextMenu';
  import Button from '../src/ui/kit/Button.svelte';
  import Icon from '../src/ui/kit/Icon.svelte';
  import IconButton from '../src/ui/kit/IconButton.svelte';
  import SearchField from '../src/ui/kit/SearchField.svelte';
  import { type Folder, FOLDERS, folderOf, isSmall, plural, screensOf, shown, sorted, whereText } from './logic';
  import { change, home, inFolder, isLost, saysOf, stageOf, whoText } from './home.svelte';
  import type { Prefs } from './prefs';
  import type { Brief, Problem, Review } from './types';
  import { TONE, aboutIcon, ago, hueOf, statusOf } from './words';
  import type { UiIconName } from '../src/icons';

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
  const group = $derived(prefs.group === 'off' ? [] : home.group(rv.id));
  const many = $derived(group.length > 1);
  const others = $derived(many && prefs.group === 'all' ? group.filter((b) => b.id !== rv.id) : []);
  const sections = $derived(prefs.list === 'sections');
  /** The folder that is above, in full. */
  const top = $derived<Folder>(sections ? 'you' : folder);
  const count = (f: Folder) => problems.filter((p) => folderOf(p) === f && !folded(p)).length + others.reduce((n, b) => n + inFolder(b, f, prefs).length, 0);
  const linesOf = (b: Brief) => (prefs.group === 'names' ? [] : sorted(q ? b.problems.filter((p) => shown(p, prefs) && found(p)) : inFolder(b, top, prefs), prefs.sort));
  /** Of one that isn't open only the first few, until asked. */
  const FEW = 5;
  let whole = $state.raw<string[]>([]);
  const toSend = $derived((many ? group : [home.of(rv.id)]).filter((b): b is Brief => !!b && !b.drawing && inFolder(b, 'queued', prefs).length > 0));
  let problem = $state('');
  const other = (id: string, action: string, body: object = {}) => change(id, action, body).then(() => (problem = ''), (err: Error) => void (problem = err.message));
  async function sendAll() {
    for (const b of toSend) await other(b.id, 'send');
  }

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
  const LOW: { id: Folder; icon: UiIconName }[] = [{ id: 'queued', icon: 'send' }, { id: 'agent', icon: 'clock' }, { id: 'settled', icon: 'check' }];
  type Line = { p: Problem; of?: Brief };
  const low = (f: Folder): Line[] => (many && prefs.group === 'all' ? group : [home.of(rv.id)]).flatMap((b): Line[] => (!b || b.id === rv.id ? problems.filter((p) => folderOf(p) === f).map((p) => ({ p, of: b })) : inFolder(b, f, prefs).map((p) => ({ p, of: b }))));
  const lower = $derived(LOW.map((l) => ({ ...l, lines: low(l.id) })).filter((l) => l.lines.length));
  const MOST = 40;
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
{#snippet tile(name: string)}<span class="tile" style="--h:{hueOf(name)}" aria-hidden="true">{name[0]?.toUpperCase()}</span>{/snippet}
{#snippet row(p: Problem, of?: string, from?: Brief)}
  {const st = $derived(statusOf(p))}
  {const bold = $derived(p.unread && !settled(p))}
  {const n = $derived(screensOf(p))}
  <li
    {@attach (el: HTMLElement) => void (!of && selected === p.id && el.scrollIntoView({ block: 'nearest' }))}
    class={['group relative rounded-md', !of && selected === p.id ? 'bg-active' : 'hover:bg-hover']}
    {@attach context(() => [
      { label: p.title, title: true },
      { label: 'Open', icon: 'eye', run: () => (of ? onreview(of, p.id) : onselect(p.id)) },
      ...(!of && ['new', 'check'].includes(p.state) ? [{ label: p.verdict || p.change ? 'Send back' : 'Fix', icon: 'send' as const, run: () => act('decide', { id: p.id, decision: 'fix', scope: prefs.scope, sync: prefs.sync, from: { t: p.at[0]?.[0] ?? 0, c: p.at[0]?.[1] ?? 0 } }) }, { label: 'Fine as it is', icon: 'check' as const, run: () => act('decide', { id: p.id, decision: 'fine' }) }] : []),
      { label: settled(p) ? 'Put back in Pending' : 'Settle', icon: settled(p) ? 'undo' : 'check', run: () => toggle(p, of) },
      { label: p.unread ? 'Mark as read' : 'Mark as unread', icon: 'mail', run: () => (of ? other(of, 'seen', { id: p.id, unread: !p.unread }) : act('seen', { id: p.id, unread: !p.unread })) },
    ])}>
    <button type="button" class={['flex w-full min-w-0 items-start gap-2.5 rounded-md px-2 text-left', prefs.rows === 'one' ? 'py-1' : 'py-1.5']} aria-current={!of && selected === p.id ? 'true' : undefined} title={[p.title, from?.title, st.text === `${n}` ? '' : st.text, of ? '' : whereText(rv, p), ago(p.updated, home.now)].filter(Boolean).join('\n')} onclick={() => (of ? onreview(of, p.id) : onselect(p.id))}>
      <span class="about" data-tone={settled(p) ? 'none' : p.who === 'you' ? 'plan' : p.severity}><Icon name={aboutIcon(p)} size={prefs.rows === 'one' ? 12 : 14} /></span>
      <span class="min-w-0 flex-1 self-center">
        <span class={['name block', prefs.rows === 'one' ? 'truncate-1' : prefs.rows === 'full' ? 'line-clamp-3' : 'line-clamp-2', settled(p) ? 'text-fg-3' : 'text-fg', bold && 'font-semibold']}>{p.title}</span>
        <!-- Only what the title, the section and the number don't say. -->
        {#if prefs.rows !== 'one' && st.tone !== 'none' && folderOf(p) === 'you' && !/^\d+ screens?$/.test(st.text)}<span class="block truncate-1 text-2xs {TONE[st.tone]}">{st.text}</span>{/if}
        {#if prefs.rows === 'full' && !of}<span class="block truncate-1 text-2xs text-fg-3">{whereText(rv, p)}</span>{/if}
      </span>
      <span class="flex h-6 flex-none items-center text-2xs text-fg-3 tabular-nums group-hover:opacity-0">{#if from}{@render tile(from.title)}{:else}{n}{/if}</span>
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
    <div class={['flex flex-none items-center px-1.5 pt-1.5', prefs.list === 'list' && 'items-start']}>
      {#if searching}
        <div class="min-w-0 flex-1" {@attach focus}><SearchField bind:value={search} placeholder="Search" aria-label="Search the problems" onkeydown={(e) => e.key === 'Escape' && (e.stopPropagation(), (searching = false))} /></div>
      {:else if sections}<h2 class="flex flex-1 items-center gap-2 px-2.5 text-xs font-semibold text-fg" title={FOLDERS[0].title}>{FOLDERS[0].label}<span class="font-normal text-fg-3 tabular-nums">{count('you') || ''}</span></h2>
      {:else if prefs.list !== 'column'}<nav aria-label="Folders" class={['flex min-w-0 flex-1', prefs.list === 'list' ? 'flex-col' : 'overflow-x-auto']}>{@render folders(prefs.list === 'tabs')}</nav>
      {:else}<span class="flex-1"></span>{/if}
      <IconButton size="sm" icon={searching ? 'close' : 'search'} label={searching ? 'Close the search' : 'Search'} onclick={() => ((searching = !searching), (search = ''))} />
    </div>
    <div class="min-h-0 flex-1 overflow-y-auto p-1.5" data-list>
      {#if problem}<p class="px-2.5 py-1 text-2xs text-danger" role="alert">{problem}</p>{/if}
      {#if !sections && folder === 'queued' && !q && toSend.length > 1}<div class="px-1 pb-2"><Button size="sm" class="w-full" onclick={sendAll}>Send all {count('queued')}, in {plural(toSend.length, 'review')}</Button></div>{/if}
      {#if many}
        {#each group as b, i (b.id)}
          {const mine = $derived(b.id === rv.id)}
          {const lines = $derived(mine ? [] : linesOf(b))}
          {const shut = $derived(home.folded.has(b.id) || (!mine && prefs.group === 'names'))}
          {const st = $derived(saysOf(b, prefs, home.now))}
          {const pending = $derived(stageOf(b) === 'you' ? inFolder(b, 'you', prefs).length : 0)}
          <section class={[i && 'mt-1.5']} aria-label={b.title}>
            <div class="flex items-center">
              <button type="button" class="grid h-7 w-5 flex-none place-items-center text-fg-3 hover:text-fg" aria-expanded={!shut} aria-label="{shut ? 'Show' : 'Hide'} the problems of {b.title}" onclick={() => (!mine && prefs.group === 'names' ? onreview(b.id) : home.fold(b.id))}><span class={['turn', shut && 'shut']}><Icon name="chevron" size={12} /></span></button>
              <button type="button" aria-current={mine ? 'true' : undefined} class={['flex h-7 min-w-0 flex-1 items-center gap-2 pr-2 text-left text-2xs', mine ? 'font-semibold text-fg' : 'text-fg-2 hover:text-fg']} title={[b.title, st.text, whoText(b), b.templates.join(', ')].filter(Boolean).join('\n')} onclick={() => (mine ? home.fold(b.id) : onreview(b.id))}>{@render tile(b.title)}<span class="truncate-1 flex-1">{b.title}</span>{#if b.news}<span class="flex flex-none items-center gap-1 font-normal text-override" title="New messages from its agent"><Icon name="mail" size={12} />{b.news}</span>{/if}<span class={['flex h-6 flex-none items-center font-normal tabular-nums', st.tone]}>{#if pending}{pending}{:else if b.drawing || stageOf(b) === 'agent'}<Icon name={isLost(b, home.now) ? 'alert' : 'spinner'} size={13} class={isLost(b, home.now) ? '' : 'animate-spin'} />{/if}</span></button>
            </div>
            {#if !shut}
              {#if mine}{@render own()}
              {:else if lines.length}
                <ul class="m-0 flex list-none flex-col gap-px p-0">{#each whole.includes(b.id) || lines.length <= FEW + 1 ? lines : lines.slice(0, FEW) as p (p.id)}{@render row(p, b.id)}{/each}</ul>
                {#if lines.length > FEW + 1 && !whole.includes(b.id)}<button type="button" class="h-7 px-2.5 text-2xs text-fg-3 hover:text-fg hover:underline" onclick={() => (whole = [...whole, b.id])}>{lines.length - FEW} more</button>{/if}
              {/if}
            {/if}
          </section>
        {/each}
      {:else}{@render own()}{/if}
    </div>
    {#if sections && !q && lower.length}
      <div class="flex max-h-1/2 flex-none flex-col border-t border-line px-1.5 py-1">
        {#each lower as { id, icon, lines } (id)}
          {const f = $derived(FOLDERS.find((x) => x.id === id)!)}
          {const open = $derived(home.sections.has(id))}
          <section class={['flex min-h-9 flex-col', open ? 'shrink' : 'flex-none']} aria-label={f.label}>
            <div class="flex flex-none items-center gap-1"><button type="button" class="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-xs text-fg-2 hover:bg-hover hover:text-fg" aria-expanded={open} title={f.title} onclick={() => home.toggle(id)}>
              <Icon name={id === 'agent' ? 'spinner' : icon} size={14} class="flex-none {id === 'agent' ? 'animate-spin text-override' : id === 'queued' ? 'text-override' : ''}" />
              <span class="flex-1">{f.label}</span><span class="tabular-nums">{lines.length}</span><span class={['turn', !open && 'shut']}><Icon name="chevron" size={12} /></span>
            </button>{#if id === 'queued' && toSend.length}<Button size="sm" variant="primary" title={toSend.length > 1 ? `All ${lines.length}, in ${plural(toSend.length, 'review')}` : 'Your agent gets them'} onclick={sendAll}>{toSend.length > 1 ? 'Send all' : 'Send'}</Button>{/if}</div>
            {#if open}
              <div class="min-h-0 overflow-y-auto pb-1">
                <ul class="m-0 flex list-none flex-col gap-px p-0">{#each lines.slice(0, MOST) as { p, of } (`${of?.id}${p.id}`)}{@render row(p, of && of.id !== rv.id ? of.id : undefined, many ? of : undefined)}{/each}</ul>
                {#if lines.length > MOST}<p class="px-2 py-1 text-2xs text-fg-3">{lines.length - MOST} more: search finds them.</p>{/if}
              </div>
            {/if}
          </section>
        {/each}
      </div>
    {/if}
  </div>
</div>

<!-- The problems of the review that is open. -->
{#snippet own()}
      {#if !here.length && !many}<p class="px-2.5 py-3 text-xs text-fg-3">{q ? 'Nothing found.' : EMPTY[top]}</p>{/if}
      {#each groups as g, i (g.title)}
        {#if g.title}<h3 class={['px-2.5 pb-0.5 text-2xs text-fg-3', i ? 'pt-3' : 'pt-1']}>{g.title}</h3>{/if}
        <ul class="m-0 flex list-none flex-col gap-px p-0">{#each g.list as p (p.id)}{@render row(p)}{/each}</ul>
      {/each}
      {#if small.length}
        <button type="button" class="mt-2 flex h-7 w-full items-center gap-1 px-2 text-left text-2xs text-fg-3 hover:text-fg" aria-expanded={open} title="Up to {prefs.smallPx} px, and nobody asked for it" onclick={() => (unfolded = !open)}><Icon name={open ? 'chevron' : 'chevronRight'} size={12} />{small.length} small change{small.length === 1 ? '' : 's'}</button>
        {#if open}<ul class="m-0 flex list-none flex-col gap-px p-0">{#each small as p (p.id)}{@render row(p)}{/each}</ul>{/if}
      {/if}
      {#if rv.changesCut && top === 'you' && !q}<p class="px-2.5 py-2 text-2xs text-fg-3">{rv.changesCut} smaller changes left out</p>{/if}
{/snippet}

<style>
  .name {
    font-size: 13px;
    line-height: 18px;
  }
  .about {
    display: grid;
    flex: none;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 7px;
    --c: var(--mj-fg-3);
    background: color-mix(in srgb, var(--c) 16%, transparent);
    color: var(--c);
  }
  .about[data-tone='high'] {
    --c: var(--mj-danger);
  }
  .about[data-tone='medium'] {
    --c: var(--mj-warn);
  }
  .about[data-tone='low'] {
    --c: var(--mj-accent);
  }
  .about[data-tone='plan'] {
    --c: var(--mj-override);
  }
  .tile {
    display: inline-grid;
    flex: none;
    place-items: center;
    width: 16px;
    height: 16px;
    border-radius: 5px;
    background: oklch(0.52 0.1 var(--h));
    color: #fff;
    font: 700 9px/1 var(--font-sans, system-ui);
  }
  .turn {
    display: inline-grid;
    flex: none;
    transition: rotate 150ms;
  }
  .turn.shut {
    rotate: -90deg;
  }
</style>
