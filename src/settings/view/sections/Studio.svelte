<script lang="ts">
  import type { SectionContext } from '../../ui';
  import Settings from '../Settings.svelte';

  let { ctx }: { ctx: SectionContext } = $props();
</script>

<Settings section="studio" {ctx} />
