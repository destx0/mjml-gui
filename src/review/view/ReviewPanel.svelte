<!-- What reviewers sent back: who, their answer, and each comment with a way to its place in the email. Over any page, to work through beside it. -->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import Button from '../../ui/kit/Button.svelte';
  import EmptyState from '../../ui/kit/EmptyState.svelte';
  import Icon from '../../ui/kit/Icon.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import { ago } from '../../workspace/ui/kit';
  import { type Received, onReviews, reviews, setDone } from '../inbox';
  import type { ReviewComment } from '../types';

  type Props = { onClose: () => void; onPick: () => void; onShow: (r: Received, c: ReviewComment) => Promise<string>; onRemove: (r: Received) => void };
  let { onClose, onPick, onShow, onRemove }: Props = $props();

  let list = $state.raw(reviews());
  let said = $state<{ id: string; text: string } | null>(null);
  onDestroy(onReviews(() => (list = reviews())));

  const key = (r: Received) => `${r.deck}|${r.by}`;
  const about = (c: ReviewComment) => [c.view.name, c.view.width === 'mobile' ? 'mobile' : '', c.view.dark ? 'dark' : '', c.view.case].filter(Boolean).join(', ');
  async function show(r: Received, c: ReviewComment) {
    said = null;
    const why = await onShow(r, c);
    if (why) said = { id: key(r) + c.id, text: why };
  }

  /* moved by its header */
  let at = $state({ x: 0, y: 0 });
  function grab(e: PointerEvent) {
    if (e.button || (e.target as Element).closest('button')) return;
    const from = { x: e.clientX - at.x, y: e.clientY - at.y };
    const bar = e.currentTarget as HTMLElement;
    const box = bar.parentElement!.getBoundingClientRect();
    const lim = { l: at.x - box.left, r: at.x + innerWidth - box.right, t: at.y - box.top, b: at.y + innerHeight - box.top - 40 };
    bar.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => (at = { x: Math.max(lim.l, Math.min(lim.r, m.clientX - from.x)), y: Math.max(lim.t, Math.min(lim.b, m.clientY - from.y)) });
    bar.addEventListener('pointermove', move);
    bar.addEventListener('lostpointercapture', () => bar.removeEventListener('pointermove', move), { once: true });
  }
</script>

<div
  class="ui fixed top-14 right-4 z-[980] flex max-h-[min(560px,calc(100vh-110px))] w-80 flex-col overflow-hidden rounded-lg border border-line bg-chrome text-xs text-fg shadow-lg"
  style:transform="translate({at.x}px, {at.y}px)"
  role="dialog"
  aria-label="Review comments"
  tabindex="-1"
  data-reviews
  onkeydown={(e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    onClose();
  }}>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="flex h-10 flex-none cursor-grab touch-none items-center gap-1 border-b border-line-2 pr-2 pl-3 active:cursor-grabbing" onpointerdown={grab}>
    <h2 class="flex-1 font-semibold">Review comments</h2>
    <IconButton size="sm" icon="import" label="Open a review file" onclick={onPick} />
    <IconButton size="sm" icon="close" label="Close (Esc)" onclick={onClose} />
  </div>
  <div class="min-h-0 overflow-y-auto">
    {#each list as r (key(r))}
      <section class="border-b border-line-2 p-3 last:border-0" data-review={r.by}>
        <div class="flex items-start gap-2">
          <div class="min-w-0 flex-1">
            <h3 class="truncate-1 font-semibold" title={r.title}>{r.title}</h3>
            <p class="text-fg-3">{r.by}, {ago(r.at)}</p>
          </div>
          {#if r.verdict}<span class={['mt-px flex flex-none items-center gap-1 font-medium', r.verdict === 'approve' ? 'text-success' : 'text-warn']} data-verdict={r.verdict}><Icon name={r.verdict === 'approve' ? 'check' : 'alert'} size={13} />{r.verdict === 'approve' ? 'Approved' : 'Changes'}</span>{/if}
          <IconButton size="sm" icon="trash" label="Remove this review" onclick={() => onRemove(r)} />
        </div>
        {#if r.comments.length}
          <ul class="mt-2 -mx-1 grid gap-0.5">
            {#each r.comments as c, i (c.id)}
              <li class="flex items-start gap-2 rounded-md px-1 py-1 hover:bg-hover">
                <input type="checkbox" class="mt-0.5 flex-none accent-(--mj-accent)" checked={r.done.includes(c.id)} aria-label={`Comment ${i + 1} is done`} title="Done" onchange={(e) => setDone(r, c.id, e.currentTarget.checked)} />
                <button type="button" class="min-w-0 flex-1 text-left" title={`${about(c)}\n\nShow it in the email`} onclick={() => show(r, c)}>
                  <span class={['block break-words whitespace-pre-wrap', r.done.includes(c.id) && 'text-fg-3 line-through']}>{c.text}</span>
                  {#if c.quote}<span class="truncate-1 block text-2xs text-fg-3">“{c.quote}”</span>{/if}
                  {#if said?.id === key(r) + c.id}<span class="block text-2xs text-warn" role="status">{said.text}</span>{/if}
                </button>
              </li>
            {/each}
          </ul>
        {:else}<p class="mt-1 text-fg-3">No comments.</p>{/if}
      </section>
    {:else}
      <EmptyState class="py-8" scene="review" small title="No reviews yet" text="Make a review page, send it, and drop the file that comes back anywhere here."><Button variant="secondary" icon="import" onclick={onPick}>Open a review file</Button></EmptyState>
    {/each}
  </div>
</div>
