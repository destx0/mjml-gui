<!-- The PNG fixer's icons, routed through the unified switchable icon registry (src/icons/). -->
<script lang="ts" module>
  import type { UiIconName } from '../../icons';

  export const GLYPH_MAP = {
    rotL: 'rotateLeft',
    rotR: 'rotateRight',
    flipH: 'flipH',
    flipV: 'flipV',
    fitIn: 'fitIn',
    fill: 'fillFrame',
    scale: 'scale',
    zip: 'zip',
    arrow: 'arrowRight',
  } as const satisfies Record<string, UiIconName>;

  export type GlyphName = keyof typeof GLYPH_MAP;
</script>

<script lang="ts">
  import Icon from '../../ui/kit/Icon.svelte';

  let { name, size = 16, class: cls = '' }: { name: GlyphName; size?: number; class?: string } = $props();
</script>

<Icon name={GLYPH_MAP[name]} {size} class={cls} />
