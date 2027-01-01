<!-- A button of the bar along the bottom, in Studio and in Review. -->
<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import type { UiIconName } from '../../icons';
  import { BAR_LABEL } from '../barLabels';
  import Icon from './Icon.svelte';

  type Props = HTMLButtonAttributes & {
    icon?: UiIconName;
    title: string;
    /** On: in the accent colour, for what works on the preview rather than shows a panel. */
    lit?: boolean;
    /** A word beside the icon, while the setting and the room allow it. */
    word?: string;
  };
  let { icon, title, lit = false, word, children, class: cls, ...rest }: Props = $props();
</script>

<button
  type="button"
  {title}
  aria-label={children ? undefined : title}
  class={['inline-flex h-5 flex-none items-center gap-1 rounded-sm px-1 hover:bg-hover hover:text-fg disabled:opacity-35', lit ? 'aria-pressed:text-primary' : 'aria-pressed:text-fg', cls]}
  {...rest}>
  {#if icon}<Icon name={icon} size={13} />{/if}
  {#if word}<span class={BAR_LABEL} aria-hidden="true">{word}</span>{/if}
  {@render children?.()}
</button>
