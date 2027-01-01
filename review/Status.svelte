<!-- What is going on with the whole review: drawn, sent, answered, approved. A section of the sidebar, or a line above the page. -->
<script lang="ts">
  import Button from '../src/ui/kit/Button.svelte';
  import { isSmall, plural, folderOf } from './logic';
  import type { Prefs } from './prefs';
  import type { Review } from './types';

  type Props = { rv: Review; prefs: Prefs; line?: boolean; pending: number; answering: boolean; onanswer: () => void; oncheck: () => void; onundo: () => void };
  let { rv, prefs, line = false, pending, answering, onanswer, oncheck, onundo }: Props = $props();

  const agent = $derived(rv.problems.filter((p) => folderOf(p) === 'agent'));
  const working = $derived(agent.some((p) => p.state === 'working'));
  const facts = $derived.by(() => {
    if (rv.round < 2) return [];
    const of = (...k: string[]) => rv.problems.filter((p) => (p.state === 'check' || (p.state === 'settled' && p.how !== 'fine')) && k.includes(p.verdict?.kind ?? '')).length;
    const other = rv.problems.filter((p) => p.state === 'new' && (p.change || p.broke) && !isSmall(p, prefs)).length;
    return [
      { n: of('fixed'), text: 'fixed everywhere', tone: 'text-success' },
      { n: of('partly', 'not', 'unchanged'), text: 'not fixed yet', tone: 'text-danger' },
      { n: of('changed'), text: 'changed, for you to judge', tone: 'text-warn' },
      { n: other, text: `other change${other === 1 ? '' : 's'}`, tone: 'text-warn' },
    ].filter((f) => f.n);
  });
  const screens = $derived(Object.keys(rv.cells).length * rv.inboxes.length);
  const title = $derived(
    rv.drawing ? (rv.round > 1 ? 'Checking the fixes' : 'Drawing every screen') : rv.status === 'approved' ? 'Approved' : rv.status === 'sent' ? (working ? 'Your agent is working' : 'Sent to your agent') : rv.round > 1 ? 'Your agent answered' : plural(screens, 'screen'),
  );
  const about = $derived(
    rv.drawing ? (rv.progress ? `${rv.progress.done} of ${rv.progress.total} emails` : '') : rv.status === 'approved' ? 'Your agent sees it the next time it looks.' : rv.status === 'sent' ? `${agent.length ? `${plural(agent.length, 'problem')}. ` : ''}Before and after show here once it answers.` : rv.round > 1 ? `All ${screens} screens were drawn again.` : pending ? `${pending} to decide.` : rv.problems.some((p) => p.state === 'queued') ? 'All decided. Send it when you are ready.' : 'Nothing to decide.',
  );
</script>

<section class={line ? 'flex flex-none flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-chrome px-3 py-1.5 text-xs' : ''} role="status">
  <h2 class="font-semibold text-fg">{title}</h2>
  {#if about}<p class="text-fg-3">{about}</p>{/if}
  {#if rv.drawing && rv.progress}<span class={['block h-1 overflow-hidden rounded-full bg-raised-2', line ? 'w-40' : 'mt-2']}><span class="block h-full bg-primary transition-[width] duration-200" style="width:{(rv.progress.done / Math.max(1, rv.progress.total)) * 100}%"></span></span>{/if}
  {#if facts.length && rv.status === 'reviewing' && !rv.drawing}
    <ul class={line ? 'm-0 flex flex-1 list-none flex-wrap gap-x-3 p-0' : 'm-0 mt-2 flex list-none flex-col gap-0.5 p-0'}>{#each facts as f (f.text)}<li class="text-fg-2"><b class="font-semibold tabular-nums {f.tone}">{f.n}</b> {f.text}</li>{/each}</ul>
  {/if}
  {#if !rv.drawing}
    {#if rv.status === 'approved'}<Button size="sm" class={line ? 'ml-auto' : 'mt-2.5'} onclick={onundo}>Take back</Button>
    {:else if rv.status === 'sent' && rv.example}<Button size="sm" class={line ? 'ml-auto' : 'mt-2.5 w-full'} disabled={answering} onclick={onanswer}>{answering ? 'Answering…' : 'Let the example’s agent answer'}</Button>
    {:else if rv.status === 'reviewing' && pending}<Button size="sm" class={line ? 'ml-auto' : 'mt-2.5 w-full'} onclick={oncheck}>{rv.round > 1 ? 'Check them' : 'Go through them'}</Button>{/if}
  {/if}
</section>
