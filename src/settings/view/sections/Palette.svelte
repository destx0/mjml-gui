<script lang="ts">
  import type { SectionContext } from '../../ui';
  import Button from '../../../ui/kit/Button.svelte';
  import { STORED, clearStored } from '../../snapshot';
  import Row from '../Row.svelte';
  import Settings from '../Settings.svelte';

  let { ctx }: { ctx: SectionContext } = $props();
  const recents = STORED.find((s) => s.id === 'palette')!;
</script>

<Settings section="palette" group="What it finds" {ctx} />
<Settings section="palette" group="How it opens" {ctx} />
<Settings section="palette" group="Behaviour" {ctx}>
  {#snippet after()}
    <Row label="Recent commands and files" keywords="command palette recent history clear forget">
      <Button onclick={() => void clearStored(recents)}>Forget</Button>
    </Row>
  {/snippet}
</Settings>
