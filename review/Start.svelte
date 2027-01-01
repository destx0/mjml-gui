<!-- /review: every review on this computer, and an example to try. -->
<script lang="ts">
  import AppHeader from '../src/ui/kit/AppHeader.svelte';
  import Button from '../src/ui/kit/Button.svelte';
  import EmptyState from '../src/ui/kit/EmptyState.svelte';
  import IconButton from '../src/ui/kit/IconButton.svelte';
  import { post, reviews } from './api';
  import { plural } from './logic';
  import type { Brief } from './types';
  import { ago } from './words';

  let { onopen }: { onopen: (id: string) => void } = $props();
  let list = $state.raw<Brief[]>();
  let error = $state('');
  let busy = $state(false);
  /** Asked about once more before it is gone. */
  let asked = $state('');
  const load = () => reviews().then((r) => (list = r.reviews), (err: Error) => (error = err.message));
  void load();
  async function example() {
    busy = true;
    error = '';
    try {
      onopen((await post<{ id: string }>('/example')).id);
    } catch (err) {
      error = (err as Error).message;
    }
    busy = false;
  }
  const remove = (id: string) => (asked === id ? post(`/${id}/remove`).then(load, (err: Error) => (error = err.message)) : (asked = id));
  const SAYS: Record<string, string> = { drawing: 'Being drawn', reviewing: 'Yours to look at', sent: 'With your agent', approved: 'Approved' };
  const ASK = 'Open a review of this email in mahMail (email_review_create), with every test case, and give me the link.';
</script>

<div class="ui flex h-screen flex-col bg-ground">
  <AppHeader title="Review" icon="check" homeHref="/" homeLabel="Open mahMail" onClose={() => (location.href = '/')} closeLabel="Back to mahMail" />
  <main class="min-h-0 flex-1 overflow-y-auto">
    <div class="mx-auto max-w-180 px-6 py-8 text-xs">
      {#if error}<p class="mb-4 text-danger" role="alert">{error}</p>{/if}
      {#if list?.length}
        <div class="mb-3 flex items-center gap-3"><h2 class="flex-1 text-xl font-semibold text-fg">Reviews</h2><Button icon="eye" disabled={busy} onclick={example}>{busy ? 'Drawing…' : 'Try an example'}</Button></div>
        <ul class="border-t border-line">
          {#each list as r (r.id)}
            <li class="group flex items-center gap-2 border-b border-line hover:bg-hover">
              <a href="/review/{r.id}" class="flex min-w-0 flex-1 items-baseline gap-4 px-2 py-2.5 no-underline!" onclick={(e) => !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.preventDefault(), onopen(r.id))}>
                <span class="truncate-1 flex-1 font-semibold text-fg">{r.title}</span>
                <span class="text-fg-2">{r.waiting && r.status !== 'approved' ? `${r.waiting} pending` : (SAYS[r.status] ?? r.status)}</span>
                <span class="w-22 text-fg-3 max-[640px]:hidden">{plural(r.templates, 'template')}</span>
                <span class="w-14 text-right text-fg-3 tabular-nums">{ago(r.updated)}</span>
              </a>
              {#if asked === r.id}<Button size="sm" variant="danger" onclick={() => remove(r.id)}>Delete</Button>{:else}<IconButton size="sm" icon="trash" label="Delete this review" class="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onclick={() => remove(r.id)} />{/if}
            </li>
          {/each}
        </ul>
        <p class="mt-4 text-fg-3">A new one starts with your agent: “{ASK}”</p>
      {:else if list}
        <EmptyState scene="review" title="Go through emails with your agent" text="It opens a review, you say what to fix and what is fine, and you see before and after when it is done.">
          <Button variant="primary" icon="eye" disabled={busy} onclick={example}>{busy ? 'Drawing 128 screens…' : 'Try an example'}</Button>
        </EmptyState>
        <p class="mx-auto max-w-110 text-center text-fg-3">Ask your agent: “{ASK}”</p>
      {/if}
    </div>
  </main>
</div>
