<!-- The middle: the previews on their desk, and what floats over them. -->
<script lang="ts">
  import Findings from '../../../clientPreview/view/Findings.svelte';
  import Button from '../../../ui/kit/Button.svelte';
  import IconButton from '../../../ui/kit/IconButton.svelte';
  import { holds, type StudioUi } from '../ui.svelte';
  import ClientsCard from './ClientsCard.svelte';
  import EmptyState from './EmptyState.svelte';

  /** `under`: hidden under the full-page code, which leaves it the room it had, between these (px). */
  let { ui, under = null }: { ui: StudioUi; under?: { left: number; right: number } | null } = $props();
  const hidden = $derived(under !== null);
  const floats = $derived(under ? !under.right : ui.clientsDock === null);

  // A click anywhere else closes the findings (their own button toggles them).
  const outside = (e: PointerEvent) => {
    const t = e.target as Element | null;
    if (ui.findings && !t?.closest?.('[data-findings], [data-st="problems"]')) ui.findings = null;
  };
</script>

<svelte:document onpointerdowncapture={outside} />

<main
  class="mhw-center"
  style:position={hidden ? 'absolute' : undefined}
  style:inset={hidden ? `0 ${under!.right}px 0 ${under!.left}px` : undefined}
  style:visibility={hidden ? 'hidden' : undefined}
  inert={hidden}
  {@attach ui.el('center')}>
  <!-- With the inboxes' card open the preview keeps clear of it: the card, its inset and a gap. Docked, they are beside it. -->
  <div class="mhw-stage" style:padding-right={floats && !ui.phone && ui.rightOn && !ui.empty ? 'calc(var(--mhw-card-w) + 36px)' : '20px'} {@attach ui.el('stage')}>
    <!-- Shown by the renderer itself, so what it draws can be measured at once. -->
    <div class="mhw-stage-slots" hidden {@attach ui.el('slots')}></div>
    {#if ui.empty}<EmptyState {ui} />{:else if ui.opening}<div class="ui mj-bones mx-auto h-[78vh] w-[min(600px,92%)]" role="status" aria-label="Opening the last email"><i class="mj-bone h-full rounded-none"></i></div>{/if}
  </div>
  <div class="contents" {@attach holds(ui.parts.grips)}></div>

  {#if ui.findings}
    <div class="ui absolute bottom-[calc(52px+var(--mhw-insp-h,0px))] right-4 z-15 max-h-105 w-78 overflow-auto p-3 text-xs" data-findings>
      <div class="mb-2 flex items-center justify-between font-semibold">
        {ui.findings.client}
        <IconButton size="sm" icon="close" label="Close" onclick={() => (ui.findings = null)} />
      </div>
      <Findings findings={ui.findings.found} />
    </div>
  {/if}

  {#if ui.conflict}
    <div class="ui absolute bottom-[calc(14px+var(--mhw-insp-h,0px))] left-1/2 z-14 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-2 py-2 pl-3 pr-2 text-xs" role="alert" data-conflict>
      <span class="truncate-1 mr-1">{ui.conflict.text}</span>
      <Button size="sm" title={ui.conflict.theirs ? 'Drop your edits and take the other tab’s' : 'Drop your edits and load the file from disk'} onclick={ui.conflict.useDisk}>{ui.conflict.theirs ?? 'Use disk'}</Button>
      <Button size="sm" title={ui.conflict.theirs ? 'Keep your edits (they replace the other tab’s)' : 'Keep your edits (Save overwrites the file on disk)'} onclick={ui.conflict.keepMine}>Keep mine</Button>
    </div>
  {/if}

  {#if floats}<ClientsCard {ui} />{/if}
</main>
