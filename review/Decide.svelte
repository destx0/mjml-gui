<!--
  What to do about one problem: Fix (how, and where), Fine, and after the
  agent's answer Good or Send back; what was said about it so far. In the
  sidebar what is wrong is on top and the answer stays at the bottom, with what
  else the sidebar has (`children`) between them; or all of it is a bar below the email.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { toast } from '../src/workspace/ui/kit';
  import { innerHeight } from 'svelte/reactivity/window';
  import Button from '../src/ui/kit/Button.svelte';
  import IconButton from '../src/ui/kit/IconButton.svelte';
  import Icon from '../src/ui/kit/Icon.svelte';
  import Select from '../src/ui/kit/Select.svelte';
  import Changes from './Changes.svelte';
  import Composer from './Composer.svelte';
  import Map from './Map.svelte';
  import Said from './Said.svelte';
  import Shown from './Shown.svelte';
  import SnoozeMenu from './SnoozeMenu.svelte';
  import { type Answer, desk } from './desk.svelte';
  import { change, home } from './home.svelte';
  import { matesOf } from './groups';
  import { type Until, snoozeText } from './snooze';
  import { type NumberedMark, numbered, plural, screensOf, showFor } from './logic';
  import type { Prefs } from './prefs';
  import type { At, Edit, Problem, Review, Scope, Tag } from './types';
  import { TONE, WHO, statusOf } from './words';

  type Props = {
    rv: Review;
    p: Problem;
    screen: At;
    prefs: Prefs;
    beside: boolean;
    act: (action: string, body: object) => Promise<boolean>;
    /** Decided: on to the next. */
    ondone: (all?: boolean) => void;
    lit: number | null;
    /** Tried in the Inspector and not sent: they go with a Fix. */
    tried: Edit[];
    oninspect?: () => void;
    /** To the place in the email the agent points at. */
    onmark: (m: NumberedMark) => void;
    ontag: (g: Tag) => void;
    /** The same problem on another screen. */
    onat: (at: At) => void;
    set: (patch: Partial<Prefs>) => void;
    /** Every inbox of the case is shown. */
    every: boolean;
    children?: Snippet;
  };
  let { rv, p, screen, prefs, beside, act, ondone, lit, tried, oninspect, onmark, ontag, onat, set, every, children }: Props = $props();

  // Another problem is another instance (a {#key} around it): what it starts with is read once.
  // svelte-ignore state_referenced_locally
  let note = $state(p.state === 'queued' ? { text: p.note ?? '', tags: p.tags ?? [], pictures: p.pictures ?? [] } : { text: '', tags: [], pictures: [] });
  // svelte-ignore state_referenced_locally
  let scope = $state<Scope>(p.decision || p.who === 'you' ? p.scope : prefs.scope);
  // svelte-ignore state_referenced_locally
  let sync = $state(p.decision ? p.sync : prefs.sync);
  let all = $state<boolean>();
  const wholeThread = $derived(all ?? prefs.thread === 'all');

  const st = $derived(statusOf(p));
  const good = $derived(p.verdict?.kind === 'fixed' || p.verdict?.kind === 'changed');
  const again = $derived(!!p.verdict || !!p.change);
  const open = $derived(p.state === 'new' || p.state === 'check' || p.state === 'queued');
  const scopes = $derived([
    { value: 'all' as const, label: `Everywhere (${plural(screensOf(p), 'screen')})` },
    { value: 'template' as const, label: `Only ${rv.templates[screen.t].name}` },
    { value: 'case' as const, label: `Only “${rv.templates[screen.t].cases[screen.c]}”` },
  ]);
  /** mahMail's own check is the line below the title already. */
  const said = $derived(wholeThread ? p.thread : p.thread.filter((m) => m.round === p.thread.at(-1)?.round && m.who === 'agent').slice(-1));

  /** What is wrong in full: the agent's words, or what mahMail measured. */
  const about = $derived(p.detail || [...new Set(p.details)].filter((d) => d && d !== p.title).slice(0, 3).join('\n'));
  const show = $derived(showFor(p, rv.round));

  /** The others of its group that wait too: one answer for all of them, when that is ticked. */
  const mates = $derived(matesOf(rv.id, p, rv.problems));
  let whole = $state(false);
  const many = $derived(whole && mates.length > 0);
  async function toMates(action: string, body: object) {
    const { pictures, tags, edits: _edits, from: _from, ...rest } = body as Record<string, unknown>;
    for (const l of mates) {
      if (action === 'decide' && rest.decision === 'fine' && l.p.state !== 'new') await (l.of === rv.id ? act('settle', { id: l.p.id }) : change(l.of, 'settle', { id: l.p.id }));
      // Pictures and tags are of this review.
      else if (l.of === rv.id) await act(action, { ...rest, ...(action === 'decide' ? { pictures, tags, scope: 'all' } : {}), id: l.p.id });
      else await change(l.of, action, { ...rest, ...(action === 'decide' ? { scope: 'all' } : {}), id: l.p.id });
    }
  }
  /** This one, and with it the rest of the group. */
  const both = async (action: string, body: object) => {
    const all = many;
    const rest = all ? toMates(action, body) : undefined;
    const ok = await act(action, { ...body, id: p.id });
    await rest?.catch((err: Error) => toast(err.message, { kind: 'error' }));
    return ok ? { all } : null;
  };
  const decide = async (decision: 'fix' | 'fine' | null, next = true) => {
    const said = await both('decide', { decision, note: note.text, tags: $state.snapshot(note.tags), pictures: $state.snapshot(note.pictures), scope, sync, ...(decision === 'fix' && tried.length ? { edits: tried } : {}), from: { t: screen.t, c: screen.c } });
    if (said && next) ondone(said.all);
  };
  const settle = async () => {
    const said = await both('settle', {});
    if (said) ondone(said.all);
  };
  let choosing = $state(false);
  let clock = $state<HTMLElement | null>();
  const snooze = async (until: Until | null) => {
    const said = await both(until === null ? 'unsnooze' : 'snooze', { until });
    if (said && until !== null) ondone(said.all);
  };
  const edits = $derived(tried.length ? tried : p.state === 'queued' ? (p.edits ?? []) : []);
  /** A low window: the problem and its map come before an empty field, which grows as one writes. */
  const low = $derived((innerHeight.current ?? 900) < 640);
  /** The buttons below, for the command palette. */
  const answers = $derived.by((): Answer => {
    const waits = p.state === 'new' || p.state === 'check';
    return {
      ...(waits ? { fix: { title: p.state === 'check' || p.change ? 'Send it back' : 'Fix this problem', run: () => decide('fix') }, snooze } : {}),
      ...(p.state === 'new' ? { fine: () => decide('fine') } : {}),
      ...(p.state === 'queued' ? { takeBack: p.who === 'you' && !p.thread.length ? { title: 'Delete this comment', run: () => act('drop', { id: p.id }) } : { title: 'Take back what I decided', run: () => decide(null, false) } }
        : p.state === 'settled' ? { settle: { title: 'Unsettle this problem', run: () => act('unsettle', { id: p.id }) } }
        : p.state !== 'new' ? { settle: { title: 'Settle this problem', run: settle } } : {}),
    };
  });
  $effect(() => {
    desk.answer = answers;
    return () => (desk.answer = null);
  });
  const wide = $derived(beside ? 'flex-1' : '');
</script>

{#snippet wrong()}
  <!-- What is wrong comes first, and is the easiest to read of all that is here. -->
  {#if p.group}<p class="mb-1 flex items-center gap-1.5 text-2xs text-fg-3" title="Alike problems, one after the other (J and K)"><Icon name="group" size={12} class="flex-none" /><span class="truncate-1">{p.group}</span>{#if mates.length}<span class="flex-none tabular-nums">{mates.length} more</span>{/if}</p>{/if}
  <h2 class="title font-semibold text-fg [overflow-wrap:anywhere]">{p.title}</h2>
  {#if about && about !== st.text && !p.change}<p class="issue mt-1 whitespace-pre-line text-fg [overflow-wrap:anywhere]">{about}</p>{/if}
  {#if p.at.length}<div class={['mt-2', !beside && 'max-h-36 max-w-100 overflow-y-auto']}><Map {rv} {p} {screen} {every} open={prefs.map} ontoggle={() => set({ map: !prefs.map })} {onat} /></div>{/if}
  {#if st.tone !== 'none' || !open || p.snoozed || p.thread.length > said.length || all !== undefined}<p class="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-2xs text-fg-3">
    {#if st.icon === 'spinner'}<Icon name="spinner" size={12} class="animate-spin" />{/if}{#if !p.snoozed || st.tone !== 'none'}<span class={TONE[st.tone]} title={p.change ? 'Nobody asked for it' : undefined}>{st.text}</span>{/if}{#if p.snoozed}<span>{snoozeText(p, home.now)}</span>{/if}
    {#if p.thread.length > 1 && (all !== undefined || p.thread.length > said.length)}<button type="button" class="underline-offset-2 hover:text-fg hover:underline" onclick={() => (all = !wholeThread)}>{wholeThread ? 'Less' : 'Earlier'}</button>{/if}
  </p>{/if}
  {#if said.length}
    <ol class={['m-0 mt-2 flex list-none p-0 flex-col gap-1.5', !beside && 'max-h-20 overflow-y-auto']} aria-label="Conversation">
      {#each said as m, i (i)}<li class={['whitespace-pre-line [overflow-wrap:anywhere]', m.who === 'mahmail' ? 'text-fg-3' : 'issue text-fg']}>{#if wholeThread}<span class="text-fg-3">{WHO[m.who]}:</span> {/if}<Said {rv} text={m.text} tags={m.tags} pictures={m.pictures} {ontag} />{#if m.edits?.length}<div class="mt-1"><Changes edits={m.edits} /></div>{/if}{#if m.show && m.show !== show}<Shown id={rv.id} show={{ ...m.show, marks: [] }} marks={[]} {onmark} />{/if}</li>{/each}
    </ol>
  {/if}
  {#if show}<div class={[!beside && 'max-h-28 overflow-y-auto']}><Shown id={rv.id} {show} marks={numbered(show)} {lit} {onmark} /></div>{/if}
{/snippet}

{#snippet answer()}
  {#if edits.length && open}<div class={[beside ? 'mb-2.5 max-h-40 overflow-y-auto' : 'mt-2.5', !beside && 'max-h-20 overflow-y-auto']}><h3 class="mb-1 text-2xs text-fg-3">Your changes</h3><Changes {edits} /></div>{/if}

  <div class={['flex gap-2', beside ? 'flex-col' : 'mt-2.5 flex-wrap items-center']}>
    {#if open}
      <div class={beside ? 'w-full' : 'min-w-60 flex-1'}><Composer {rv} bind:draft={note} note rows={!beside ? 2 : low ? 4 : 7} placeholder={again && good ? 'Not good? Say why' : 'How to fix it, and what your agent should know'} label="What your agent should do" onsend={() => decide('fix')} onkeep={() => p.state === 'queued' && decide('fix', false)} {oninspect} /></div>
      {#if p.at.length > 1 || p.who === 'you'}<Select label="Where" class={beside ? 'w-full' : 'w-52'} value={scope} options={scopes} onchange={(v) => ((scope = v), p.state === 'queued' && decide('fix', false))} />{/if}
      <label class="flex items-center gap-2 text-2xs whitespace-nowrap text-fg-2" title="Your agent makes the same change in templates that aren’t in this review"><input type="checkbox" class="accent-primary" bind:checked={sync} onchange={() => p.state === 'queued' && decide('fix', false)} />Sync other templates</label>
      {#if mates.length && p.state !== 'queued'}<label class="flex min-w-0 items-center gap-2 text-2xs text-fg-2" title={[`The same answer for everything in “${p.group}” that waits:`, ...mates.slice(0, 12).map((l) => `${l.p.title} (${l.of === rv.id ? [...new Set(l.p.at.map((a) => rv.templates[a[0]].name))].slice(0, 2).join(', ') : home.of(l.of)?.title})`), mates.length > 12 && '…'].filter(Boolean).join('\n')}><input type="checkbox" class="accent-primary" bind:checked={whole} /><span class="truncate-1">All {mates.length + 1} of “{p.group}”</span></label>{/if}
    {/if}
    <div class={['flex items-center gap-1.5', beside ? 'mt-0.5' : 'ml-auto']}>
      {#if p.state === 'new' || p.state === 'check'}
        <IconButton icon="clock" bind:el={clock} data-snooze label={p.snoozed ? 'Bring back, or snooze longer (Z)' : 'Not sure yet: snooze (Z)'} aria-haspopup="menu" aria-expanded={choosing} onclick={() => (choosing = !choosing)} />
        <SnoozeMenu bind:open={choosing} anchor={clock} snoozed={!!p.snoozed} onpick={snooze} />
      {/if}
      {#if p.state === 'new'}
        {#if p.change}<Button class={wide} onclick={() => decide('fix')} title="Your agent puts it right (F)">Send {many ? 'all ' : ''}back</Button><Button class={wide} variant="primary" onclick={() => decide('fine')} title="It may stay as it is now (I)">Fine</Button>
        {:else}<Button class={wide} onclick={() => decide('fine')} title="Fine as it is: not brought up again (I)">Fine</Button><Button class={wide} variant="primary" onclick={() => decide('fix')} title="Your agent fixes it (F)">{tried.length ? 'Fix like this' : many ? `Fix all ${mates.length + 1}` : 'Fix'}</Button>{/if}
      {:else if p.state === 'check'}
        {const ok = $derived(good && !note.text.trim() && !note.pictures.length)}
        <Button class={wide} variant={ok ? 'secondary' : 'primary'} onclick={() => decide('fix')} title="Your agent tries again (F)">Send {many ? 'all ' : ''}back</Button>
        <Button class={wide} variant={ok ? 'primary' : 'secondary'} onclick={settle} title="Settle it (E)">{many ? `Settle all ${mates.length + 1}` : good ? 'Good' : 'Good enough'}</Button>
      {:else if p.state === 'queued'}
        {#if p.who === 'you' && !p.thread.length}<Button class={wide} onclick={() => act('drop', { id: p.id })}>Delete</Button>
        {:else}<Button class={wide} onclick={() => decide(null, false)}>Take back</Button>{/if}
      {:else if p.state === 'settled'}
        <Button class={wide} onclick={() => act('unsettle', { id: p.id })} title="Back to Pending (E)">Unsettle</Button>
      {:else}
        <Button class={wide} onclick={settle} title="Done as far as you are concerned (E)">Settle</Button>
      {/if}
    </div>
  </div>
{/snippet}

{#if beside}
  <div class="parts">
    <section aria-label="Problem">{@render wrong()}</section>
    {@render children?.()}
  </div>
  <section aria-label="Decide" data-decide>{@render answer()}</section>
{:else}
  <section class="flex-none border-t border-line bg-chrome px-3 py-2 text-xs" aria-label="Decide" data-decide>{@render wrong()}{@render answer()}</section>
{/if}

<style>
  .title {
    font-size: 16px;
    line-height: 22px;
  }
  .issue {
    font-size: 13px;
    line-height: 19px;
  }
</style>
