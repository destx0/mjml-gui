<!-- A section's settings from the schema: every group, or only the one named. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { type Setting as Spec, settingsOf } from '../schema';
  import type { SectionContext, SettingsSectionId } from '../ui';
  import Group from './Group.svelte';
  import Setting from './Setting.svelte';

  type Props = { section: SettingsSectionId; group?: string; /** Groups the page draws itself. */ without?: string[]; ctx: SectionContext; /** Rows of the page's own, first in the first group. */ before?: Snippet; /** … and last in it. */ after?: Snippet; aside?: Snippet; /** Another heading. */ title?: string; /** Only the rows, for a group of the page's own. */ bare?: boolean };
  let { section, group, without = [], ctx, before, after, aside, title, bare = false }: Props = $props();

  const groups = $derived.by(() => {
    const out: { title: string; items: Spec[] }[] = [];
    for (const s of settingsOf(section, group)) {
      if (without.includes(s.group)) continue;
      const last = out[out.length - 1];
      if (last?.title === s.group) last.items.push(s);
      else out.push({ title: s.group, items: [s] });
    }
    return out;
  });
</script>

{#if bare}
  {#each groups as g (g.title)}{#each g.items as s (s.id)}<Setting setting={s} {ctx} />{/each}{/each}
{:else}
  {#each groups as g, i (g.title)}
    <Group title={title || g.title} aside={i ? undefined : aside}>
      {#if !i}{@render before?.()}{/if}
      {#each g.items as s (s.id)}<Setting setting={s} {ctx} />{/each}
      {#if !i}{@render after?.()}{/if}
    </Group>
  {/each}
{/if}
