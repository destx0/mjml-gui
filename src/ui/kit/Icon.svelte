<!-- One UI icon from the app's set (src/icons.ts): stroke, currentColor, sized by `size`. -->
<script lang="ts">
  import { iconBody, type UiIconName } from '../../icons';

  let { name, size = 16, class: cls = '' }: { name: UiIconName; size?: number; class?: string } = $props();
</script>

<svg
  data-i={name}
  class="shrink-0 {cls}"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.8"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true">{@html iconBody(name)}</svg>
