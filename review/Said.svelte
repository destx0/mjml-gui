<!-- What somebody wrote: the words, with what they tag as links into the emails, and the pictures. -->
<script lang="ts">
  import Icon from '../src/ui/kit/Icon.svelte';
  import Shown from './Shown.svelte';
  import { TAG_ICON, tagText, tagTitle } from './desk.svelte';
  import type { Review, Tag } from './types';

  let { rv, text, tags = [], pictures = [], ontag }: { rv: Review; text: string; tags?: Tag[]; pictures?: string[]; ontag: (g: Tag) => void } = $props();

  /** The words in pieces: those that are the name of something tagged lead there. */
  const parts = $derived.by(() => {
    let out: (string | Tag)[] = [text];
    for (const g of tags) {
      const name = `@${tagText(rv, g)}`;
      out = out.flatMap((p) => (typeof p !== 'string' ? [p] : p.split(name).flatMap((s, i) => (i ? [g, s] : [s]))));
    }
    return out.filter((p) => p !== '');
  });
  const rest = $derived(tags.filter((g) => !parts.includes(g)));
</script>

{#snippet link(g: Tag)}<button type="button" class="tag" title="{tagTitle(rv, g)}. Click to go there" onclick={() => ontag(g)}><Icon name={TAG_ICON[g.kind]} size={11} />{tagText(rv, g)}</button>{/snippet}

<span class="whitespace-pre-line [overflow-wrap:anywhere]">{#each parts as p, i (i)}{#if typeof p === 'string'}{p}{:else}{@render link(p)}{/if}{/each}</span>
{#if rest.length}<span class="mt-1 flex flex-wrap gap-1">{#each rest as g (JSON.stringify(g))}{@render link(g)}{/each}</span>{/if}
{#if pictures.length}<Shown id={rv.id} show={{ round: 0, marks: [], pictures: pictures.map((file) => ({ file, label: '', marks: [] })) }} marks={[]} onmark={() => undefined} />{/if}

<style>
  .tag {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    max-width: 100%;
    padding: 0 4px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--mj-override) 18%, transparent);
    text-align: left;
    vertical-align: baseline;
  }
  .tag:hover {
    background: color-mix(in srgb, var(--mj-override) 32%, transparent);
  }
</style>
