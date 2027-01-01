<!-- Exact changes, as tried in the Inspector: of which element, and from what to what. -->
<script lang="ts">
  import type { Edit } from './types';
  let { edits }: { edits: Edit[] } = $props();
  const groups = $derived.by(() => {
    const out: { name: string; list: Edit[] }[] = [];
    for (const e of edits) {
      const name = e.media ? `${e.element} (${e.media})` : e.element;
      const g = out.find((x) => x.name === name);
      g ? g.list.push(e) : out.push({ name, list: [e] });
    }
    return out;
  });
</script>

<ul class="m-0 flex list-none flex-col gap-1.5 p-0 text-2xs" aria-label="Exact changes">
  {#each groups as g (g.name)}
    <li>
      <span class="block truncate-1 text-fg-3" title={g.name}>{g.name}</span>
      {#each g.list as e, i (i)}
        <span class="block font-mono text-fg-2 [overflow-wrap:anywhere]">{#if e.what === 'removed'}taken out{:else}{e.property ?? e.what}: {#if e.from}<s class="text-fg-3">{e.from}</s>{' → '}{/if}<span class="text-fg">{e.to ?? 'none'}</span>{/if}</span>
      {/each}
    </li>
  {/each}
</ul>
