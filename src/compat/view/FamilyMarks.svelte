<!-- One lettered square per inbox (A G O Y S): green works, amber partly, red fails. -->
<script lang="ts">
  import type { CompatFeature, SupportCode } from '../data';
  import { familyName } from '../data';
  import { CODE_LABEL, familyCode } from '../ui';

  let { feature, families }: { feature: CompatFeature; families: string[] } = $props();

  const marks = $derived(families.map((fam) => ({ fam, code: familyCode(feature, fam) as SupportCode })));
  const said = $derived(marks.map((m) => `${familyName(m.fam)}: ${CODE_LABEL[m.code].toLowerCase()}`).join(' · '));
</script>

<span class="inline-flex gap-[3px]" title={said}>
  {#each marks as m (m.fam)}
    <i class="square is-{m.code}">{familyName(m.fam).charAt(0)}</i>
  {/each}
</span>

<style>
  .square {
    display: grid;
    place-items: center;
    width: 15px;
    height: 15px;
    border-radius: 3px;
    font: 600 9px/1 var(--mj-font, sans-serif);
    font-style: normal;
  }
  .is-y { background: color-mix(in srgb, var(--mj-success) 20%, transparent); color: var(--mj-success); }
  .is-a { background: color-mix(in srgb, var(--mj-warn) 24%, transparent); color: var(--mj-warn); }
  .is-n { background: var(--mj-danger); color: var(--mj-bg); }
  .is-u { background: var(--mj-bg-2); color: var(--mj-fg-3); }
</style>
