<!--
  The session as a chat: what was found and when, decided, answered, and what
  the person and the agents write to each other. A click in an email tags what
  is clicked. In the sidebar's place, or below what the overview has there.
-->
<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import Icon from '../src/ui/kit/Icon.svelte';
  import Button from '../src/ui/kit/Button.svelte';
  import IconButton from '../src/ui/kit/IconButton.svelte';
  import Composer from './Composer.svelte';
  import Said from './Said.svelte';
  import Shown from './Shown.svelte';
  import { blank, desk } from './desk.svelte';
  import { home, isThere, wakeText } from './home.svelte';
  import { type NumberedMark, numbered } from './logic';
  import type { Prefs } from './prefs';
  import { DID, type Entry, clock, dayOf, timeline } from './timeline';
  import type { At, Review, Tag } from './types';
  import { TONE, aboutIcon, ago, hueOf, initials, statusOf } from './words';

  type Props = { rv: Review; /** What is looked at now: it is told along. */ from?: At; act: (action: string, body: object) => Promise<boolean>; ontag: (g: Tag) => void; onmark: (m: NumberedMark) => void; onclose: () => void; prefs: Prefs; set: (patch: Partial<Prefs>) => void; /** To a problem, maybe of another review. */ onopen: (review: string, problem?: string) => void; /** Above it. */ top?: Snippet; focused: boolean };
  let { rv, from, act, ontag, onmark, onclose, prefs, set, onopen, top, focused }: Props = $props();

  // Another review is another instance (a {#key} around it).
  // svelte-ignore state_referenced_locally
  let draft = $state(desk.drafts.get(rv.id) ?? blank());
  $effect(() => {
    const now = $state.snapshot(draft);
    untrack(() => desk.drafts.set(rv.id, now));
  });
  let busy = false;
  async function send() {
    if (busy || (!draft.text.trim() && !draft.tags.length && !draft.pictures.length)) return;
    busy = true;
    const out = $state.snapshot(draft);
    draft = blank();
    // Not gone through: nothing that was written is lost.
    if (!(await act('say', { ...out, ...(from ? { from } : {}) }))) draft = out;
    desk.lit = null;
    busy = false;
  }

  const talk = $derived(rv.talk ?? []);
  const others = $derived(prefs.timeline === 'all' ? home.group(rv.id, prefs).filter((b) => b.id !== rv.id) : []);
  const lines = $derived(timeline(rv, others, prefs));
  const FEW = 4;
  let whole = $state.raw<string[]>([]);
  const name = $derived(rv.agent ?? 'Your agent');
  const brief = $derived(home.of(rv.id));
  const there = $derived(!!brief && isThere(brief, home.now));
  const waiting = $derived(talk.filter((m) => m.who === 'you' && !m.read));

  $effect(() => {
    if (talk.some((m) => m.unread)) untrack(() => void act('heard', {}));
  });
  let near = true;
  /** The newest is at the end, and that is what is seen. */
  const follow = (el: HTMLElement) => {
    $effect(() => {
      void lines.length;
      // Somebody who reads further up stays there.
      if (untrack(() => near)) el.scrollTop = el.scrollHeight;
    });
  };
  let copied = $state(false);
  const wake = async () => {
    await navigator.clipboard?.writeText(wakeText(rv));
    copied = true;
    setTimeout(() => (copied = false), 1800);
  };
</script>

<!-- Whose it is, when it is of another review. -->
{#snippet part(e: Entry)}{#if e.of.id !== rv.id}<button type="button" class="tile" style="--h:{hueOf(e.of.title)}" title={e.of.title} aria-label="Open {e.of.title}" onclick={() => onopen(e.of.id)}>{e.of.title[0]?.toUpperCase()}</button>{/if}{/snippet}

<aside class={[top ? 'w-72' : 'w-84', 'flex flex-none flex-col border-l border-line bg-chrome text-xs max-[820px]:absolute max-[820px]:inset-x-0 max-[820px]:bottom-0 max-[820px]:z-10 max-[820px]:h-3/5 max-[820px]:w-auto max-[820px]:border-t max-[820px]:border-l-0', top && 'max-[820px]:hidden']} aria-label="Timeline">
  {#if top}<div class="flex-none max-[820px]:hidden">{@render top()}</div>{/if}
  <header class="flex flex-none items-center gap-1 border-b border-line py-1 pr-2 pl-3.5">
    <h2 class="min-w-0 flex-1 truncate-1 font-semibold text-fg" title={there ? `${name} is here` : brief?.seen ? `${name}: last heard of ${ago(brief.seen, home.now)}` : undefined}>Timeline</h2>
    {#if home.group(rv.id, prefs).length > 1}<IconButton size="sm" icon="layers" label={prefs.timeline === 'all' ? 'Only this review' : 'The whole session'} aria-pressed={prefs.timeline === 'all'} onclick={() => set({ timeline: prefs.timeline === 'all' ? 'this' : 'all' })} />{/if}
    <IconButton size="sm" icon="close" label="Close the timeline (M)" onclick={onclose} />
  </header>
  <div class="min-h-0 flex-1 overflow-y-auto px-3.5 py-2.5" {@attach follow} onscroll={(e) => (near = e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight < 60)} aria-live="polite">
    <ol class="m-0 flex list-none flex-col gap-3 p-0">
      {#each lines as e, i (e.key)}
        {const day = $derived(dayOf(e.at, home.now))}
        {#if i ? day !== dayOf(lines[i - 1].at, home.now) : day !== 'Today'}<li class="text-center text-2xs text-fg-3">{day}</li>{/if}
        <li class={['entry', e.who === 'you' && 'mine']}>
          <p class="mb-1 flex items-center gap-1.5 text-2xs text-fg-3">
            {#if e.who !== 'you'}<span class="face" data-who={e.who} aria-hidden="true">{e.who === 'agent' ? initials(e.by) : 'm'}</span>{/if}
            <span class="truncate-1" title={e.by || undefined}><span class="text-fg-2">{e.who === 'you' ? 'You' : e.who === 'agent' ? e.by.split(' · ')[0] : 'mahMail'}</span> {DID[e.kind]}</span>{@render part(e)}<span class="flex-1"></span>
            {#if e.kind === 'talk' && e.who === 'you'}<span title={e.m?.read ? 'Read' : 'Not read yet'}><Icon name={e.m?.read ? 'check' : 'clock'} size={11} /></span>{/if}
            <time class="flex-none tabular-nums" title={new Date(e.at).toLocaleString()}>{clock(e.at)}</time>
          </p>
          {#if e.m}
            <div class="said text-fg"><Said {rv} text={e.m.text} tags={e.m.tags} pictures={e.m.pictures} {ontag} />
              {#if e.m.show}{const show = $derived(e.m.show)}<Shown id={rv.id} {show} marks={numbered(show)} lit={desk.shown?.show === show ? desk.shown.i : null} onmark={(m) => ((desk.shown = { show, i: m.i }), onmark(m))} />{/if}</div>
          {:else}
            {#if e.summary}<p class="said mb-1 text-fg">{e.summary}</p>{/if}
            {#if e.lines.length}
              <ul class="issues m-0 list-none p-0">
                {#each whole.includes(e.key) || e.lines.length <= FEW + 1 ? e.lines : e.lines.slice(0, FEW) as l (l.p.id)}
                  {const st = $derived(statusOf(l.p))}
                  <li><button type="button" class="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-hover" title="{l.p.title}&#10;{st.text}" onclick={() => onopen(e.of.id, l.p.id)}>
                    <Icon name={aboutIcon(l.p)} size={14} class="mt-0.5 flex-none" />
                    <span class="min-w-0 flex-1"><span class={['block truncate-1', l.p.state === 'settled' ? 'text-fg-3' : 'text-fg']}>{l.p.title}</span>{#if l.text && l.text !== l.p.title}<span class="line-clamp-3 block text-fg-2">{l.text}</span>{/if}</span>
                    {#if st.icon}<Icon name={st.icon} size={12} class="mt-0.5 flex-none {TONE[st.tone]} {st.icon === 'spinner' ? 'animate-spin' : ''}" />{/if}
                  </button></li>
                {/each}
                {#if e.lines.length > FEW + 1 && !whole.includes(e.key)}<li><button type="button" class="px-2 py-1 text-2xs text-fg-3 hover:text-fg" onclick={() => (whole = [...whole, e.key])}>{e.lines.length - FEW} more</button></li>{/if}
              </ul>
            {/if}
          {/if}
        </li>
      {/each}
    </ol>
    {#if waiting.length && !there && !rv.example}
      <div class="mt-2 flex justify-end"><Button size="sm" variant="ghost" icon={copied ? 'check' : 'copy'} title={`To wake ${name}, paste this to it:\n${wakeText(rv)}`} onclick={wake}>{copied ? 'Copied' : 'Not read yet'}</Button></div>
    {/if}
  </div>
  <div class="flex-none p-2.5 pt-0"><Composer {rv} bind:draft rows={top ? 1 : 2} placeholder="Message {name}, @ to tag" label="Message to your agent" always {focused} onsend={send} onescape={onclose}>{#snippet end()}<IconButton size="sm" icon="send" label="Send (Enter)" onclick={send} />{/snippet}</Composer></div>
</aside>

<style>
  .said {
    font-size: 13px;
    line-height: 19px;
  }
  .mine .said {
    width: fit-content;
    margin-left: auto;
    padding: 6px 10px;
    border-radius: 8px;
    background: var(--mj-bg-3);
  }
  .issues {
    padding: 2px;
    border-radius: 8px;
    background: var(--mj-bg);
  }
  .face,
  .tile {
    display: inline-grid;
    flex: none;
    place-items: center;
    width: 16px;
    height: 16px;
    border-radius: 5px;
    background: var(--mj-bg-3);
    color: var(--mj-fg-2);
    font: 700 8px/1 var(--font-sans, system-ui);
  }
  .face[data-who='agent'] {
    background: color-mix(in srgb, var(--mj-warn) 26%, transparent);
    color: var(--mj-fg);
  }
  .tile {
    background: oklch(0.52 0.1 var(--h));
    color: #fff;
    font-size: 9px;
  }
</style>
