<!-- The PNG fixer's own icons (rotate, flip, fit, fill, scale), same stroke as the app's. -->
<script lang="ts" module>
  export const GLYPHS = {
    rotL: '<path d="M4.5 9.5A8 8 0 1 1 6 16.5"/><path d="M4 4.5v5h5"/>',
    rotR: '<path d="M19.5 9.5A8 8 0 1 0 18 16.5"/><path d="M20 4.5v5h-5"/>',
    flipH: '<path d="M12 3.5v17"/><path d="M8.5 7 3.5 17h5zM15.5 7l5 10h-5z"/>',
    flipV: '<path d="M3.5 12h17"/><path d="M7 8.5 17 3.5v5zM7 15.5l10 5v-5z"/>',
    fitIn: '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><rect x="8" y="8" width="8" height="8" rx="1"/>',
    fill: '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M8 3.5v17M16 3.5v17"/>',
    scale: '<path d="M4 20 20 4M4 20h6M4 20v-6M20 4h-6M20 4v6"/>',
    zip: '<path d="M3.5 8h17v10.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z"/><path d="M3.5 8 5.8 4h12.4l2.3 4M12 11.5V17M9.5 14.5 12 17l2.5-2.5"/>',
    arrow: '<path d="M4.5 12h15M14 6.5l5.5 5.5-5.5 5.5"/>',
  };
  export type GlyphName = keyof typeof GLYPHS;
</script>

<script lang="ts">
  let { name, size = 16, class: cls = '' }: { name: GlyphName; size?: number; class?: string } = $props();
</script>

<svg class="shrink-0 {cls}" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
  >{@html GLYPHS[name]}</svg>
