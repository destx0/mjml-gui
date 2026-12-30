<!-- What to fix before the email goes out: each with its fix, where it is, and a way to stop checking it. -->
<script lang="ts">
  import type { Editor } from 'grapesjs';
  import { setRuleOff } from '../../compat/lintConfig';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import Icon from '../../ui/kit/Icon.svelte';
  import type { ExportCheck } from '../imageChecks';

  type Props = { editor: Editor; checks: ExportCheck[]; /** Listed before "N more". */ shown?: number };
  let { editor, checks, shown = Infinity }: Props = $props();

  let done = $state.raw<ExportCheck[]>([]);
  let all = $state(false);
  // What needs fixing first. One hidden line would take as much room as its button.
  const sorted = $derived([...checks].sort((a, b) => Number(b.level === 'warn') - Number(a.level === 'warn')));
  const first = $derived(all || sorted.length <= shown + 1 ? sorted : sorted.slice(0, shown));
  const listed = $derived(first.filter((c) => !done.includes(c)));

  const leave = (then: () => void) => {
    editor.Modal.close();
    then();
  };
  const show = (check: ExportCheck) =>
    leave(() => {
      editor.select(check.target!);
      check.target!.view?.el?.scrollIntoView?.({ block: 'center' });
    });
  const act = 'shrink-0 cursor-pointer text-2xs text-primary hover:underline';
</script>

<ul class="grid min-w-0 list-none" data-export-checks>
  {#each listed as check (check)}
    <li class="flex min-w-0 items-start gap-2 py-1 text-2xs text-fg-2" title={check.detail} data-level={check.level}>
      <Icon name={check.level === 'warn' ? 'alert' : 'info'} size={15} class={check.level === 'warn' ? 'mt-px text-override' : 'mt-px text-fg-3'} />
      <span class="min-w-0 flex-1 wrap-anywhere">{check.text}</span>
      {#if check.fix}<button type="button" class={act} title="Fix it" onclick={() => (check.fix!.run(), (done = [...done, check]))}>{check.fix.label}</button>{/if}
      {#if check.action}
        <button type="button" class={act} onclick={() => leave(check.action!.run)}>{check.action.label}</button>
      {:else if check.target}
        <button type="button" class={act} onclick={() => show(check)}>Show</button>
      {/if}
      {#if check.rule}
        <IconButton
          icon="close"
          size="sm"
          label="Don’t check this in this project ({check.rule}). Turn it back on under Check rules."
          class="-my-1 size-6"
          data-dismiss={check.rule}
          onclick={() => (setRuleOff(editor, check.rule!), (done = [...done, check]))} />
      {/if}
    </li>
  {/each}
</ul>
{#if first.length < sorted.length}
  <button type="button" class="py-0.5 text-2xs text-fg-3 hover:text-fg" onclick={() => (all = true)}>{sorted.length - first.length} more</button>
{/if}
