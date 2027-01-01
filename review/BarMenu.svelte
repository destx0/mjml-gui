<!-- A few to choose from, behind a word in the bar: it opens upwards. -->
<script lang="ts" generics="V extends string">
  import type { Snippet } from 'svelte';
  import Icon from '../src/ui/kit/Icon.svelte';
  import Menu from '../src/ui/kit/Menu.svelte';
  import MenuRow from '../src/ui/kit/MenuRow.svelte';
  import StatusButton from '../src/ui/kit/StatusButton.svelte';

  type Props = { label: string; title: string; text: string; value: V; options: { value: V; label: string; aside?: string }[]; onchange: (v: V) => void; class?: string; /** After its text. */ end?: Snippet; /** Below the choices. */ more?: Snippet<[() => void]> };
  let { label, title, text, value, options, onchange, class: cls, end, more }: Props = $props();
  let open = $state(false);
  let at = $state<HTMLElement>();
</script>

<span class="flex min-w-0" bind:this={at}>
  <StatusButton {title} class={['min-w-0 shrink!', cls]} aria-haspopup="menu" aria-expanded={open} onclick={() => (open = !open)}><span class="sr-only">{label}:</span><span class="truncate-1">{text}</span>{@render end?.()}<Icon name="chevron" size={11} class="flex-none" /></StatusButton>
</span>
<Menu bind:open anchor={at} {label}>
  {#each options as o (o.value)}<MenuRow label={o.label} aside={o.aside} checked={o.value === value} onclick={() => ((open = false), onchange(o.value))} />{/each}
  {@render more?.(() => (open = false))}
</Menu>
