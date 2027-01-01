<!--
  What to do about one problem: Fix (how, and where), Fine, and after the
  agent's answer Good or Send back; what was said about it so far. A section of
  the sidebar, or a bar below the email.
-->
<script lang="ts">
  import Button from '../src/ui/kit/Button.svelte';
  import Icon from '../src/ui/kit/Icon.svelte';
  import Select from '../src/ui/kit/Select.svelte';
  import Changes from './Changes.svelte';
  import Shown from './Shown.svelte';
  import { type NumberedMark, numbered, plural, screensOf, showFor } from './logic';
  import type { Prefs } from './prefs';
  import type { At, Edit, Problem, Review, Scope } from './types';
  import { TONE, WHO, statusOf } from './words';

  type Props = {
    rv: Review;
    p: Problem;
    screen: At;
    prefs: Prefs;
    beside: boolean;
    act: (action: string, body: object) => Promise<boolean>;
    /** Decided: on to the next. */
    ondone: () => void;
    lit: number | null;
    /** Tried in the Inspector and not sent: they go with a Fix. */
    tried: Edit[];
    oninspect?: () => void;
    /** To the place in the email the agent points at. */
    onmark: (m: NumberedMark) => void;
  };
  let { rv, p, screen, prefs, beside, act, ondone, lit, tried, oninspect, onmark }: Props = $props();

  // Another problem is another instance (a {#key} around it): what it starts with is read once.
  // svelte-ignore state_referenced_locally
  let note = $state(p.state === 'queued' ? (p.note ?? '') : '');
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

  const decide = async (decision: 'fix' | 'fine' | null, next = true) => (await act('decide', { id: p.id, decision, note, scope, sync, ...(decision === 'fix' && tried.length ? { edits: tried } : {}), from: { t: screen.t, c: screen.c } })) && next && ondone();
  const settle = async () => (await act('settle', { id: p.id })) && ondone();
  const edits = $derived(tried.length ? tried : p.state === 'queued' ? (p.edits ?? []) : []);
  const wide = $derived(beside ? 'flex-1' : '');
</script>

<section class={['flex-none text-xs', !beside && 'border-t border-line bg-chrome px-3 py-2']} aria-label="Decide" data-decide>
  <!-- What is wrong comes first, and is the easiest to read of all that is here. -->
  <h2 class="title font-semibold text-fg [overflow-wrap:anywhere]">{p.title}</h2>
  {#if about && about !== st.text && !p.change}<p class="issue mt-1 whitespace-pre-line text-fg [overflow-wrap:anywhere]">{about}</p>{/if}
  <p class="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-2xs text-fg-3">
    {#if st.icon === 'spinner'}<Icon name="spinner" size={12} class="animate-spin" />{/if}<span class={TONE[st.tone]}>{st.text}</span>
    {#if p.change}<span>{plural(screensOf(p), 'screen')}, nobody asked for it</span>{/if}
    {#if p.thread.length > 1 && (all !== undefined || p.thread.length > said.length)}<button type="button" class="underline-offset-2 hover:text-fg hover:underline" onclick={() => (all = !wholeThread)}>{wholeThread ? 'Less' : 'Whole conversation'}</button>{/if}
  </p>
  {#if said.length}
    <ol class={['m-0 mt-2 flex list-none p-0 flex-col gap-1.5', !beside && 'max-h-20 overflow-y-auto']} aria-label="Conversation">
      {#each said as m, i (i)}<li class={['whitespace-pre-line [overflow-wrap:anywhere]', m.who === 'mahmail' ? 'text-fg-3' : 'issue text-fg']}><span class="text-fg-3">{WHO[m.who]}:</span> {m.text}{#if m.edits?.length}<div class="mt-1"><Changes edits={m.edits} /></div>{/if}{#if m.show && m.show !== show}<Shown id={rv.id} show={{ ...m.show, marks: [] }} marks={[]} {onmark} />{/if}</li>{/each}
    </ol>
  {/if}
  {#if show}<div class={[!beside && 'max-h-28 overflow-y-auto']}><Shown id={rv.id} {show} marks={numbered(show)} {lit} {onmark} /></div>{/if}

  {#if edits.length && open}<div class={['mt-2.5', !beside && 'max-h-20 overflow-y-auto']}><h3 class="mb-1 text-2xs text-fg-3">Your changes, for your agent to make</h3><Changes {edits} /></div>{/if}

  <div class={['mt-2.5 flex gap-2', beside ? 'flex-col' : 'flex-wrap items-center']}>
    {#if open}
      <textarea
        data-slot="input"
        data-note
        rows={beside ? 2 : 1}
        bind:value={note}
        class={['field-sizing-content max-h-40 min-h-(--ds-ctl) resize-none px-2 py-1 text-xs', beside ? 'w-full' : 'min-w-48 flex-1']}
        placeholder={again && good ? 'Not good yet? Say why' : 'How to fix it (optional)'}
        aria-label="What your agent should do"
        onchange={() => p.state === 'queued' && decide('fix', false)}
        onkeydown={(e) => e.key === 'Enter' && !e.shiftKey && !e.isComposing && (e.preventDefault(), decide('fix'))}></textarea>
      {#if p.at.length > 1 || p.who === 'you'}<Select label="Where" class={beside ? 'w-full' : 'w-52'} value={scope} options={scopes} onchange={(v) => ((scope = v), p.state === 'queued' && decide('fix', false))} />{/if}
      <label class="flex items-center gap-2 text-2xs whitespace-nowrap text-fg-2" title="Your agent makes the same change in templates that aren’t in this review"><input type="checkbox" class="accent-primary" bind:checked={sync} onchange={() => p.state === 'queued' && decide('fix', false)} />Also sync to other templates</label>
    {/if}
    {#if open && oninspect}<button type="button" class="flex items-center gap-1.5 text-left text-2xs text-fg-2 underline-offset-2 hover:text-fg hover:underline" title="Try it on the email yourself: your agent gets the exact changes (Alt+I)" onclick={oninspect}><Icon name="inspect" size={13} />{edits.length ? 'Change more in the Inspector' : 'Show how in the Inspector'}</button>{/if}
    <div class={['flex items-center gap-1.5', beside ? 'mt-0.5' : 'ml-auto']}>
      {#if p.state === 'new'}
        {#if p.change}<Button class={wide} onclick={() => decide('fix')} title="Your agent puts it right (F)">Send back</Button><Button class={wide} variant="primary" onclick={() => decide('fine')} title="It may stay as it is now (I)">Fine</Button>
        {:else}<Button class={wide} onclick={() => decide('fine')} title="Fine as it is: not brought up again (I)">Fine</Button><Button class={wide} variant="primary" onclick={() => decide('fix')} title="Your agent fixes it (F)">{tried.length ? 'Fix like this' : 'Fix'}</Button>{/if}
      {:else if p.state === 'check'}
        {const ok = $derived(good && !note.trim())}
        <Button class={wide} variant={ok ? 'secondary' : 'primary'} onclick={() => decide('fix')} title="Your agent tries again (F)">Send back</Button>
        <Button class={wide} variant={ok ? 'primary' : 'secondary'} onclick={settle} title="Settle it (E)">{good ? 'Good' : 'Good enough'}</Button>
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
</section>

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
