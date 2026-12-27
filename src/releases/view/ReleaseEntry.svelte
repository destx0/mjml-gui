<!-- One release: its version and day beside the headline, then what is new, better and fixed. -->
<script lang="ts">
  import { SEP, context, titled } from '../../core/contextMenu';
  import { APP_VERSION } from '../../core/version';
  import { toast } from '../../workspace/ui/kit';
  import { KINDS, longDate, releaseId, releaseText } from '../search';
  import type { Release } from '../types';
  import Line from './Line.svelte';

  let { release: r, query, onshow }: { release: Release; query: string; onshow: (id: string) => void } = $props();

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

<article
  {id}
  data-release={r.version}
  aria-labelledby="{id}-title"
  class="grid scroll-mt-0 grid-cols-[128px_minmax(0,1fr)] gap-x-6 border-t border-line-2 py-8 max-[760px]:grid-cols-1 max-[760px]:gap-y-3 max-[760px]:py-6"
  {@attach context(() => [
    titled(r.early ? r.title : `v${r.version}`, 'release', longDate(r.date)),
    { label: 'Copy link', icon: 'link', run: () => copy(`${location.origin}/releases#${id}`, 'Link') },
    { label: 'Copy as text', icon: 'copy', run: () => copy(releaseText(r), 'Release notes') },
    SEP,
    { label: 'Go to it', icon: 'release', run: () => onshow(id) },
  ])}>
  <div>
    <div class="sticky top-6 flex flex-col items-start gap-1.5 max-[760px]:static max-[760px]:flex-row max-[760px]:items-center max-[760px]:gap-2.5">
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
    </div>
  </div>

  <div class="min-w-0">
    <h3 id="{id}-title" class="text-lg font-semibold tracking-tight text-balance text-fg"><Line text={r.title} {query} /></h3>
    <p class="mt-1 text-md text-pretty text-fg-2"><Line text={r.summary} {query} /></p>
    {#each KINDS as kind (kind.id)}
      {#if r[kind.id]?.length}
        <div class="mt-4 grid grid-cols-[104px_minmax(0,1fr)] gap-x-3 max-[560px]:grid-cols-1 max-[560px]:gap-y-1.5" data-kind={kind.id}>
          <h4 class="flex h-[21px] items-center"><span class="tag" style:--tone="var({kind.tone})">{kind.tag}</span></h4>
          <ul class="grid list-none gap-1.5 text-md text-fg">
            {#each r[kind.id] || [] as line (line)}<li class="text-pretty"><Line text={line} {query} /></li>{/each}
          </ul>
        </div>
      {/if}
    {/each}
  </div>
</article>

<style>
  .tag {
    display: inline-flex;
    align-items: center;
    height: 20px;
    padding: 0 8px;
    border-radius: var(--ds-round);
    background: color-mix(in srgb, var(--tone) 10%, transparent);
    color: color-mix(in srgb, var(--tone) 60%, var(--mj-fg));
    font-size: 12px;
    font-weight: 600;
    line-height: 1;
  }
</style>
