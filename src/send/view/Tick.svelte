<!-- A tick box's face: the button around it holds the state (role="checkbox"). -->
<script lang="ts">
  import Icon from '../../ui/kit/Icon.svelte';

  let { on }: { on: boolean | 'mixed' } = $props();
</script>

<span
  class={[
    'grid size-3.5 flex-none place-items-center rounded-sm',
    on ? 'bg-primary text-primary-foreground' : 'text-transparent [box-shadow:inset_0_0_0_1.5px_var(--mj-fg-3)] group-hover/tick:[box-shadow:inset_0_0_0_1.5px_var(--mj-fg)]',
  ]}>
  {#if on === 'mixed'}<span class="h-0.5 w-2 rounded-full bg-current"></span>{:else}<Icon name="check" size={10} class="[stroke-width:3]" />{/if}
</span>
