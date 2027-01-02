<!--
  One review. The inbox on the left has what was found, by what happens with it
  next; the rest is a problem, or the emails themselves. It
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
  import { fromStore } from '../src/ui/kit/store';
  import Bar from './Bar.svelte';
  import Inbox from './Inbox.svelte';
  import Screens from './Screens.svelte';
  import Switcher from './Switcher.svelte';
  import { type Line, groupKey, inOrder, matesOf, sameLine } from './groups';
  import { change, home, inFolder as linesIn, keepPlace, pendingOf } from './home.svelte';
  import Settings from './Settings.svelte';
  import Status from './Status.svelte';
  import Viewer from './Viewer.svelte';
  import Timeline from './Timeline.svelte';
  import { desk } from './desk.svelte';
  import { follow, post } from './api';
  import { B, C, FOLDERS, type Folder, T, folderOf, isSmall, opensAt, placesOf, plural, shown, sorted, touches } from './logic';
  import { DEFAULTS, type Prefs, WIDTHS, prefs as store } from './prefs';
  import type { Links } from './App.svelte';
  import { providePage } from './palette';
  import { floatingLayerOpen } from '../src/ui/kit/layers';
  import type { At, Problem, Review, Tag } from './types';

  let { id, links, onleave, onreview }: { id: string; links: Links; onleave: () => void; /** To another review, maybe at one of its problems. */ onreview: (id: string, problem?: string) => void } = $props();

  const live = fromStore(() => store.get(), (f: () => void) => store.subscribe(f));
  const prefs = $derived(live.current);
  const set = (patch: Partial<Prefs>) => void store.set(patch);

  let rv = $state.raw<Review>();
  let error = $state('');
  let failed = $state('');

  type View = 'problem' | 'screens' | 'screen';
  let view = $state<View>('problem');
  const folder = $derived(home.folder);
  const setFolder = (f: Folder) => {
    home.folder = f;
    if (f !== 'you' && !home.sections.has(f)) home.toggle(f);
  };
  let template = $state<number | null>(null);
  let selected = $state<string | null>(null);
  let screen = $state.raw<At>({ t: 0, c: 0, client: '' });
  let every = $state(false);
  /** In Screens: one case in every inbox, rather than every case in one. */
  let wall = $state(false);
  let old = $state(false);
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
    const q = new URLSearchParams({ v: view, ...(view === 'problem' && selected ? { p: selected } : {}), t: String(screen.t), c: String(screen.c), b: screen.client });
    // With its path: the app's page has a <base>, which a bare # would go to.
    history.replaceState(history.state, '', `${location.pathname}#${q}`);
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
      else if (!at.view && prefs.start === 'screens') view = 'screens';
      else begin();
    } else if (round !== news.round || (selected && !news.problems.some((p) => p.id === selected))) {
      // The agent answered: what it did is what to look at.
      if (round !== news.round) ((every = prefs.check === 'all'), (old = false), setFolder('you'));
      if (selected && !news.problems.some((p) => p.id === selected)) (selected = null);
    }
    // Still being drawn, or all done until now: the first one that waits.
    if (!first && view === 'problem' && !selected && !news.closed) begin();
  }
  function begin() {
    const was = inboxOpen;
    if (pending[0]) open(pending[0].id);
    // In a narrow window the list comes first.
    inboxOpen = was;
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
    const at = opensAt(p, rv!.round, screen, template);
    selected = pid;
    old = false;
    if (at) screen = at;
    if (rv!.round > 1) every = prefs.check === 'all';
    view = 'problem';
    inboxOpen = false;
    if (p.unread) void act('seen', { id: pid });
    desk.lit = null;
    // What is open can be seen in the list.
    if (folderOf(p) === 'you') home.fold(p.group ? [id, groupKey(id, p)] : [id], false);
    if (prefs.list === 'sections') setFolder(folderOf(p));
  }
  const inFolder = $derived(list.filter((p) => folderOf(p) === folder && !(isSmall(p, prefs) && folderOf(p) === 'you')));
  /** As the list has them: groups first, and on into the other reviews of it. */
  const lines = $derived(inOrder(id, list, folder, prefs));
  const openLine = (l: Line) => (l.of === id ? open(l.p.id) : (home.walk(id, l.of), onreview(l.of, l.p.id)));
  const here = (l: Line) => l.of === id && l.p.id === selected;
  function go(by: number) {
    const i = lines.findIndex(here);
    const to = lines[i < 0 ? (by > 0 ? 0 : lines.length - 1) : i + by];
    if (to) openLine(to);
  }
  /** The next one that waits, found before the decided one leaves the list: of its group, else of this review. */
  const ahead = $derived.by((): Line | null => {
    const waiting = inOrder(id, list, 'you', prefs);
    const mates = problem ? matesOf(id, problem, list) : [];
    const mine = waiting.filter((l) => here(l) || (mates.length ? mates.some((m) => sameLine(m, l)) : l.of === home.base(id)));
    const i = mine.findIndex(here);
    return (i < 0 ? mine : [...mine.slice(i + 1), ...mine.slice(0, i)])[0] ?? null;
  });
  let waitsFor: Line | null = null;
  $effect(() => {
    if (ahead && !here(ahead) && problem && folderOf(problem) === 'you') waitsFor = ahead;
  });
  /** `all`: with everything else of its group. */
  function done(all = false) {
    if (!prefs.nextAuto) return;
    const mates = all && problem ? matesOf(id, problem, list) : [];
    const next = all ? (inOrder(id, list, 'you', prefs).find((l) => !here(l) && l.of === home.base(id) && !mates.some((m) => sameLine(m, l))) ?? null) : waitsFor;
    waitsFor = null;
    if (next && !here(next)) openLine(next);
    else if (!pending.some((p) => p.id !== selected)) ((selected = null), prefs.list !== 'sections' && queued && setFolder('queued'));
  }

  function onkeydown(e: KeyboardEvent) {
    const el = e.target as HTMLElement;
    if (e.ctrlKey || e.metaKey || e.altKey || !rv || e.defaultPrevented || floatingLayerOpen()) return;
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
      '[': () => stepInbox(-1),
      ']': () => stepInbox(1),
      a: () => rv!.inboxes.length > 1 && setAll(!all),
      x: () => set({ xray: !prefs.xray }),
      d: () => set({ dark: !prefs.dark }),
      s: () => set({ side: !prefs.side }),
      b: () => rv!.round > 1 && (!every && prefs.compare !== 'flick' && !prefs.xray ? set({ compare: 'flick' }) : undefined, (old = !old)),
      f: () => problem && ['new', 'check'].includes(problem.state) && document.querySelector<HTMLElement>('[data-note]')?.focus(),
      i: () => problem?.state === 'new' && act('decide', { id: problem.id, decision: 'fine' }).then((ok) => ok && done()),
      e: () => e.shiftKey ? !rv!.closed && archive(id) : problem && (problem.state === 'settled' ? act('unsettle', { id: problem.id }) : act('settle', { id: problem.id }).then((ok) => ok && done())),
      z: () => document.querySelector<HTMLElement>('[data-snooze]')?.click(),
      r: () => (switching = !switching),
      '{': () => stepSpace(-1),
      '}': () => stepSpace(1),
      c: () => desk.view?.compare(),
      m: chat,
      u: () => problem && act('seen', { id: problem.id, unread: true }),
      Escape: () => view === 'screen' && (view = 'screens'),
    };
    const run = quick[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!run || (e.key.startsWith('Arrow') && view === 'screens' && !wall)) return;
    e.preventDefault();
    run();
  }
  const stepSpace = (by: number) => {
    const to = home.beside(id, by);
    if (to) ((home.all && home.showAll(false)), onreview(to));
  };
  function stepCase(by: number) {
    if (!rv) return;
    if (!cases.length) return;
    const c = cases[(cases.indexOf(screen.c) + by + cases.length) % cases.length];
    const has = clientsIn(c);
    screen = { ...screen, c, client: !has.length || has.includes(screen.client) ? screen.client : has[0] };
  }
  /** Where the problem is, or was: what the arrows go through, and what the bar doesn't dim. */
  const places = $derived(problem ? [...placesOf(problem), ...(problem.before ?? [])] : []);
  /** The inboxes that have it in a case. */
  const clientsIn = (c: number) => rv!.inboxes.map((b) => b.id).filter((b) => places.some((a) => a[T] === screen.t && a[C] === c && a[B] === b));
  const cases = $derived.by(() => {
    const has = [...new Set(places.filter((a) => a[T] === screen.t).map((a) => a[C]))].sort((a, b) => a - b);
    return has.length ? has : (rv?.templates[screen.t].cases.map((_, i) => i) ?? []);
  });
  const all = $derived(view === 'screens' ? wall : every);
  const setAll = (on: boolean) => void (view === 'screens' ? (wall = on) : (every = on));
  /** The next inbox that has the problem; without one, the next. After the last one the first. */
  function stepInbox(by: number) {
    if (!rv) return;
    const has = clientsIn(screen.c);
    const ids = has.length ? has : rv.inboxes.map((b) => b.id);
    const i = ids.indexOf(screen.client);
    if (!all || i < 0) screen = { ...screen, client: i < 0 ? ids.at(by > 0 ? 0 : -1)! : ids[(i + by + ids.length) % ids.length] };
    setAll(false);
  }

  $effect(() => {
    document.title = `${pending.length ? `(${pending.length}) ` : ''}${rv?.title ?? 'Review'} · Review · mahMail`;
  });
  const approve = () => act('approve', template === null ? {} : { t: template });
  const isApproved = $derived(!!rv && (template === null ? rv.status === 'approved' : rv.approved.includes(template)));
  const showInbox = $derived(prefs.inbox !== 'hidden');
  /** One session, one Send: everything that was decided, in every review of it. */
  const ready = $derived(home.everything(id).filter((b) => b.id !== id && !b.drawing && linesIn(b, 'queued', prefs).length));
  const toSend = $derived(queued + ready.reduce((n, b) => n + linesIn(b, 'queued', prefs).length, 0));
  async function send() {
    if (queued && !(await act('send', {}))) return;
    try {
      for (const b of ready) await change(b.id, 'send');
      if (prefs.list !== 'sections') setFolder('agent');
    } catch (err) {
      failed = (err as Error).message;
    }
  }
  /** Out of the list; of the one that is open, on to the next that waits. */
  async function archive(of: string) {
    const to = of === id ? home.next(id, prefs)?.id : undefined;
    try {
      await change(of, 'close');
    } catch (err) {
      return void (failed = (err as Error).message);
    }
    if (to) onreview(to);
    else if (of === id) ((selected = null), (view = 'problem'));
  }
  const news = $derived((rv?.talk?.filter((m) => m.unread).length ?? 0) + home.everything(id).reduce((n, b) => n + (b.id === id ? 0 : b.news), 0));
  const chat = () => void (desk.open = !desk.open);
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
  async function answer() {
    answering = true;
    await act('answer', {});
    answering = false;
  }
  $effect(() => providePage({
    get rv() { return rv; },
    get prefs() { return prefs; },
    get problem() { return problem; },
    get list() { return list; },
    get view() { return view; },
    get screen() { return screen; },
    get cases() { return cases; },
    get places() { return places; },
    get every() { return all; },
    get old() { return old; },
    get toSend() { return toSend; },
    get approved() { return isApproved; },
    get news() { return news; },
    get settings() { return settings; },
    set, act, open, go, send, stepCase, stepInbox, stepSpace, chat,
    review: onreview,
    all: onleave,
    close: links.onClose,
    setEvery: setAll,
    setOld: (on) => void (old = on),
    setView: choose,
    setScreen: (at) => ((screen = at), view === 'screens' || setAll(false)),
    setSettings: (on) => void (settings = on),
    approve: (undo) => act('approve', { ...(undo ? { undo: true } : {}), ...(template === null ? {} : { t: template }) }),
    archive: () => archive(id),
    note: () => document.querySelector<HTMLElement>('[data-note]')?.focus(),
  }));
  /** Alt over an email measures it, as in Studio. Alone it would open the browser's menu. */
  let over = false;
  const onalt = (e: KeyboardEvent) => {
    if (e.key !== 'Alt') return void (desk.alt = false);
    if (e.type === 'keyup') desk.alt = false;
    else if (!e.ctrlKey && !e.metaKey && over) ((desk.alt = true), e.preventDefault());
  };
  const VIEWS: { value: View; label: string }[] = [{ value: 'problem', label: 'Problems' }, { value: 'screens', label: 'Screens' }];
  const choose = (v: View) => {
    view = v;
    inboxOpen = false;
    if (v === 'problem') {
      const p = list.find((q) => q.id === selected) ?? pending[0] ?? list[0];
      if (p) open(p.id);
    }
  };
</script>

<svelte:window {onkeydown} onkeydowncapture={onalt} onkeyupcapture={onalt} onpointermovecapture={(e) => desk.alt && !e.altKey && (desk.alt = false)} onblur={() => (desk.alt = false)} />

{#snippet status(line: boolean)}{#if rv}<Status {next} onnext={(to) => onreview(to)} onreopen={() => act('reopen', {})} {rv} {prefs} {line} pending={pending.length} {answering} onanswer={answer} onundo={() => act('approve', { undo: true })} />{/if}{/snippet}

<div class="ui relative flex h-full flex-col overflow-hidden bg-ground">
  <AppHeader title="Review" icon="review" {...links} centerFit centerFirm actionsRow>
    {#snippet crumb()}{#if rv}<Switcher {id} title={rv.title} {prefs} bind:open={switching} {elsewhere} {onreview} {onleave} about="{plural(rv.templates.length, 'template')}, {plural(new Set(rv.templates.flatMap((t) => t.cases)).size, 'case')}, {plural(rv.inboxes.length, 'inbox')}, round {rv.round}" />{/if}{/snippet}
    {#snippet center()}
      {#if rv}
        <div class="max-[820px]:hidden"><Segmented size="sm" label="View" value={view === 'screen' ? 'screens' : view} options={VIEWS} onchange={choose} /></div>
        <IconButton icon="grid" label="Every screen" class="hidden max-[820px]:inline-flex" aria-pressed={view !== 'problem'} onclick={() => choose(view === 'problem' ? 'screens' : 'problem')} />
      {/if}
    {/snippet}
    {#snippet actions()}
      {#if rv}
        <IconButton icon="inbox" label="Inbox" class="hidden max-[820px]:inline-flex" aria-pressed={inboxOpen} onclick={() => (inboxOpen = !inboxOpen)} />
        <IconButton icon="settings" label="Layout and settings" aria-pressed={settings} onclick={() => (settings = !settings)} />
        <span class="max-[820px]:hidden"><Button variant="ghost" aria-pressed={desk.open} title="What happened, and messages to your agent (M)" onclick={chat}>Timeline{#if news}<span class="rounded-full bg-primary px-1.5 text-2xs text-primary-foreground tabular-nums">{news}</span>{/if}</Button></span>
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
    <div class={['relative flex min-h-0 flex-1', desk.open && 'talking', prefs.inbox === 'right' && 'flex-row-reverse']}>
      {#if showInbox || inboxOpen}
        <div class={['min-h-0 flex-none flex-col border-line bg-chrome', showInbox ? 'flex' : 'hidden max-[820px]:flex', 'max-[820px]:w-full!', !inboxOpen && 'max-[820px]:hidden']} style="width:{prefs.inboxWidth + (prefs.list === 'column' ? 112 : 0)}px"><Inbox {rv} problems={list} {folder} onfolder={setFolder} {onreview} {selected} onselect={open} {prefs} {act} onarchive={archive} onall={onleave} /></div>
        {#if showInbox}<div class="contents max-[820px]:hidden"><PaneSplitter label="Inbox width" right={prefs.inbox === 'right'} value={prefs.inboxWidth} range={WIDTHS} onmove={(from, by) => set({ inboxWidth: Math.round(Math.min(WIDTHS[1], Math.max(WIDTHS[0], from + by))) })} ondone={(reset) => reset && set({ inboxWidth: DEFAULTS.inboxWidth })} /></div>{/if}
      {/if}
      <main class={['flex min-h-0 min-w-0 flex-1 flex-col', inboxOpen && 'max-[820px]:hidden']} onpointerenter={() => (over = true)} onpointerleave={() => (over = false)}>
        {#if (!prefs.side || view === 'screens') && (view !== 'problem' || problem) && (rv.drawing || rv.status !== 'reviewing' || (rv.round > 1 && view !== 'problem'))}{@render status(true)}{/if}
        {#if view === 'screens'}
          <Screens {rv} problems={list} {screen} every={wall} onopen={(at) => ((screen = at), (selected = null), (every = false), (view = 'screen'))} {prefs} />
        {:else if view === 'problem' && !problem}
          <div class="m-auto w-72 p-4 text-center text-xs">{@render status(false)}</div>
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
      {#if desk.open}{#key rv.id}<Timeline {prefs} onopen={(to, p) => (to !== id ? onreview(to, p) : p ? open(p) : undefined)} {rv} from={view === 'problem' || view === 'screen' ? screen : undefined} {act} ontag={goTag} onmark={(m) => ((screen = m.at), (desk.lit = null), showScreen())} onclose={chat} />{/key}{/if}
      {#if settings}<Settings {prefs} {set} autoSettle={!!rv.options.autoSettle} onauto={(on) => post('/options', { autoSettle: on }).catch((err: Error) => (failed = err.message))} onclose={() => (settings = false)} />{/if}
    </div>
    <Bar {rv} {prefs} {set} {view} {screen} onscreen={(at) => (screen = at)} {places} {cases} onstep={stepCase} every={all} onevery={setAll} {old} onold={(on) => (old = on)} />
  {/if}
</div>

<style>
  /* The conversation is where the sidebar is otherwise. */
  .talking :global(.side) {
    display: none;
  }
</style>
