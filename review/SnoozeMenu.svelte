<!-- Until when: for one problem, or for all of a review that wait. -->
<script lang="ts">
  import Menu from '../src/ui/kit/Menu.svelte';
  import MenuRow from '../src/ui/kit/MenuRow.svelte';
  import { type Until, snoozeTimes } from './snooze';

  type Props = { open: boolean; anchor: HTMLElement | null | undefined; /** It is snoozed: it can come back now. */ snoozed?: boolean; /** null: back now. */ onpick: (until: Until | null) => void };
  let { open = $bindable(), anchor, snoozed = false, onpick }: Props = $props();
  const pick = (until: Until | null) => ((open = false), onpick(until));
</script>

<Menu bind:open {anchor} label="Snooze">
  {#if snoozed}<MenuRow label="Bring back now" onclick={() => pick(null)} />{/if}
  {#each snoozeTimes(Date.now()) as t (t.label)}<MenuRow label={t.label} aside={t.aside} onclick={() => pick(t.until)} />{/each}
</Menu>
