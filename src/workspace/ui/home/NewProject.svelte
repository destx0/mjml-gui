<!-- The New project dialog's fields: a name, and what it starts with. -->
<script lang="ts">
  import Segmented from '../../../ui/kit/Segmented.svelte';
  import TextInput from '../../../ui/kit/TextInput.svelte';
  import type { ProjectStart } from '../../workspace';

  let name = $state('');
  let start = $state<ProjectStart>('demo');

  const STARTS: { value: ProjectStart; label: string; title: string }[] = [
    { value: 'demo', label: 'Example email', title: 'A finished email with pictures and sample data, ready to change' },
    { value: 'empty', label: 'Blank email', title: 'An empty email. Every ready-made component is there to add' },
  ];

  export const read = () => ({ name: name.trim(), start });
</script>

<div class="ui grid gap-4">
  <label class="grid gap-1.5">
    <span class="text-xs text-fg-2">Name</span>
    <TextInput bind:value={name} class="w-full" placeholder="Acme newsletters" autocomplete="off" />
  </label>
  <div class="grid gap-1.5">
    <span class="text-xs text-fg-2">Start with</span>
    <Segmented options={STARTS} value={start} onchange={(v) => (start = v)} label="Start with" />
  </div>
</div>
