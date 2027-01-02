<!-- Which export checks run in this project, and its own: a pattern to look for and what to say when it is found. -->
<script lang="ts">
  import { tick, untrack } from 'svelte';
  import Button from '../ui/kit/Button.svelte';
  import IconButton from '../ui/kit/IconButton.svelte';
  import Select from '../ui/kit/Select.svelte';
  import TextInput from '../ui/kit/TextInput.svelte';
  import type { CustomRule, LintConfig, LintScope } from './lintConfig';

  type Props = { groups: { group: string; rules: [string, string][] }[]; off: string[]; custom: CustomRule[]; save: (next: LintConfig) => void };
  let { groups, off, custom, save }: Props = $props();

  const SCOPES: { value: LintScope; label: string }[] = [{ value: 'text', label: 'Visible text' }, { value: 'html', label: 'Compiled HTML' }, { value: 'source', label: '.mah source' }];
  const LEVELS: { value: CustomRule['level']; label: string }[] = [{ value: 'warn', label: 'Warning' }, { value: 'info', label: 'Note' }];

  let skipped = $state(untrack(() => [...off]));
  let rules = $state(untrack(() => custom.map((c) => ({ ...c }))));
  let list = $state<HTMLElement>();

  const isBad = (pattern: string) => {
    try {
      new RegExp(pattern);
      return false;
    } catch {
      return true;
    }
  };
  const bad = $derived(rules.some((r) => isBad(r.pattern)));
  const turn = (id: string, on: boolean) => (skipped = on ? skipped.filter((x) => x !== id) : [...skipped, id]);
  const add = async () => {
    rules.push({ id: '', pattern: '', message: '', level: 'warn', scope: 'text' });
    await tick();
    const row = list?.querySelector('[data-rule]:last-child');
    row?.querySelector('input')?.focus({ preventScroll: true });
    row?.scrollIntoView?.({ block: 'nearest' });
  };
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    if (bad) return list?.querySelector<HTMLInputElement>('[aria-invalid=true]')?.focus();
    save({ off: [...skipped], custom: $state.snapshot(rules).filter((r) => r.pattern.trim()).map((r) => ({ ...r, id: r.id || r.message || r.pattern })) });
  };
</script>

<form class="grid gap-5 text-xs text-fg" onsubmit={submit} data-lint-rules>
  <div class="grid grid-cols-3 gap-5 max-[640px]:grid-cols-1">
    {#each groups as g (g.group)}
      <fieldset class="min-w-0 border-0 p-0">
        <legend class="pb-1.5 font-medium">{g.group}</legend>
        {#each g.rules as [id, label] (id)}
          <label class="flex cursor-pointer items-start gap-2 py-1 text-fg-2 hover:text-fg">
            <input type="checkbox" class="mt-0.5 flex-none accent-(--mj-accent)" checked={!skipped.includes(id)} onchange={(e) => turn(id, e.currentTarget.checked)} data-check={id} />{label}
          </label>
        {/each}
      </fieldset>
    {/each}
  </div>

  <div class="grid gap-2">
    <h3 class="font-medium" title="A pattern to look for (a regular expression, any case), and what to say when it is found">This project’s own</h3>
    {#if rules.length}
      <div class="grid gap-2" bind:this={list}>
        {#each rules as r, i (r)}
          <div class="grid scroll-mb-16 grid-cols-[1.3fr_1fr_8.5rem_6.5rem_auto] items-center gap-1.5 max-[640px]:grid-cols-2" data-rule>
            <TextInput aria-label="What to say" placeholder="Placeholder text left in" class="w-full" bind:value={r.message} />
            <TextInput aria-label="Pattern" placeholder="lorem ipsum|TODO" mono class="w-full" aria-invalid={isBad(r.pattern)} title={isBad(r.pattern) ? 'Not a pattern that works: a bracket is missing?' : 'Regular expression, any case'} bind:value={r.pattern} />
            <Select label="Where to look" options={SCOPES} value={r.scope} onchange={(v) => (r.scope = v)} />
            <Select label="How it is shown" options={LEVELS} value={r.level} onchange={(v) => (r.level = v)} />
            <IconButton icon="close" label="Remove this check" onclick={() => rules.splice(i, 1)} />
          </div>
        {/each}
      </div>
    {/if}
  </div>
  <!-- In view however long the list is. -->
  <div class="sticky bottom-0 flex items-center justify-between bg-(--ds-pop) py-3">
    <Button icon="plus" onclick={add}>Add a check</Button>
    <Button type="submit" variant="primary">Save</Button>
  </div>
</form>
