<!-- Folders on this computer, as the app's server lists them: click one to go in, the dialog's button opens the one shown. -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { daemonJson } from '../../../core/daemon';
  import IconButton from '../../../ui/kit/IconButton.svelte';
  import Icon from '../../../ui/kit/Icon.svelte';
  import NavRow from '../../../ui/kit/NavRow.svelte';
  import TextInput from '../../../ui/kit/TextInput.svelte';

  interface Place {
    name: string;
    path: string;
  }
  interface Listing extends Place {
    parent: string | null;
    dirs: Place[];
    places: Place[];
  }
  let { start, recent, onshow }: { start: string; recent: Place[]; onshow: (name: string) => void } = $props();

  let here = $state.raw<Listing | null>(null);
  let typed = $state('');
  let problem = $state('');
  let listEl: HTMLElement | undefined = $state();
  let turn = 0;

  async function go(path: string): Promise<boolean> {
    const mine = ++turn;
    try {
      const next = await daemonJson<Listing>(`/api/daemon/dirs?path=${encodeURIComponent(path)}`);
      if (mine !== turn) return false;
      here = next;
      typed = next.path;
      problem = '';
      onshow(next.name);
      listEl?.scrollTo(0, 0);
      return true;
    } catch (err: any) {
      if (mine !== turn) return false;
      problem = err?.code === 'ENOENT' ? 'There is no such folder' : err?.code === 'EACCES' || err?.code === 'EPERM' ? 'This folder can’t be read' : err?.message || String(err);
      return false;
    }
  }
  untrack(async () => {
    // Where it was last may be gone.
    if (!(await go(start)) && !here) await go('');
  });

  /** The folder to open; null while what is typed is another one (it is shown first). */
  export async function chosen(): Promise<string | null> {
    if (here && typed.trim() === here.path) return here.path;
    await go(typed);
    return null;
  }
  export const complain = (why: string) => (problem = why);
</script>

<div class="ui grid h-[min(380px,calc(100vh-190px))] grid-rows-[auto_1fr_auto] gap-2">
  <div class="flex items-center gap-1">
    <IconButton icon="arrowUp" label="The folder above" disabled={!here?.parent} onclick={() => here?.parent && void go(here.parent)} />
    <TextInput bind:value={typed} mono class="w-full" aria-label="Folder path" spellcheck="false" autocomplete="off" placeholder="Paste a path, or click through the folders" />
  </div>
  <div class="grid min-h-0 grid-cols-[150px_1fr] gap-3">
    <nav class="min-h-0 overflow-y-auto" aria-label="Places">
      {#each here?.places ?? [] as p (p.path)}
        <NavRow icon="folder" current={here?.path === p.path} title={p.path} onclick={() => void go(p.path)}><span class="truncate">{p.name}</span></NavRow>
      {/each}
      {#if recent.length}
        <p data-ds="label" class="mt-3 mb-1 px-2">Opened before</p>
        {#each recent as p (p.path)}
          <NavRow icon="history" current={here?.path === p.path} title={p.path} onclick={() => void go(p.path)}><span class="truncate">{p.name}</span></NavRow>
        {/each}
      {/if}
    </nav>
    <div bind:this={listEl} class="min-h-0 overflow-y-auto" role="group" aria-label="Folders">
      {#each here?.dirs ?? [] as d (d.path)}
        <NavRow icon="folder" title={d.path} onclick={() => void go(d.path)}><span class="truncate">{d.name}</span><Icon name="chevronRight" size={13} class="ml-auto text-fg-3" /></NavRow>
      {:else}
        {#if here}<p class="px-2 py-1 text-xs text-fg-3">No folders in here. You can open this one.</p>{/if}
      {/each}
    </div>
  </div>
  <p class="min-h-4 text-2xs text-danger" role="alert">{problem}</p>
</div>
