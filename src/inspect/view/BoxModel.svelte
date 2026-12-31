<!-- Margin, border, padding and size as they are on screen. The numbers of the first and the third change where they are written. -->
<script lang="ts">
  import { SIDES, type Side } from '../edits';
  import type { InspectSession } from '../session.svelte';
  import ValueInput from './ValueInput.svelte';

  let { s }: { s: InspectSession } = $props();
  const box = $derived(s.box());
  const locked = $derived(s.node?.locked);

  const px = (text: string) => (/^-?[\d.]+$/.test(text) ? (Number(text) ? `${text}px` : '0') : text);
  const from = (which: 'margin' | 'padding', side: Side) => {
    const at = s.side(which, side);
    if (!at) return `${which}-${side}: nobody sets it`;
    return `${which}-${side}: ${at.value}  (${at.said.attr ? 'attribute' : at.said.by.rule.selector || 'own style'})`;
  };
</script>

{#snippet sides(which: 'margin' | 'padding')}
  {#each SIDES as side, i (side)}
    <span class="insp-side is-{side}">
      <ValueInput
        value={String(box?.[which][i] ?? 0)}
        label={`${which} ${side}`}
        title={locked ?? from(which, side)}
        readonly={!!locked}
        numbers
        class="text-center"
        preview={(t) => (t === null ? s.endTry() : s.trySide(which, side, px(t)))}
        commit={(t) => (t ? s.setSide(which, side, px(t)) : undefined)} />
    </span>
  {/each}
{/snippet}

{#if box}
  <div class="insp-box" data-fields role="group" aria-label="Box">
    <div class="insp-box-m">
      <span class="insp-box-name">margin</span>
      {@render sides('margin')}
      <div class="insp-box-b">
        <span class="insp-box-name">border</span>
        {#each SIDES as side, i (side)}<span class="insp-side is-{side}">{box.border[i] || '–'}</span>{/each}
        <div class="insp-box-p">
          <span class="insp-box-name">padding</span>
          {@render sides('padding')}
          <div class="insp-box-c tabular">{box.width} × {box.height}</div>
        </div>
      </div>
    </div>
  </div>
{/if}
