<!-- One UI icon from the app's active icon pack (src/icons/): reactive to live pack switches. -->
<script lang="ts">
  import { currentIconPack, drawnPack, iconBody, onIconPackChange, onIconPackLoad, packSvgAttrs, type IconPackId, type UiIconName } from '../../icons';
  import { fromStore } from './store';

  let {
    name,
    size = 16,
    class: cls = '',
    pack: forcedPack,
  }: { name: UiIconName; size?: number; class?: string; pack?: IconPackId } = $props();

  const livePack = fromStore(currentIconPack, onIconPackChange);
  /** The default pack stands in for a forced one until that is loaded. */
  const forced = fromStore(() => forcedPack && drawnPack(forcedPack), onIconPackLoad);
  const resolved = $derived(forcedPack ? forced.current! : livePack.current);
  const attrs = $derived(packSvgAttrs(resolved));
</script>

<svg
  data-i={name}
  data-pack={resolved}
  data-svelte-icon=""
  data-pack-preview={forcedPack ? '' : undefined}
  class="shrink-0 {cls}"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill={attrs.fill}
  style={attrs.style}
  stroke={attrs.stroke}
  stroke-width={attrs.strokeWidth}
  stroke-linecap={attrs.strokeLinecap}
  stroke-linejoin={attrs.strokeLinejoin}
  aria-hidden="true">{@html iconBody(name, resolved)}</svg>
