<!-- A list of switches under the inboxes: its name folds it, the switch beside the name is for all of it. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '../../../ui/kit/Icon.svelte';
  import MiniSwitch from './MiniSwitch.svelte';

  type Props = {
    name: string;
    open: boolean;
    onfold: () => void;
    on: boolean | 'mixed';
    /** What the switch does. */
    label: string;
    title?: string;
    onswitch: () => void;
    /** At the right of the name. */
    aside?: Snippet;
    children: Snippet;
  };
  /** Only then it opens before one's eyes. */
  let byHand = $state(false);
  let { name, open, onfold, on, label, title = label, onswitch, aside, children }: Props = $props();
</script>

<div class="flex h-8 flex-none items-center gap-2 pr-3 text-fg-2">
  <button type="button" class="flex h-full min-w-0 flex-1 items-center gap-1.5 pl-3 pr-1 font-medium hover:text-fg" title={open ? `Fold ${name}` : `Show what is in ${name}`} aria-expanded={open} data-fold onclick={() => ((byHand = true), onfold())}>
    <Icon name="chevron" size={11} class={['transition-transform', !open && '-rotate-90'].filter(Boolean).join(' ')} />
    {name}
    {@render aside?.()}
  </button>
  <MiniSwitch {on} {label} {title} onclick={onswitch} />
</div>
{#if open}
  <div class={['flex flex-none flex-col gap-0.5 border-t border-line px-3 py-1.5', byHand && 'mj-unfold']}>{@render children()}</div>
{/if}
