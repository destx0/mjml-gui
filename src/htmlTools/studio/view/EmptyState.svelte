<!-- Nothing is open: the ways in. -->
<script lang="ts">
  import Button from '../../../ui/kit/Button.svelte';
  import Scene from '../../../ui/kit/Scene.svelte';
  import { supportsFolderPicker } from '../../folderSync';
  import type { StudioUi } from '../ui.svelte';

  let { ui }: { ui: StudioUi } = $props();
  // svelte-ignore state_referenced_locally (the same while Studio is open)
  const { act } = ui;
</script>

<div class="ui mx-auto mt-16 flex max-w-96 flex-col items-center gap-4 text-center" data-empty>
  <Scene name="studio" />
  <h2 class="text-lg font-semibold tracking-tight">{ui.pending ? `Reopen ${ui.pending}` : ui.files.total ? 'Pick a file' : 'Open some email HTML'}</h2>
  <div class="flex flex-wrap justify-center gap-2">
    {#if ui.pending}
      <Button variant="primary" icon="folder" title="Allow access to the folder: its templates, test data, images and Studio settings come back" onclick={act.reconnect}>Reopen {ui.pending}</Button>
    {/if}
    {#if supportsFolderPicker()}
      <Button variant={ui.pending ? 'secondary' : 'primary'} icon="folder" title="Open a folder: everything you create or change auto-saves directly into it" onclick={act.openFolder}>Open folder</Button>
    {/if}
    <Button icon="upload" title=".html, .htm or .vm (or drop them anywhere here)" onclick={act.addFiles}>Add files</Button>
    <Button icon="plus" title="New file: paste or type HTML or Velocity (.vm)" onclick={act.newFile}>New</Button>
    <Button icon="mail" title="A small email with something for every tool to change, Velocity included" onclick={act.example}>Example</Button>
  </div>
</div>
