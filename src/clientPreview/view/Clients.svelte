<!--
  The inboxes: a brand's icon each (a click shows its first one), then those of
  the brand in view. In the order, and without the ones left out, of Settings.
-->
<script lang="ts">
  import Icon from '../../ui/kit/Icon.svelte';
  import { fromStore } from '../../ui/kit/store';
  import { clientGroupIcon } from '../clientIcons';
  import { CLIENT_VARIANTS, type ClientVariant } from '../clients';
  import { arrange, onEmulators, shownGroups } from '../emulators';

  type Props = {
    current: string | null;
    /** `keep`: a brand was picked, there may be more to choose. */
    onpick: (variant: ClientVariant, keep: boolean) => void;
    /** Its rows are a menu's, not a page's. */
    menu?: boolean;
  };
  let { current, onpick, menu = false }: Props = $props();

  const listed = fromStore(() => ({ all: arrange(CLIENT_VARIANTS), brands: shownGroups(CLIENT_VARIANTS) }), onEmulators);
  const shown = $derived(listed.current);
  /** The brand in view while no inbox is shown. */
  let looked = $state('');
  const own = $derived(shown.all.find((c) => c.id === current)?.group);
  const brand = $derived(own ?? (shown.brands.includes(looked) ? looked : shown.brands[0]));
  const role = $derived(menu ? 'menuitemradio' : 'radio');

  function pickBrand(group: string) {
    looked = group;
    const first = shown.all.find((c) => c.group === group);
    if (first && group !== own) onpick(first, true);
  }
</script>

<div class="mb-1.5 grid auto-cols-fr grid-flow-col p-0 [--mj-brand-yahoo:#a37bff] [[data-mjml-theme=light]_&]:[--mj-brand-yahoo:#6001d2]" data-ds="seg" role="group" aria-label="Brand">
  {#each shown.brands as group (group)}
    <button type="button" {role} class="grid h-7 place-items-center" aria-label={group} aria-checked={group === own} title={group} data-group={group} onclick={() => pickBrand(group)}>{@html clientGroupIcon(group, 'block size-4.5 object-contain')}</button>
  {/each}
</div>
{#each shown.all.filter((c) => c.group === brand) as v (v.id)}
  <button type="button" {role} class="flex w-full items-center gap-2.5 px-2 text-left text-2xs text-fg-2 outline-none hover:text-fg focus-visible:bg-(--ds-row-on)" data-ds="row" aria-checked={v.id === current} data-id={v.id} onclick={() => onpick(v, false)}>
    <Icon name={v.device === 'phone' ? 'mobile' : 'desktop'} size={14} />
    <span class="min-w-0 flex-1 truncate-1">{v.short}</span>
    {#if v.dark}<span class="text-fg-3" role="img" aria-label="Dark mode modeled" title="Its dark mode is modeled"><Icon name="moon" size={12} /></span>{/if}
  </button>
{/each}
