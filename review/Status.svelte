<!-- What is going on with the whole review: drawn, sent, answered, approved. A section of the sidebar, or a line above the page. -->
<script lang="ts">
  import Button from '../src/ui/kit/Button.svelte';
  import { isSmall } from './logic';
  import type { Prefs } from './prefs';
  import { home, isLost, wakeText } from './home.svelte';
  import type { Brief, Review } from './types';

  type Props = { rv: Review; /** Another review that waits for the person, when this one doesn't. */ next?: Brief; onnext: (id: string) => void; onreopen: () => void; prefs: Prefs; line?: boolean; /** One line as far as it goes, in the sidebar. */ tight?: boolean; pending: number; answering: boolean; onanswer: () => void; oncheck: () => void; onundo: () => void };
  let { rv, next, onnext, onreopen, prefs, line = false, tight = false, pending, answering, onanswer, oncheck, onundo }: Props = $props();

  const working = $derived(rv.problems.some((p) => p.state === 'working'));
  const facts = $derived.by(() => {
    if (rv.round < 2) return [];
    const of = (...k: string[]) => rv.problems.filter((p) => (p.state === 'check' || (p.state === 'settled' && p.how !== 'fine')) && k.includes(p.verdict?.kind ?? '')).length;
    const other = rv.problems.filter((p) => p.state === 'new' && (p.change || p.broke) && !isSmall(p, prefs)).length;
    return [
      { n: of('fixed'), text: 'fixed', tone: 'text-success' },
      { n: of('partly', 'not', 'unchanged'), text: 'not fixed', tone: 'text-danger' },
      { n: of('changed'), text: 'changed', tone: 'text-warn' },
      { n: other, text: `other change${other === 1 ? '' : 's'}`, tone: 'text-warn' },
    ].filter((f) => f.n);
  });
  const brief = $derived(home.of(rv.id));
  /** Sent, and nobody reads it. */
  const lost = $derived(!!brief && isLost(brief, home.now));
  const name = $derived(rv.agent ?? 'Your agent');
  let copied = $state(false);
  const wake = async () => {
    await navigator.clipboard?.writeText(wakeText(rv));
    copied = true;
    setTimeout(() => (copied = false), 1800);
  };
  const title = $derived(
    rv.closed ? (rv.closed.by ? 'Replaced' : 'Closed') : rv.drawing ? (rv.round > 1 ? 'Checking the fixes' : 'Drawing') : rv.status === 'approved' ? 'Approved' : rv.status === 'sent' ? (lost ? `${name} hasn’t picked this up` : working ? `${name} is working` : 'Sent') : pending ? `${pending} to decide` : rv.problems.some((p) => p.state === 'queued') ? 'Ready to send' : 'Nothing to decide',
  );
</script>

<section class={line ? 'flex flex-none flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-chrome px-3 py-1.5 text-xs' : tight ? 'flex flex-wrap items-center gap-x-3 gap-y-1' : ''} role="status">
  <h2 class="font-semibold text-fg">{title}</h2>
  {#if rv.drawing && rv.progress}<span class={['block h-1 overflow-hidden rounded-full bg-raised-2', line || tight ? 'w-40' : 'mt-2']}><span class="block h-full bg-primary transition-[width] duration-200" style="width:{(rv.progress.done / Math.max(1, rv.progress.total)) * 100}%"></span></span>{/if}
  {#if facts.length && rv.status === 'reviewing' && !rv.drawing}
    <ul class={line || tight ? 'm-0 flex flex-1 list-none flex-wrap gap-x-3 p-0' : 'm-0 mt-2 flex list-none flex-col gap-0.5 p-0'}>{#each facts as f (f.text)}<li class="text-fg-2"><b class="font-semibold tabular-nums {f.tone}">{f.n}</b> {f.text}</li>{/each}</ul>
  {/if}
  {#if !rv.drawing}
    {#if rv.closed}<Button size="sm" class={line || tight ? 'ml-auto' : 'mt-2.5'} onclick={onreopen}>Reopen</Button>
    {:else if lost}<Button size="sm" icon={copied ? 'check' : 'copy'} class={line || tight ? 'ml-auto' : 'mt-2.5 w-full'} title={`Paste it to your agent, or to a new one:\n${wakeText(rv)}`} onclick={wake}>{copied ? 'Copied' : `Copy for ${name}`}</Button>
    {:else if rv.status === 'approved'}<Button size="sm" class={line || tight ? 'ml-auto' : 'mt-2.5'} onclick={onundo}>Take back</Button>
    {:else if rv.status === 'sent' && rv.example}<Button size="sm" class={line || tight ? 'ml-auto' : 'mt-2.5 w-full'} disabled={answering} onclick={onanswer}>{answering ? 'Answering…' : 'Play the agent'}</Button>
    {:else if rv.status === 'reviewing' && pending}<Button size="sm" class={line || tight ? 'ml-auto' : 'mt-2.5 w-full'} onclick={oncheck}>Start</Button>{/if}
  {/if}
  {#if next && (!pending || rv.status !== 'reviewing' || rv.closed)}<Button size="sm" class={['max-w-full', line || tight ? '' : 'mt-1.5 w-full']} title="Waits for you: {next.title}" onclick={() => onnext(next.id)}><span class="truncate-1">Next: {next.title}</span></Button>{/if}
</section>
