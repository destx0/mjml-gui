<!--
  What a major version says under its headline: the day before and now, its
  chapters, and what to know when coming from the version before. While
  something is searched for, only the chapters that have it.
-->
<script lang="ts">
  import Icon from '../../ui/kit/Icon.svelte';
  import { chaptersOf } from '../search';
  import type { Release, Story } from '../types';
  import Line from './Line.svelte';
  import Lines from './Lines.svelte';

  let { release, story, query, narrowed }: { release: Release; story: Story; query: string; narrowed: boolean } = $props();
  const chapters = $derived(chaptersOf(release));
  const before = $derived(Number(release.version.split('.')[0]) - 1);
  const row = 'grid grid-cols-[152px_minmax(0,1fr)_minmax(0,1fr)] gap-x-6 max-[760px]:grid-cols-1 max-[760px]:gap-y-1';
  const chapter = 'grid grid-cols-[152px_minmax(0,1fr)] gap-x-6 border-t border-line-2 py-7 max-[760px]:grid-cols-1 max-[760px]:gap-y-2';
</script>

{#if !narrowed}
  <div role="table" aria-label="Before and now" class="mb-10" data-changes>
    <div role="row" class="{row} pb-2 text-xs text-fg-2 max-[760px]:sr-only">
      <span role="columnheader"><span class="sr-only">What</span></span><span role="columnheader">Before</span><span role="columnheader" class="font-medium text-primary">Now</span>
    </div>
    {#each story.changes as c (c.what)}
      <div role="row" class="{row} border-t border-line-2 py-2.5 text-md">
        <span role="rowheader" class="font-medium text-fg">{c.what}</span>
        <span role="cell" class="text-pretty text-fg-2"><Line text={c.before} /></span>
        <span role="cell" class="flex gap-2 text-pretty text-fg"><Icon name="check" size={16} class="mt-[3px] text-primary" /><span><Line text={c.now} /></span></span>
      </div>
    {/each}
  </div>
{/if}

{#each chapters as c (c.title)}
  <section class={chapter} data-chapter={c.title}>
    <h4 class="flex items-start gap-2 self-start text-lg font-semibold leading-snug tracking-tight text-fg min-[761px]:sticky min-[761px]:top-6">
      <Icon name={c.icon} size={20} class="mt-px text-primary" /><span class="text-balance"><Line text={c.title} {query} /></span>
    </h4>
    <div class="min-w-0">
      <p class="text-md text-pretty text-fg-2"><Line text={c.text} {query} /></p>
      <Lines of={c} {query} heading="h5" />
    </div>
  </section>
{/each}

{#if !narrowed}
  <section class={chapter} data-moving>
    <h4 class="flex items-start gap-2 self-start text-lg font-semibold leading-snug tracking-tight text-fg"><Icon name="info" size={20} class="mt-px text-primary" />Coming from {before}.x</h4>
    <ul class="grid list-none gap-1.5 text-md text-fg">
      {#each story.moving as line (line)}<li class="text-pretty"><Line text={line} /></li>{/each}
    </ul>
  </section>
{/if}
