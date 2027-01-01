<!--
  The conversation with the agent about the whole review, in the sidebar's
  place: written at any time, as many messages as one likes. A click in an
  email tags what is clicked.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import Button from '../src/ui/kit/Button.svelte';
  import IconButton from '../src/ui/kit/IconButton.svelte';
  import Composer from './Composer.svelte';
  import Said from './Said.svelte';
  import Shown from './Shown.svelte';
  import { blank, desk } from './desk.svelte';
  import { home, isThere, wakeText } from './home.svelte';
  import { type NumberedMark, numbered } from './logic';
  import type { At, Message, Review, Tag } from './types';
  import { ago } from './words';

  type Props = { rv: Review; /** What is looked at now: it is told along. */ from?: At; act: (action: string, body: object) => Promise<boolean>; ontag: (g: Tag) => void; onmark: (m: NumberedMark) => void; onclose: () => void };
  let { rv, from, act, ontag, onmark, onclose }: Props = $props();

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
  type Line = { at: number; m?: Message; round?: number; summary?: string };
  /** The rounds are between what was said, where they happened. */
  const lines = $derived<Line[]>([...talk.map((m) => ({ at: m.at, m })), ...rv.rounds.slice(1).map((r, i) => ({ at: r.at, round: i + 2, summary: r.summary }))].sort((a, b) => a.at - b.at));
  const name = $derived(rv.agent ?? 'Your agent');
  const brief = $derived(home.of(rv.id));
  const there = $derived(!!brief && isThere(brief, home.now));
  const waiting = $derived(talk.filter((m) => m.who === 'you' && !m.read));

  $effect(() => {
    if (talk.some((m) => m.unread)) untrack(() => void act('heard', {}));
  });
  /** The newest is at the end, and that is what is seen. */
  const follow = (el: HTMLElement) => {
    $effect(() => {
      void lines.length;
      el.scrollTop = el.scrollHeight;
    });
  };
  let copied = $state(false);
  const wake = async () => {
    await navigator.clipboard?.writeText(wakeText(rv));
    copied = true;
    setTimeout(() => (copied = false), 1800);
  };
</script>

<aside class="flex w-84 flex-none flex-col border-l border-line bg-chrome text-xs max-[820px]:absolute max-[820px]:inset-x-0 max-[820px]:bottom-0 max-[820px]:z-10 max-[820px]:h-3/5 max-[820px]:w-auto max-[820px]:border-t max-[820px]:border-l-0" aria-label="Messages">
  <header class="flex flex-none items-center gap-2 border-b border-line py-1.5 pr-2 pl-3.5">
    <h2 class="truncate-1 min-w-0 flex-1 font-semibold text-fg" title={there ? 'Here now' : brief?.seen ? `Last heard of: ${ago(brief.seen, home.now)}` : undefined}>{name}</h2>
    <IconButton size="sm" icon="close" label="Close the messages (M)" onclick={onclose} />
  </header>
  <div class="min-h-0 flex-1 overflow-y-auto px-3.5 py-3" {@attach follow} aria-live="polite">
    <ol class="m-0 flex list-none flex-col gap-3 p-0">
      {#each lines as l (l.m?.id ?? `r${l.round}`)}
        {#if l.m}
          <li class={l.m.who === 'you' ? 'mine' : ''} title="{ago(l.m.at, home.now)}{l.m.who === 'you' ? (l.m.read ? ', read' : ', not read yet') : ''}">
            <div class="said text-fg"><Said {rv} text={l.m.text} tags={l.m.tags} pictures={l.m.pictures} {ontag} />
              {#if l.m.show}{const show = $derived(l.m.show)}<Shown id={rv.id} {show} marks={numbered(show)} lit={desk.shown?.show === show ? desk.shown.i : null} onmark={(m) => ((desk.shown = { show, i: m.i }), onmark(m))} />{/if}</div>
          </li>
        {:else}<li class="text-2xs text-fg-3"><span class="text-fg-2">Round {l.round}</span> {l.summary ?? ''}</li>{/if}
      {/each}
    </ol>
    {#if waiting.length && !there && !rv.example}
      <div class="mt-2 flex justify-end"><Button size="sm" variant="ghost" icon={copied ? 'check' : 'copy'} title={`Not read yet. To wake ${name}, paste this to it:\n${wakeText(rv)}`} onclick={wake}>{copied ? 'Copied' : 'Not read yet'}</Button></div>
    {/if}
  </div>
  <div class="flex-none p-2.5 pt-0"><Composer {rv} bind:draft placeholder="Message, @ to tag" label="Message to your agent" always focused onsend={send} onescape={onclose}>{#snippet end()}<IconButton size="sm" icon="send" label="Send (Enter)" onclick={send} />{/snippet}</Composer></div>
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
</style>
