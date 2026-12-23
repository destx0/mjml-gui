<!-- The emails as they were at a version. -->
<script lang="ts">
  import Button from '../ui/kit/Button.svelte';
  import FileList from './FileList.svelte';
  import Overlay from './Overlay.svelte';
  import type { PreviewView } from './types';

  type Props = { view: PreviewView; close: () => void };
  let { view, close }: Props = $props();

  // svelte-ignore state_referenced_locally
  let path = $state(view.path);
  const files = $derived(view.files.map((f) => ({ path: f })));
</script>

<Overlay title={view.title} sub={view.sub} {close}>
  {#snippet tools()}
    {#if view.action}<Button size="sm" icon="history" onclick={() => view.action?.run(close)}>{view.action.label}</Button>{/if}
  {/snippet}
  {#if files.length > 1}
    <aside class="w-60 flex-none overflow-auto border-r border-line bg-chrome px-2 py-2.5 max-[760px]:max-h-40 max-[760px]:w-auto max-[760px]:border-r-0 max-[760px]:border-b" aria-label="Files">
      <FileList label="Files" {files} active={path} onpick={(p) => (path = p)} />
    </aside>
  {/if}
  <div class="flex min-h-0 min-w-0 flex-1 justify-center overflow-auto p-6">
    {#if !path}
      <p class="p-7 text-center text-fg-3">No emails in this version</p>
    {:else}
      {#await view.render(path)}
        <p class="p-7 text-center text-fg-3">Drawing the email…</p>
      {:then html}
        {#if html}
          <iframe class="h-full w-full max-w-[680px] rounded-sm border-0 bg-white" title="Version preview" sandbox="allow-same-origin" srcdoc={html}></iframe>
        {:else}
          <p class="p-7 text-center text-fg-3">This file isn’t in that version</p>
        {/if}
      {:catch err}
        <p class="p-7 text-center text-danger">{err?.message || err}</p>
      {/await}
    {/if}
  </div>
</Overlay>
