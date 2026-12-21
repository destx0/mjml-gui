<!-- One support mark: check works, half partly, cross fails, dashed ring untested, triangle needs care. -->
<script lang="ts">
  import { MARK_SVG, type MarkKind } from '../ui';

  let { kind, size = 13, class: cls = '' }: { kind: MarkKind; size?: number; class?: string } = $props();
</script>

<span class="inline-flex shrink-0 [&>svg]:size-full {cls}" style:width="{size}px" style:height="{size}px" aria-hidden="true">{@html MARK_SVG[kind]}</span>
