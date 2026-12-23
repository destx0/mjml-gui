<!-- Above the code: Input, Output or both, and the tools between them; while test data is open, the way back to the email. -->
<script lang="ts">
  import type { CodePaneMode } from '../../../codeEditor/codePane';
  import Button from '../../../ui/kit/Button.svelte';
  import IconButton from '../../../ui/kit/IconButton.svelte';
  import Segmented from '../../../ui/kit/Segmented.svelte';
  import type { StudioUi } from '../ui.svelte';
  import ToolsMenu from './ToolsMenu.svelte';

  let { ui }: { ui: StudioUi } = $props();
  // svelte-ignore state_referenced_locally (the same while Studio is open)
  const { act, prefs } = ui;

  const MODES: Array<{ value: CodePaneMode; label: string; title: string }> = [
    { value: 'input', label: 'Input', title: 'Your HTML (editable)' },
    { value: 'output', label: 'Output', title: 'The HTML with the tools applied (read-only)' },
    { value: 'split', label: 'Split', title: 'Input and Output side by side: the cursor in one highlights the same code in the other' },
  ];
</script>

<div class="ui flex h-[34px] flex-none items-center gap-1.5 border-b border-line pl-2 pr-1.5 text-xs" data-code-head>
  {#if ui.crumb}
    <div class="flex min-w-0 items-center gap-1.5" data-crumb>
      {#if ui.crumb.email}<button type="button" class="truncate-1 min-w-0 rounded-sm px-1 py-0.5 text-fg-3 hover:bg-hover hover:text-fg" title={`Back to ${ui.crumb.email}`} onclick={act.backToEmail}>{ui.crumb.email}</button><span class="text-fg-3" aria-hidden="true">›</span>{/if}
      <span class="whitespace-nowrap font-semibold">{ui.crumb.file}</span>
      {#if ui.crumb.error}<span class="cursor-help text-2xs text-danger" title={ui.crumb.error}>invalid</span>{/if}
    </div>
  {:else}
    <Segmented label="Code" size="sm" options={MODES} value={ui.mode} onchange={act.codeMode} />
  {/if}
  <span class="flex-1"></span>
  {#if !ui.crumb}<ToolsMenu {ui} />{/if}
  {#if ui.missing.count}<Button variant="ghost" size="sm" icon="plus" title={ui.missing.title} onclick={act.addMissing}>Add {ui.missing.count} missing</Button>{/if}
  {#if ui.canFormat}
    <IconButton size="sm" icon="indent" label="Format the HTML: a tag a line, indented (Shift+Alt+F). Velocity and Outlook conditional comments stay intact; only whitespace changes" onclick={act.format} data-format />
  {/if}
  {#if !ui.caseShown && !ui.empty}<IconButton size="sm" icon="wrap" label="Wrap long lines" aria-pressed={prefs.wrap} onclick={act.toggleWrap} data-wrap />{/if}
</div>
