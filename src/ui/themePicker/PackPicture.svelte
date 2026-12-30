<!-- An icon pack in small: a few of its icons. -->
<script lang="ts">
  import type { IconPackInfo } from '../../icons';
  import Icon from '../kit/Icon.svelte';

  let { pack, size = 18, class: cls = 'h-10 px-1' }: { pack: IconPackInfo; size?: number; class?: string } = $props();
</script>

<span class="flex items-center justify-between text-fg {cls}" aria-hidden="true">
  {#each pack.sample.slice(0, 5) as name (name)}<Icon {name} {size} pack={pack.id} />{/each}
</span>
