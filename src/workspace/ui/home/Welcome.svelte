<!-- Before a workspace folder is chosen (or when it needs permission again). -->
<script lang="ts">
  import Button from '../../../ui/kit/Button.svelte';
  import Scene from '../../../ui/kit/Scene.svelte';

  type Props = { reopen: string; onReopen: () => void; onPickFolder: (() => void) | null; onBrowserStorage: () => void };
  let { reopen, onReopen, onPickFolder, onBrowserStorage }: Props = $props();
</script>

<main class="overflow-auto bg-ground">
  <div class="mx-auto max-w-[600px] px-6 pb-12 pt-[12vh]">
    <Scene name="folder" class="-ml-5 mb-6" />
    <h2 class="text-2xl font-semibold tracking-tighter">Your emails, on your disk</h2>
    <p class="mb-7 mt-3 max-w-[56ch] text-md text-pretty text-fg-2">Projects are folders of .mah files with their own Git history. Nothing is uploaded.</p>
    <div class="flex flex-wrap gap-2">
      {#if reopen}<Button variant="primary" icon="folder" onclick={onReopen}>Reopen “{reopen}”</Button>{/if}
      <Button variant={reopen ? 'secondary' : 'primary'} icon="folder" disabled={!onPickFolder} onclick={() => onPickFolder?.()}>{reopen ? 'Choose another folder…' : 'Choose a folder…'}</Button>
      <Button title="Keep projects inside this browser (no folder on disk). You can still export them." onclick={onBrowserStorage}>Use browser storage</Button>
    </div>
    {#if !onPickFolder}<p class="mt-4 text-xs text-fg-3">Folder access needs a Chromium browser (Chrome, Edge, Brave, Arc).</p>{/if}
  </div>
</main>
