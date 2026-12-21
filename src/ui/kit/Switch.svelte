<!-- An on/off switch (shadcn-svelte's, role="switch"). -->
<script lang="ts">
  import { Switch as UiSwitch } from '$lib/components/ui/switch';

  let { checked, onchange, label, disabled = false }: { checked: boolean; onchange: (next: boolean) => void; label: string; disabled?: boolean } = $props();
</script>

<UiSwitch aria-label={label} {disabled} bind:checked={() => checked, (next) => onchange(next)} />
