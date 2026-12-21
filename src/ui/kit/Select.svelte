<!-- A select (shadcn-svelte's): the trigger shows the chosen label. '' is a value like any other. -->
<script lang="ts" generics="T extends string">
  import * as UiSelect from '$lib/components/ui/select';
  import { cn } from '$lib/utils';

  let {
    options,
    value,
    onchange,
    label,
    class: cls = '',
  }: { options: { value: T; label: string }[]; value: T; onchange: (value: T) => void; label: string; class?: string } = $props();

  // bits-ui reads '' as "nothing chosen".
  const NONE = '∅';
  const enc = (v: string) => (v === '' ? NONE : v);
  const current = $derived(options.find((o) => o.value === value));
</script>

<UiSelect.Root type="single" bind:value={() => enc(value), (next) => onchange((next === NONE ? '' : next) as T)}>
  <UiSelect.Trigger aria-label={label} class={cn('min-w-0 justify-between', cls)}>
    <span class="truncate-1">{current?.label ?? ''}</span>
  </UiSelect.Trigger>
  <UiSelect.Content>
    {#each options as opt (opt.value)}
      <UiSelect.Item value={enc(opt.value)} label={opt.label} />
    {/each}
  </UiSelect.Content>
</UiSelect.Root>
