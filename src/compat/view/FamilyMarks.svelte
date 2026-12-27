<!--
  One real icon per inbox: plain where the feature works, with an amber
  dash where it partly works and a red cross where it fails; faded, untested.
-->
<script lang="ts">
  import type { CompatFeature } from '../data';
  import { familyName } from '../data';
  import { CODE_LABEL, familyCode } from '../ui';
  import FamilyIcon from './FamilyIcon.svelte';

  let { feature, families }: { feature: CompatFeature; families: string[] } = $props();

  const marks = $derived(families.map((fam) => ({ fam, code: familyCode(feature, fam) })));
  const said = $derived(marks.map((m) => `${familyName(m.fam)}: ${CODE_LABEL[m.code].toLowerCase()}`).join(' · '));
</script>

<span class="marks" title={said} role="img" aria-label={said}>
  {#each marks as m (m.fam)}
    <span class="mark is-{m.code}" data-code={m.code}>
      <FamilyIcon family={m.fam} size={16} />
      {#if m.code === 'n'}
        <svg class="badge" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="6" fill="currentColor" /><path d="m4 4 4 4m0-4-4 4" /></svg>
      {:else if m.code === 'a'}
        <svg class="badge" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="6" fill="currentColor" /><path d="M3.6 6h4.8" /></svg>
      {/if}
    </span>
  {/each}
</span>

<style>
  .marks { display: inline-flex; gap: 8px; }
  .mark { position: relative; display: block; }
  .is-u { opacity: 0.35; filter: grayscale(1); }
  .badge {
    position: absolute;
    right: -4px;
    bottom: -4px;
    width: 10px;
    height: 10px;
    overflow: visible;
  }
  /* Cuts the badge out of the logo, in the row's own colour. */
  .badge circle { stroke: var(--mj-bg); stroke-width: 3.6; paint-order: stroke; }
  .badge path { fill: none; stroke: var(--mj-bg); stroke-width: 1.8; stroke-linecap: round; }
  .is-n .badge { color: var(--mj-danger); }
  .is-a .badge { color: var(--mj-warn); }
</style>
