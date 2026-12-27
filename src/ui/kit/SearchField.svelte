<!-- A search box with its icon and an optional key hint ("/"). -->
<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';
  import { Input } from '$lib/components/ui/input';
  import { cn } from '$lib/utils';
  import Icon from './Icon.svelte';
  import Kbd from './Kbd.svelte';

  type Props = Omit<HTMLInputAttributes, 'type' | 'files'> & { hint?: string; el?: HTMLInputElement | null; tall?: boolean };
  let { value = $bindable(''), hint, el = $bindable(), tall = false, class: cls = '', ...rest }: Props = $props();
</script>

<label class="relative flex w-full items-center {cls}">
  <Icon name="search" size={15} class="pointer-events-none absolute left-2.5 text-fg-3" />
  <Input bind:ref={() => el ?? null, (v) => (el = v as typeof el)} bind:value type="search" autocomplete="off" spellcheck="false" class={cn('pl-8', tall && 'h-(--ds-ctl-lg)', hint ? 'pr-8' : 'pr-2.5')} {...rest} />
  {#if hint && !value}
    <span class="pointer-events-none absolute right-2"><Kbd>{hint}</Kbd></span>
  {/if}
</label>
