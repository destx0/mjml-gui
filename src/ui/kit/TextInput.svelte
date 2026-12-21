<!-- A text field (shadcn-svelte's input). `mono` for paths, addresses and file names. -->
<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';
  import { Input } from '$lib/components/ui/input';
  import { cn } from '$lib/utils';

  type Props = Omit<HTMLInputAttributes, 'type' | 'files'> & { type?: 'text' | 'email' | 'password' | 'search' | 'url' | 'number'; mono?: boolean; el?: HTMLInputElement | null | undefined };
  let { value = $bindable(''), mono = false, class: cls = '', el = $bindable(), ...rest }: Props = $props();
</script>

<Input bind:ref={() => el ?? null, (v) => (el = v as typeof el)} bind:value class={cn('w-auto', mono && 'font-mono text-xs', cls)} {...rest} />
