<!--
  One review. The inbox on the left has what was found, by what happens with it
  next; the rest is the overview, a problem, or the emails themselves. It
  follows the server: the agent's answer shows by itself.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import AppHeader from '../src/ui/kit/AppHeader.svelte';
  import Button from '../src/ui/kit/Button.svelte';
  import EmptyState from '../src/ui/kit/EmptyState.svelte';
  import IconButton from '../src/ui/kit/IconButton.svelte';
  import PaneSplitter from '../src/ui/kit/PaneSplitter.svelte';
  import Segmented from '../src/ui/kit/Segmented.svelte';
  import Select from '../src/ui/kit/Select.svelte';
  import { fromStore } from '../src/ui/kit/store';
  import Inbox from './Inbox.svelte';
  import Overview from './Overview.svelte';
  import Screens from './Screens.svelte';
  import Row from './Row.svelte';
  import Switcher from './Switcher.svelte';
  import { change, home, inFolder as linesIn, keepPlace, pendingOf } from './home.svelte';
  import Settings from './Settings.svelte';
  import Side from './Side.svelte';
  import Status from './Status.svelte';
  import Viewer from './Viewer.svelte';
  import Timeline from './Timeline.svelte';
  import { desk } from './desk.svelte';
  import { follow, post } from './api';
  import { B, C, FOLDERS, type Folder, T, type Tone, folderOf, isSmall, placesOf, plural, showFor, shown, sorted, touches } from './logic';
  import { DEFAULTS, type Prefs, WIDTHS, prefs as store } from './prefs';
  import type { At, Problem, Review, Tag } from './types';

  let { id, onleave, onreview }: { id: string; onleave: () => void; /** To another review, maybe at one of its problems. */ onreview: (id: string, problem?: string) => void } = $props();

  const live = fromStore(() => store.get(), (f: () => void) => store.subscribe(f));
  const prefs = $derived(live.current);
  const set = (patch: Partial<Prefs>) => void store.set(patch);

  let rv = $state.raw<Review>();
  let error = $state('');
  let failed = $state('');

  type View = 'overview' | 'problem' | 'screens' | 'screen';
  let view = $state<View>('overview');
  const folder = $derived(home.folder);
  const setFolder = (f: Folder) => {
    home.folder = f;
    if (f !== 'you' && !home.sections.has(f)) home.toggle(f);
  };
  let template = $state<number | null>(null);
  let inbox = $state('');
  let selected = $state<string | null>(null);
  let screen = $state.raw<At>({ t: 0, c: 0, client: '' });
  let every = $state(false);
  let old = $state(false);
  let used = $state.raw<Tone[]>([]);
  let settings = $state(false);
  let switching = $state(false);
  /** In a narrow window the inbox and the rest take turns. */
  let inboxOpen = $state(true);
  let answering = $state(false);

  /* ---------- where one is, kept in the address ---------- */

  const readPlace = () => {
    const q = new URLSearchParams(location.hash.slice(1));
    return { view: q.get('v') as View | null, p: q.get('p'), t: q.get('t'), c: q.get('c'), b: q.get('b') };
  };
  $effect(() => {
    if (!rv) return;
    const q = new URLSearchParams({ v: view, ...(view === 'problem' && selected ? { p: selected } : {}), ...(view === 'overview' ? {} : { t: String(screen.t), c: String(screen.c), b: screen.client }) });
    history.replaceState(history.state, '', `#${q}`);
    keepPlace(id, `#${q}`);
  });

  function arrive(news: Review) {
    const first = !rv;
    const round = rv?.round;
    rv = news;
    if (first) {
      const at = readPlace();
      const there = at.b && news.inboxes.some((i) => i.id === at.b) && news.templates[Number(at.t)]?.cases[Number(at.c)] !== undefined;
      screen = there ? { t: Number(at.t), c: Number(at.c), client: at.b! } : { t: 0, c: 0, client: news.inboxes[0].id };
      every = news.round > 1 && prefs.check === 'all';
      if (at.view === 'problem' && news.problems.some((p) => p.id === at.p)) {
        if (there) ((selected = at.p), (view = 'problem'), (inboxOpen = false));
        else open(at.p!);
      }
      else if (at.view === 'screens' || (at.view === 'screen' && there)) view = at.view;
      else if (!at.view) begin();
    } else if (round !== news.round || (selected && !news.problems.some((p) => p.id === selected))) {
      // The agent answered: what it did is what to look at.
      if (round !== news.round) ((every = prefs.check === 'all'), (old = false), setFolder('you'));
      if (selected && !news.problems.some((p) => p.id === selected)) ((selected = null), view === 'problem' && (view = 'overview'));
    }
  }
  function begin() {
    if (prefs.start === 'problem') {
      const p = list.find((q) => folderOf(q) === 'you');
      if (p) return open(p.id);
    }
    view = prefs.start === 'screens' ? 'screens' : 'overview';
  }
  $effect(() => untrack(() => follow(id, arrive, (text) => (error = text))));

  const list = $derived(rv ? sorted(rv.problems.filter((p) => shown(p, prefs) && touches(p, template)), prefs.sort) : []);
  const problem = $derived(view === 'problem' ? (rv?.problems.find((p) => p.id === selected) ?? null) : null);
  const pending = $derived(list.filter((p) => folderOf(p) === 'you' && !isSmall(p, prefs)));
  const queued = $derived(rv?.problems.filter((p) => p.state === 'queued').length ?? 0);

  /** An answer to a click: what the server makes of it comes by itself. */
  async function act(action: string, body: object): Promise<boolean> {
    failed = '';
    try {
      await post(`/${id}/${action}`, body);
      return true;
    } catch (err) {
      failed = (err as Error).message;
      return false;
    }
  }

  function open(pid: string) {
    const p = rv?.problems.find((q) => q.id === pid);
    if (!p) return;
    const places = placesOf(p).filter((a) => template === null || a[T] === template);
    // Where the agent points is the best place to see it.
    const said = showFor(p, rv!.round)?.marks.find((m) => template === null || m.at.t === template)?.at;
    const at = places.find((a) => a[T] === screen.t && a[C] === screen.c && a[B] === screen.client) ?? places[0] ?? p.at[0];
    selected = pid;
    old = false;
    if (said) screen = said;
    else if (at) screen = { t: at[T], c: at[C], client: at[B] };
    if (rv!.round > 1) every = prefs.check === 'all';
    view = 'problem';
    inboxOpen = false;
    if (p.unread) void act('seen', { id: pid });
    desk.lit = null;
    if (prefs.list === 'sections') setFolder(folderOf(p));
  }
  const inFolder = $derived(list.filter((p) => folderOf(p) === folder && !(isSmall(p, prefs) && folderOf(p) === 'you')));
  function go(by: number) {
    const i = inFolder.findIndex((p) => p.id === selected);
    const to = inFolder[i < 0 ? (by > 0 ? 0 : inFolder.length - 1) : i + by];
    if (to) return open(to.id);
    // Past the end of this one: on in the next of the group.
    if (!['all', 'project'].includes(prefs.group) || i < 0) return;
    const group = home.group(id, prefs);
    const at = group.findIndex((b) => b.id === id);
    for (const b of by > 0 ? group.slice(at + 1) : group.slice(0, at).reverse()) {
      const p = sorted(linesIn(b, folder, prefs), prefs.sort).at(by > 0 ? 0 : -1);
      if (p) return onreview(b.id, p.id);
    }
  }
  /** The next one that waits; found before the decided one leaves the list. */
  const ahead = $derived.by(() => {
    const i = pending.findIndex((p) => p.id === selected);
    return (i < 0 ? pending : [...pending.slice(i + 1), ...pending.slice(0, i)])[0]?.id ?? null;
  });
  let waitsFor: string | null = null;
  $effect(() => {
    if (ahead !== selected && problem && folderOf(problem) === 'you') waitsFor = ahead;
  });
  function done() {
    if (!prefs.nextAuto) return;
    const next = waitsFor;
    waitsFor = null;
    if (next && next !== selected) open(next);
    else if (!pending.some((p) => p.id !== selected)) ((view = 'overview'), (selected = null), queued && setFolder('queued'));
  }

  function onkeydown(e: KeyboardEvent) {
    const el = e.target as HTMLElement;
    if (e.ctrlKey || e.metaKey || e.altKey || !rv || e.defaultPrevented) return;
    if (e.key === 'Escape' && settings) return void (settings = false);
    if (el.closest('input:not([type=checkbox], [type=range]), textarea, [role="listbox"], [role="menu"], [role="radiogroup"], [data-slot="select-trigger"]')) return;
    // Its tree and fields have the same keys.
    if (el.closest('[data-inspect]')) return;
    const quick: Record<string, () => unknown> = {
      j: () => go(1),
      k: () => go(-1),
      ArrowDown: () => view === 'problem' && go(1),
      ArrowUp: () => view === 'problem' && go(-1),
      ArrowRight: () => stepCase(1),
      ArrowLeft: () => stepCase(-1),
      x: () => set({ xray: !prefs.xray }),
      d: () => set({ dark: !prefs.dark }),
      s: () => set({ side: !prefs.side }),
      b: () => rv!.round > 1 && (!every && prefs.compare !== 'flick' && !prefs.xray ? set({ compare: 'flick' }) : undefined, (old = !old)),
      f: () => problem && ['new', 'check'].includes(problem.state) && document.querySelector<HTMLElement>('[data-note]')?.focus(),
      i: () => problem?.state === 'new' && act('decide', { id: problem.id, decision: 'fine' }).then((ok) => ok && done()),
      e: () => problem && (problem.state === 'settled' ? act('unsettle', { id: problem.id }) : act('settle', { id: problem.id }).then((ok) => ok && done())),
      r: () => (switching = !switching),
      m: chat,
      u: () => problem && act('seen', { id: problem.id, unread: true }),
      Escape: () => (view === 'problem' || view === 'screen' ? (view = view === 'screen' ? 'screens' : 'overview') : undefined),
    };
    const run = quick[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!run || (e.key.startsWith('Arrow') && view !== 'problem' && view !== 'screen')) return;
    e.preventDefault();
    run();
  }
  function stepCase(by: number) {
    if (!rv) return;
    const cases = problem ? [...new Set([...placesOf(problem), ...(problem.before ?? [])].filter((a) => a[T] === screen.t).map((a) => a[C]))].sort((a, b) => a - b) : rv.templates[screen.t].cases.map((_, i) => i);
    if (cases.length) screen = { ...screen, c: cases[(cases.indexOf(screen.c) + by + cases.length) % cases.length] };
  }

  $effect(() => {
    document.title = `${pending.length ? `(${pending.length}) ` : ''}${rv?.title ?? 'Review'} · Review`;
  });
  const approve = () => act('approve', template === null ? {} : { t: template });
  const isApproved = $derived(!!rv && (template === null ? rv.status === 'approved' : rv.approved.includes(template)));
  const showInbox = $derived(prefs.inbox !== 'hidden');
  const check = () => {
    setFolder('you');
    if (pending[0]) open(pending[0].id);
  };
  /** One session, one Send: everything that was decided, in every review of it. */
  const ready = $derived(prefs.group === 'off' ? [] : home.group(id, prefs).filter((b) => b.id !== id && !b.drawing && linesIn(b, 'queued', prefs).length));
  const toSend = $derived(queued + ready.reduce((n, b) => n + linesIn(b, 'queued', prefs).length, 0));
  async function send() {
    if (queued && !(await act('send', {}))) return;
    try {
      for (const b of ready) await change(b.id, 'send');
      setFolder('agent');
    } catch (err) {
      failed = (err as Error).message;
    }
  }
  const news = $derived((rv?.talk?.filter((m) => m.unread).length ?? 0) + home.group(id, prefs).reduce((n, b) => n + (b.id === id ? 0 : b.news), 0));
  /** Beside the overview there is room for it; elsewhere it takes the sidebar's place. */
  const chatting = $derived(desk.open || (view === 'overview' && prefs.chat && prefs.side));
  const chat = () => {
    if (desk.open || !chatting) return void (desk.open = !desk.open);
    set({ chat: false });
  };
  /** To what somebody tagged. */
  function goTag(g: Tag) {
    if (!rv) return;
    desk.lit = null;
    desk.shown = null;
    if (g.kind === 'problem') return open(g.id);
    if (g.kind === 'element') ((screen = { t: g.t, c: g.c, client: g.client }), (desk.lit = g));
    else if (g.kind === 'inbox') screen = { ...screen, client: g.client };
    else if (g.kind === 'template') screen = { ...screen, t: g.t, c: Math.min(screen.c, rv.templates[g.t].cases.length - 1) };
    else {
      const t = [screen.t, ...rv.templates.keys()].find((i) => rv!.templates[i].cases.includes(g.label));
      if (t !== undefined) screen = { ...screen, t, c: rv.templates[t].cases.indexOf(g.label) };
    }
    showScreen();
  }
  const showScreen = () => {
    [selected, view, every, old, inboxOpen] = [null, 'screen', false, false, false];
  };
  // Closed, or another review: nothing in an email is marked for it any more.
  $effect(() => {
    if (!desk.open) ((desk.lit = null), (desk.shown = null));
  });
  const next = $derived(home.next(id, prefs));
  const elsewhere = $derived((home.list ?? []).filter((b) => b.id !== id && !b.drawing && b.status === 'reviewing' && !b.closed && pendingOf(b, prefs).length).length);
  const KEYS: [Tone, string][] = [['special', 'Only in some cases'], ['every', 'In every case'], ['plan', 'Will be fixed'], ['not', 'Not fixed here'], ['other', 'Something else changed'], ['good', 'Fixed']];
  async function answer() {
    answering = true;
    await act('answer', {});
    answering = false;
  }
  const VIEWS: { value: View; label: string }[] = [{ value: 'overview', label: 'Overview' }, { value: 'problem', label: 'Problems' }, { value: 'screens', label: 'Screens' }];
  const choose = (v: View) => {
    view = v;
    inboxOpen = false;
    if (v === 'problem') {
      const p = list.find((q) => q.id === selected) ?? pending[0] ?? list[0];
      if (p) open(p.id);
    }
  };
</script>

<svelte:window {onkeydown} />

{#snippet status(line: boolean, tight = false)}{#if rv}<Status {tight} {next} onnext={(to) => onreview(to)} onreopen={() => act('reopen', {})} {rv} {prefs} {line} pending={pending.length} {answering} onanswer={answer} oncheck={check} onundo={() => act('approve', { undo: true })} />{/if}{/snippet}

<!-- Beside the overview and the screens: how it stands, what is shown, and what goes to the agent. -->
{#snippet whichTemplate()}{#if rv}<Select label="Template" class="w-full" value={template === null ? '' : String(template)} options={[{ value: '', label: 'All templates' }, ...rv.templates.map((t, i) => ({ value: String(i), label: t.name }))]} onchange={(v) => ((template = v === '' ? null : Number(v)), template !== null && (screen = { ...screen, t: template, c: 0 }))} />{/if}{/snippet}
{#snippet whichInbox()}{#if rv}<Select label="Inbox" class="w-full" value={inbox} options={[{ value: '', label: 'All inboxes' }, ...rv.inboxes.map((b) => ({ value: b.id, label: b.name }))]} onchange={(v) => (inbox = v)} />{/if}{/snippet}
{#snippet colours(cls: string)}<ul aria-label="Colours" class={['m-0 flex list-none gap-1 p-0 text-2xs text-fg-2', cls]}>{#each KEYS as [tone, text] (tone)}{#if used.includes(tone)}<li class="flex items-center gap-2"><i class="key" data-tone={tone}></i>{text}</li>{/if}{/each}</ul>{/snippet}
{#snippet about()}
  {#if rv}
    <div class="about">
      {@render status(false)}
      {#if rv.templates.length > 1 || (view === 'overview' && rv.inboxes.length > 1)}
        <section aria-label="Shown">
          {#if rv.templates.length > 1}<Row label="Template">{@render whichTemplate()}</Row>{/if}
          {#if view === 'overview' && rv.inboxes.length > 1}<Row label="Inbox">{@render whichInbox()}</Row>{/if}
        </section>
      {/if}
      {#if view === 'overview' && used.length}
        {@render colours('flex-col')}
      {/if}
    </div>
  {/if}
{/snippet}
{#snippet brief()}
  {#if rv}
    <div class="flex flex-col gap-2 border-b border-line px-3.5 py-2.5">
      {@render status(false, true)}
      {#if rv.templates.length > 1 || rv.inboxes.length > 1}<div class="grid grid-cols-2 gap-1.5">
        {#if rv.templates.length > 1}{@render whichTemplate()}{/if}
        {#if rv.inboxes.length > 1}{@render whichInbox()}{/if}
      </div>{/if}
      {#if used.length}{@render colours('flex-row flex-wrap gap-x-3')}{/if}
    </div>
  {/if}
{/snippet}

<div class="ui relative flex h-screen flex-col overflow-hidden bg-ground">
  <AppHeader title="Review" homeHref="/" homeLabel="Open mahMail" onClose={onleave} closeLabel="All reviews" centerFit actionsRow>
    {#snippet crumb()}{#if rv}<Switcher {id} title={rv.title} {prefs} bind:open={switching} {elsewhere} {onreview} {onleave} about="{plural(rv.templates.length, 'template')}, {plural(new Set(rv.templates.flatMap((t) => t.cases)).size, 'case')}, {plural(rv.inboxes.length, 'inbox')}, round {rv.round}" />{/if}{/snippet}
    {#snippet center()}
      {#if rv}
        <div class="max-[820px]:hidden"><Segmented size="sm" label="View" value={view === 'screen' ? 'screens' : view} options={VIEWS} onchange={choose} /></div>
        <div class="hidden max-[820px]:block"><Select label="View" value={view === 'screen' ? 'screens' : view} options={VIEWS} onchange={choose} /></div>
      {/if}
    {/snippet}
    {#snippet actions()}
      {#if rv}
        <IconButton icon="inbox" label="Inbox" class="hidden max-[820px]:inline-flex" aria-pressed={inboxOpen} onclick={() => (inboxOpen = !inboxOpen)} />
        <IconButton icon="settings" label="Layout and settings" aria-pressed={settings} onclick={() => (settings = !settings)} />
        <IconButton icon="panelRight" class="max-[820px]:hidden" label={prefs.side ? 'Hide the sidebar (S)' : 'Show the sidebar (S)'} aria-pressed={prefs.side} onclick={() => set({ side: !prefs.side })} />
        <span class="max-[820px]:hidden"><Button variant="ghost" icon="mail" aria-pressed={chatting} title="What happened, and messages to your agent (M)" onclick={chat}>Timeline{#if news}<span class="rounded-full bg-primary px-1.5 text-2xs text-primary-foreground tabular-nums">{news}</span>{/if}</Button></span>
        <IconButton icon="mail" label="Timeline (M)" class="hidden max-[820px]:inline-flex" aria-pressed={desk.open} onclick={() => (desk.open = !desk.open)} />
        <Button variant="ghost" disabled={rv.drawing || !!rv.closed} onclick={() => (isApproved ? act('approve', { undo: true, ...(template === null ? {} : { t: template }) }) : approve())} title={isApproved ? 'Take it back' : pending.length ? `${plural(pending.length, 'problem')} still open: your agent is told which` : 'Done: nothing more to change'}>{isApproved ? 'Approved' : template === null ? 'Approve' : `Approve ${rv.templates[template].name}`}</Button>
        <Button variant="primary" disabled={!toSend || rv.drawing} title={toSend ? 'Your agents get everything you chose to fix' : 'Choose Fix on a problem, or comment on an email'} onclick={send}>Send{toSend ? ` ${toSend}` : ''}</Button>
      {/if}
    {/snippet}
  </AppHeader>
  {#if !rv}
    {#if error}<EmptyState scene="search" title="No review here" text={error} class="my-auto"><Button onclick={onleave}>All reviews</Button></EmptyState>{/if}
  {:else}
    {#if failed || error}<div class="flex flex-none items-center gap-2 border-b border-line px-3 py-1 text-xs text-danger" role="alert"><span class="flex-1">{failed || error}</span>{#if failed}<IconButton size="sm" icon="close" label="Close" onclick={() => (failed = '')} />{/if}</div>{/if}
    {#if prefs.templates === 'row' && rv.templates.length > 1}
      <nav aria-label="Templates" class="flex flex-none gap-0.5 overflow-x-auto border-b border-line bg-chrome px-1.5 py-1">
        {#each [null, ...rv.templates.keys()] as t (t)}
          {const n = $derived(rv.problems.filter((p) => shown(p, prefs) && folderOf(p) === 'you' && !isSmall(p, prefs) && touches(p, t)).length)}
          <button type="button" data-ds="row" aria-current={template === t ? 'true' : undefined} class="flex h-7 flex-none items-center gap-1 px-2 text-2xs whitespace-nowrap aria-[current]:font-semibold" onclick={() => (template = t)}>{t === null ? 'All templates' : rv.templates[t].name}{#if t !== null && rv.approved.includes(t)}<span class="text-success">Approved</span>{:else if n}<span class="tabular-nums opacity-70">{n}</span>{/if}</button>
        {/each}
      </nav>
    {/if}
    <div class={['relative flex min-h-0 flex-1', chatting && 'talking', prefs.inbox === 'right' && 'flex-row-reverse']}>
      {#if showInbox || inboxOpen}
        <div class={['min-h-0 flex-none flex-col border-line bg-chrome', showInbox ? 'flex' : 'hidden max-[820px]:flex', 'max-[820px]:w-full!', !inboxOpen && 'max-[820px]:hidden']} style="width:{prefs.inboxWidth + (prefs.list === 'column' ? 112 : 0)}px"><Inbox {rv} problems={list} {folder} onfolder={setFolder} {onreview} {selected} onselect={open} {prefs} {act} /></div>
        {#if showInbox}<div class="contents max-[820px]:hidden"><PaneSplitter label="Inbox width" right={prefs.inbox === 'right'} value={prefs.inboxWidth} range={WIDTHS} onmove={(from, by) => set({ inboxWidth: Math.round(Math.min(WIDTHS[1], Math.max(WIDTHS[0], from + by))) })} ondone={(reset) => reset && set({ inboxWidth: DEFAULTS.inboxWidth })} /></div>{/if}
      {/if}
      <main class={['flex min-h-0 min-w-0 flex-1 flex-col', inboxOpen && 'max-[820px]:hidden']}>
        {#if !prefs.side && (rv.drawing || rv.status !== 'reviewing' || (rv.round > 1 && view !== 'problem'))}{@render status(true)}{/if}
        {#if view === 'overview'}
          <div class="flex min-h-0 flex-1 max-[820px]:flex-col">
            <div class="min-h-0 min-w-0 flex-1 overflow-auto"><Overview {rv} problems={list} {template} {inbox} {prefs} onopen={(at) => ((screen = at), (selected = null), (view = 'screen'))} ontemplate={(t) => (template = t)} onused={(t) => (used = t)} /></div>
            {#if prefs.side && !chatting}<Side>{@render about()}</Side>{/if}
          </div>
        {:else if view === 'screens'}
          <div class="flex min-h-0 flex-1 max-[820px]:flex-col">
            <Screens {rv} problems={list} {screen} onscreen={(at) => (screen = at)} onopen={(at) => ((screen = at), (selected = null), (view = 'screen'))} {prefs} {set} top={status} />
          </div>
        {:else if view === 'problem' && !problem}
          <EmptyState scene="review" title={pending.length ? 'Choose a problem' : 'All done'} class="my-auto" />
        {:else}
          {#if problem && !showInbox}
            {const i = $derived(inFolder.findIndex((p) => p.id === selected))}
            <div class="flex flex-none items-center gap-1 border-b border-line bg-chrome px-3 py-1 text-2xs text-fg-3">
              <IconButton size="sm" icon="chevronUp" label="Problem before (K)" disabled={i <= 0} onclick={() => go(-1)} /><IconButton size="sm" icon="chevron" label="Next problem (J)" disabled={i < 0 || i === inFolder.length - 1} onclick={() => go(1)} />
              <span class="ml-1 tabular-nums">{i < 0 ? '' : `${i + 1} of ${inFolder.length}`}</span>
              <span class="flex-1"></span>
              <Segmented size="sm" label="Folder" value={folder} options={FOLDERS.map((f) => ({ value: f.id, label: f.label, title: f.title }))} onchange={(f) => (setFolder(f), queueMicrotask(() => inFolder[0] && open(inFolder[0].id)))} />
            </div>
          {/if}
          <Viewer {rv} p={problem} problems={list} {screen} onscreen={(at) => (screen = at)} onselect={open} {prefs} {set} {every} onevery={(on) => (every = on)} {old} onold={(on) => (old = on)} {act} ondone={done} onfail={(text) => (failed = text)} ontag={goTag} />
        {/if}
      </main>
      {#if chatting}{#key rv.id}<Timeline {prefs} {set} focused={desk.open} top={!desk.open && view === 'overview' ? brief : undefined} onopen={(to, p) => (to !== id ? onreview(to, p) : p ? open(p) : undefined)} {rv} from={view === 'problem' || view === 'screen' ? screen : undefined} {act} ontag={goTag} onmark={(m) => ((screen = m.at), (desk.lit = null), showScreen())} onclose={chat} />{/key}{/if}
      {#if settings}<Settings {prefs} {set} autoSettle={!!rv.options.autoSettle} onauto={(on) => post('/options', { autoSettle: on }).catch((err: Error) => (failed = err.message))} onclose={() => (settings = false)} />{/if}
    </div>
  {/if}
</div>

<style>
  .about {
    padding: 0 !important;
  }
  .about > :global(*) {
    padding: 12px 14px;
  }
  .about > :global(* + *) {
    border-top: 1px solid var(--mj-line);
  }
  /* The conversation is where the sidebar is otherwise. */
  .talking :global(.side) {
    display: none;
  }
  .key {
    width: 11px;
    height: 11px;
    border-radius: 3px;
    background: var(--mj-danger);
  }
  .key[data-tone='every'] {
    background: color-mix(in srgb, var(--mj-danger) 42%, var(--mj-bg));
  }
  .key[data-tone='plan'] {
    background: color-mix(in srgb, var(--mj-override) 40%, var(--mj-bg));
  }
  .key[data-tone='good'] {
    background: color-mix(in srgb, var(--mj-success) 30%, var(--mj-bg));
  }
  .key[data-tone='other'] {
    background: var(--mj-warn);
  }
</style>
