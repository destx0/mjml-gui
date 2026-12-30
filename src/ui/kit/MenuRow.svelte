<!-- A row of a Menu. `checked` (true or false) makes it one of a few to choose from. -->
<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import type { UiIconName } from '../../icons';
  import Icon from './Icon.svelte';

  type Props = Omit<HTMLButtonAttributes, 'children'> & { icon?: UiIconName; label: string; /** At its end: a size, a shortcut. */ aside?: string; checked?: boolean };
  let { icon, label, aside, checked, ...rest }: Props = $props();
</script>

<button
  type="button"
  role={checked === undefined ? 'menuitem' : 'menuitemradio'}
  aria-checked={checked}
  data-ds="row"
  class="flex w-full items-center gap-2.5 px-2 text-left outline-none focus-visible:bg-(--ds-row-on)"
  {...rest}>
  {#if icon}<Icon name={icon} size={15} class="text-fg-2" />{/if}
  <span class="min-w-0 flex-1 truncate-1">{label}</span>
  {#if aside}<span class="text-fg-3 tabular-nums">{aside}</span>{/if}
</button>
