<!-- /review: every review on this computer, by project: what needs the person, what agents have, what is done. -->
<script lang="ts">
  import { context, tidy } from '../src/core/contextMenu';
  import { fromStore } from '../src/ui/kit/store';
  import AppHeader from '../src/ui/kit/AppHeader.svelte';
  import Button from '../src/ui/kit/Button.svelte';
  import EmptyState from '../src/ui/kit/EmptyState.svelte';
  import IconButton from '../src/ui/kit/IconButton.svelte';
  import Menu from '../src/ui/kit/Menu.svelte';
  import MenuRow from '../src/ui/kit/MenuRow.svelte';
  import SearchField from '../src/ui/kit/SearchField.svelte';
  import Segmented from '../src/ui/kit/Segmented.svelte';
  import TextInput from '../src/ui/kit/TextInput.svelte';
  import { post } from './api';
  import { STAGES, type Stage, change, home, inFolder, isLost, isOver, isThere, pendingOf, saysOf, stageOf, wakeText, whoText } from './home.svelte';
  import { plural, sorted } from './logic';
  import { prefs as store } from './prefs';
  import type { Brief } from './types';
  import { ago } from './words';

  let { onopen }: { onopen: (id: string, problem?: string) => void } = $props();
  const live = fromStore(() => store.get(), (f: () => void) => store.subscribe(f));
  const prefs = $derived(live.current);

  let error = $state('');
  let busy = $state(false);
  let search = $state('');
  let asked = $state<Stage | 'all' | null>(null);
  /** Asked about once more before they are gone. */
  let doomed = $state.raw<Brief[]>([]);
  let naming = $state.raw<{ what: 'title' | 'project' | 'move'; of: string } | null>(null);
  let name = $state('');
  let menu = $state.raw<{ of: Brief; at: HTMLElement } | null>(null);

  const all = $derived(home.list ?? []);
  const count = (s: Stage) => all.filter((b) => stageOf(b) === s).length;
  /** Opens with what there is to do. */
  const stage = $derived(asked ?? (count('you') ? 'you' : count('agent') ? 'agent' : 'all'));
  const q = $derived(search.trim().toLowerCase());
  const shown = $derived(all.filter((b) => (q ? [b.title, b.project, whoText(b), ...b.templates, ...b.problems.map((p) => p.title)].join(' ').toLowerCase().includes(q) : stage === 'all' || stageOf(b) === stage)));
  const groups = $derived.by(() => {
    const out = new Map<string, Brief[]>();
    for (const b of shown) out.set(b.project, [...(out.get(b.project) ?? []), b]);
    return [...out].map(([project, list]) => ({ project, list }));
  });
  const projects = $derived([...new Set(all.map((b) => b.project))]);

  const run = async (job: () => Promise<unknown>) => {
    error = '';
    try {
      await job();
    } catch (err) {
      error = (err as Error).message;
    }
  };
  const each = (list: Brief[], action: string) => run(async () => void (await Promise.all(list.map((b) => change(b.id, action)))));
  async function example() {
    busy = true;
    await run(async () => onopen((await post<{ id: string }>('/example')).id));
    busy = false;
  }
  const remove = () => each(doomed, 'remove').then(() => (doomed = []));
  const copy = (b: Brief) => run(async () => navigator.clipboard.writeText(wakeText(b)));
  const rename = (what: NonNullable<typeof naming>['what'], of: string, now: string) => {
    naming = { what, of };
    name = now;
  };
  async function named() {
    const n = naming;
    const to = name.trim();
    naming = null;
    if (!n || !to) return;
    if (n.what === 'project') {
      if (to !== n.of) await run(() => post('/project', { from: n.of, to }));
    } else await run(() => change(n.of, 'about', n.what === 'title' ? { title: to } : { project: to }));
  }
  const focus = (el: HTMLElement) => el.querySelector('input')?.select();
  const actions = (b: Brief) => [
    { label: 'Rename', icon: 'tText' as const, run: () => rename('title', b.id, b.title) },
    { label: 'Move to another project', icon: 'folder' as const, run: () => rename('move', b.id, b.project) },
    { label: 'Copy the words for an agent', icon: 'copy' as const, run: () => copy(b) },
    isOver(b) ? { label: 'Reopen', icon: 'undo' as const, run: () => change(b.id, b.closed ? 'reopen' : 'approve', { undo: true }) } : { label: 'Close', icon: 'check' as const, run: () => each([b], 'close') },
    { label: 'Delete', icon: 'trash' as const, danger: true, run: () => (doomed = [b]) },
  ];
  const ofProject = (project: string, list: Brief[]) => {
    const ready = list.filter((b) => !b.drawing && inFolder(b, 'queued', prefs).length);
    const over = all.filter((b) => b.project === project && isOver(b));
    return tidy([
      { label: project, title: true },
      { label: 'Rename the project', icon: 'tText', run: () => rename('project', project, project) },
      ready.length > 0 && { label: `Send what is decided, in ${plural(ready.length, 'review')}`, icon: 'send', run: () => each(ready, 'send') },
      over.length > 0 && { label: `Delete ${plural(over.length, 'review')} that ${over.length === 1 ? 'is' : 'are'} done`, icon: 'trash', danger: true, run: () => (doomed = over) },
    ]);
  };
  /** What is wrong, before everything else about it. */
  const issues = (b: Brief) => sorted(pendingOf(b, prefs), 'severity');
  const ASK = 'Open a review of this email in mahMail (email_review_create), with every test case, and give me the link.';
</script>

{#snippet field(label: string)}
  <form class="min-w-0 flex-1 py-1.5" {@attach focus} onsubmit={(e) => (e.preventDefault(), named())}>
    <TextInput class="w-full max-w-90" bind:value={name} aria-label={label} list={naming?.what === 'move' ? 'projects' : undefined} onblur={named} onkeydown={(e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), (naming = null))} />
  </form>
{/snippet}

<div class="ui flex h-screen flex-col bg-ground">
  <AppHeader title="Review" icon="check" homeHref="/" homeLabel="Open mahMail" onClose={() => (location.href = '/')} closeLabel="Back to mahMail" />
  <main class="min-h-0 flex-1 overflow-y-auto">
    <div class="mx-auto max-w-230 px-6 py-5 text-xs">
      {#if error || home.error}<p class="mb-3 text-danger" role="alert">{error || home.error}</p>{/if}
      {#if all.length}
        <div class="mb-4 flex flex-wrap items-center gap-2">
          <Segmented size="sm" label="Shown" value={q ? 'all' : stage} options={[...STAGES.map((s) => ({ value: s.id, label: `${s.label}${count(s.id) ? ` ${count(s.id)}` : ''}`, title: s.title })), { value: 'all' as const, label: 'All' }]} onchange={(v) => ((asked = v), (search = ''))} />
          <div class="ml-auto w-52"><SearchField bind:value={search} placeholder="Title, project or problem" aria-label="Search the reviews" /></div>
          <Button icon="eye" disabled={busy} onclick={example}>{busy ? 'Drawing…' : 'Try an example'}</Button>
        </div>
        {#if doomed.length}
          <div class="mb-4 flex items-center gap-2" role="alertdialog" aria-label="Delete"><p class="flex-1 text-fg">Delete {doomed.length === 1 ? `“${doomed[0].title}”` : plural(doomed.length, 'review')}? The emails stay; the decisions and pictures go.</p><Button onclick={() => (doomed = [])}>Keep</Button><Button variant="danger" onclick={remove}>Delete</Button></div>
        {/if}
        {#each groups as g (g.project)}
          <section class="mb-5" aria-label={g.project}>
            <div class="flex h-8 items-center gap-2 border-b border-line" {@attach context(() => ofProject(g.project, g.list))}>
              {#if naming?.what === 'project' && naming.of === g.project}{@render field('Name of the project')}
              {:else}<h2 class="truncate-1 font-semibold text-fg-2"><button type="button" class="hover:underline" title="Rename the project" onclick={() => rename('project', g.project, g.project)}>{g.project}</button></h2><span class="text-2xs text-fg-3">{plural(g.list.length, 'review')}</span>{/if}
              <span class="flex-1"></span>
              {#if g.list.filter((b) => inFolder(b, 'queued', prefs).length && !b.drawing).length > 1}<Button size="sm" title="What you decided in these reviews goes to their agents" onclick={() => each(g.list.filter((b) => inFolder(b, 'queued', prefs).length && !b.drawing), 'send')}>Send all</Button>{/if}
            </div>
            <ul class="m-0 list-none p-0">
              {#each g.list as b (b.id)}
                {const st = $derived(saysOf(b, prefs, home.now))}
                {const top = $derived(issues(b))}
                {const who = $derived(whoText(b))}
                <li class="group flex items-center gap-1 border-b border-line hover:bg-hover" {@attach context(() => tidy([{ label: b.title, title: true }, ...actions(b)]))}>
                  {#if naming && naming.what !== 'project' && naming.of === b.id}<div class="flex flex-1 items-center gap-2 px-2"><span class="text-fg-3">{naming.what === 'move' ? 'Project' : 'Title'}</span>{@render field(naming.what === 'move' ? 'Project' : 'Title')}</div>
                  {:else}
                    <a href="/review/{b.id}" class="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] gap-x-4 px-2 py-2 no-underline!" onclick={(e) => !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.preventDefault(), onopen(b.id))}>
                      <span class="truncate-1 font-semibold text-fg">{b.title}</span>
                      <span class={['text-right tabular-nums', st.tone]}>{st.text}</span>
                      <span class="truncate-1 text-fg-2" title={top.map((p) => p.title).join('\n')}>{top.length ? top.slice(0, 2).map((p) => p.title).join(' · ') : `${plural(b.templates.length, 'template')}, ${plural(b.cases, 'case')}, ${plural(b.inboxes, 'inbox')}`}{top.length > 2 ? ` · ${top.length - 2} more` : ''}</span>
                      <span class="truncate-1 max-w-100 text-right max-[820px]:max-w-60 text-2xs text-fg-3" title={who}>{[who, !isOver(b) && isThere(b, home.now) && b.status === 'reviewing' && !b.drawing ? 'waiting for you' : '', ago(b.updated, home.now)].filter(Boolean).join(' · ')}</span>
                    </a>
                    {#if isLost(b, home.now)}<Button size="sm" icon="copy" title={wakeText(b)} onclick={() => copy(b)}>Words for an agent</Button>{/if}
                    <IconButton size="sm" icon="more" label="More" aria-haspopup="menu" class="mr-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100" onclick={(e: MouseEvent) => (menu = { of: b, at: e.currentTarget as HTMLElement })} />
                  {/if}
                </li>
              {/each}
            </ul>
          </section>
        {:else}<p class="py-6 text-fg-3">{q ? 'Nothing found.' : stage === 'you' ? 'Nothing needs you right now.' : stage === 'agent' ? 'No agent is at work.' : 'Nothing here yet.'}</p>{/each}
        <p class="text-2xs text-fg-3">A new one starts with your agent: “{ASK}”</p>
        <datalist id="projects">{#each projects as p (p)}<option value={p}></option>{/each}</datalist>
      {:else if home.list}
        <EmptyState scene="review" title="Go through emails with your agent" text="It opens a review, you say what to fix and what is fine, and you see before and after when it is done.">
          <Button variant="primary" icon="eye" disabled={busy} onclick={example}>{busy ? 'Drawing 128 screens…' : 'Try an example'}</Button>
        </EmptyState>
        <p class="mx-auto max-w-110 text-center text-fg-3">Ask your agent: “{ASK}”</p>
      {/if}
    </div>
  </main>
</div>

<Menu bind:open={() => !!menu, (on) => on || (menu = null)} anchor={menu?.at} label="This review">
  {#if menu}{#each actions(menu.of) as a (a.label)}<MenuRow icon={a.icon} label={a.label} onclick={() => ((menu = null), void a.run())} />{/each}{/if}
</Menu>
