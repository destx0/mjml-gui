<!-- One release: its version and day beside the headline, then what is new, better and fixed. -->
<script lang="ts">
  import { SEP, context, titled } from '../../core/contextMenu';
  import { APP_VERSION } from '../../core/version';
  import { toast } from '../../workspace/ui/kit';
  import { longDate, releaseId, releaseText } from '../search';
  import type { Release } from '../types';
  import Line from './Line.svelte';
  import Lines from './Lines.svelte';
  import Scene from '../../ui/kit/Scene.svelte';
  import Story from './Story.svelte';

  let { release: r, query, narrowed = false, onshow }: { release: Release; query: string; narrowed?: boolean; onshow: (id: string) => void } = $props();

  const id = $derived(releaseId(r));
  const current = $derived(!r.early && r.version === APP_VERSION);
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied.`, { kind: 'done' });
    } catch {
      toast('The browser didn’t allow copying.', { kind: 'error' });
    }
  };
</script>

{#snippet which()}
  <a
    href="#{id}"
    title="Link to this release"
    class="tabular inline-flex h-6 items-center rounded-md px-2 font-mono text-xs font-semibold no-underline! {current ? 'bg-primary text-primary-foreground!' : 'bg-raised-2 text-fg! hover:bg-primary-soft-2'}"
    onclick={(e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      onshow(id);
    }}>v{r.version}</a>
  <time datetime={r.date} class="tabular text-xs text-fg-2">{longDate(r.date)}</time>
  {#if current}<span class="text-xs font-medium text-primary">You have this one</span>{/if}
  {#if r.early}<span class="text-xs text-fg-2">Early build</span>{/if}
{/snippet}

<article
  {id}
  data-release={r.version}
  aria-labelledby="{id}-title"
  class={['scroll-mt-0 border-t border-line-2 py-8 max-[760px]:py-6', !r.story && 'grid grid-cols-[128px_minmax(0,1fr)] gap-x-6 max-[760px]:grid-cols-1 max-[760px]:gap-y-3']}
  {@attach context(() => [
    titled(r.early ? r.title : `v${r.version}`, 'release', longDate(r.date)),
    { label: 'Copy link', icon: 'link', run: () => copy(`${location.origin}/releases#${id}`, 'Link') },
    { label: 'Copy as text', icon: 'copy', run: () => copy(releaseText(r), 'Release notes') },
    SEP,
    { label: 'Go to it', icon: 'release', run: () => onshow(id) },
  ])}>
  {#if r.story}
    <div class="cute flex items-center gap-10 max-[760px]:gap-4">
      <div class="min-w-0 flex-1">
        <h3 id="{id}-title" class="text-balance text-fg">
          <span class="tabular block text-4xl font-semibold tracking-tighter max-[560px]:text-3xl">mahMail {r.version.replace(/\.0$/, '')}</span>
          <span class="mt-3 block text-xl font-semibold tracking-tight"><Line text={r.title} {query} /></span>
        </h3>
        <p class="mt-2 max-w-[66ch] text-lg text-pretty text-fg-2"><Line text={r.summary} {query} /></p>
        <div class="mt-4 flex flex-wrap items-center gap-2.5">{@render which()}</div>
      </div>
      {#if !narrowed}<div class="flex-none max-[760px]:hidden"><Scene name={r.story.scene} size={176} /></div>{/if}
    </div>
    <div class={narrowed ? 'mt-8' : 'mt-6'}><Story release={r} story={r.story} {query} {narrowed} /></div>
  {:else}
    <div>
      <div class="sticky top-6 flex flex-col items-start gap-1.5 max-[760px]:static max-[760px]:flex-row max-[760px]:items-center max-[760px]:gap-2.5">
        {@render which()}
      </div>
    </div>

    <div class="min-w-0">
      <h3 id="{id}-title" class="text-lg font-semibold tracking-tight text-balance text-fg"><Line text={r.title} {query} /></h3>
      <p class="mt-1 text-md text-pretty text-fg-2"><Line text={r.summary} {query} /></p>
      <Lines of={r} {query} />
    </div>
  {/if}
</article>
