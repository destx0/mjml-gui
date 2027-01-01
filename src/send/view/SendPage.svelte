<!--
  Send: a small mail client over the editor.

    header:  mahMail / Send                                              ✕
    left:    the open design, .eml files added, a folder of them
    right:   subject, source or preview; under it To, people, Send
-->
<script lang="ts">
  import { canPickFolder, pickFolder as askForFolder } from '../../workspace/ui/folderPicker';
  import { onMount } from 'svelte';
  import AppHeader from '../../ui/kit/AppHeader.svelte';
  import Button from '../../ui/kit/Button.svelte';
  import { floatingLayerOpen } from '../../ui/kit/layers';
  import { provideSendPlace } from '../palette';
  import type { Sender } from '../sender.svelte';
  import EmailList from './EmailList.svelte';
  import Message from './Message.svelte';
  import ToField from './ToField.svelte';

  type Props = { sender: Sender; onClose: () => void; onMenu?: (anchor: HTMLElement) => void; onHome?: () => void };
  let { sender, onClose, onMenu, onHome }: Props = $props();
  // The same for as long as the page is open.
  // svelte-ignore state_referenced_locally
  const r = sender.recipients;

  let fileInput = $state<HTMLInputElement>();
  let dirInput = $state<HTMLInputElement>();
  let toField = $state<ReturnType<typeof ToField>>();
  let message = $state<ReturnType<typeof Message>>();
  let depth = $state(0);

  const send = () => {
    message?.commitSubject();
    void sender.send();
  };
  const label = $derived.by(() => {
    if (sender.progress) return sender.progress.total > 1 ? `Sending ${sender.progress.n} of ${sender.progress.total}…` : 'Sending…';
    if (sender.done) return 'Sent';
    return sender.batch.length > 1 ? `Send ${sender.ready.length}` : 'Send';
  });

  async function pickFolder() {
    if (!canPickFolder()) return dirInput?.click();
    try {
      const handle = await askForFolder({ id: 'mahmail-send', mode: 'read', title: 'Open a folder of .eml files' });
      if (handle) await sender.openFolder(handle);
    } catch (err: any) {
      sender.say(`Couldn’t open that folder: ${err?.message || err}`);
    }
  }
  const taken = (input: HTMLInputElement) => {
    const files = Array.from(input.files || []);
    input.value = '';
    return files;
  };

  onMount(() => {
    r.to.length || toField?.focus();
    return provideSendPlace({
      emails: () => sender.items.map((it) => ({ id: it.id, name: it.name, detail: it.subjectLine, open: it === sender.selected, ticked: it.ticked, show: () => sender.select(it), toggle: () => sender.toggle(it) })),
      ready: () => sender.canSend && !sender.progress,
      send,
      add: () => fileInput?.click(),
      folder: { pick: pickFolder, rescan: () => sender.rescan(true), close: () => sender.closeFolder(), name: () => sender.folder?.name || null },
      people: () => r.saved.map((address) => ({ address, name: r.nameOf(address) })),
      to: () => r.to,
      addTo: (typed) => r.addTyped(typed),
      removeTo: (address) => r.remove(address),
      tickAll: () => sender.tick(sender.items, true),
      tickNone: () => sender.tick(sender.items, false),
      view: { now: () => sender.view, set: (v) => (sender.view = v) },
      close: onClose,
    });
  });

  // Esc closes the page, unless something inside used it (the subject, the suggestions).
  function onKey(e: KeyboardEvent) {
    if (floatingLayerOpen()) return;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      send();
    } else if (e.key === 'Escape' && !e.defaultPrevented) {
      e.preventDefault();
      onClose();
    }
  }

  // Drop .eml files, or a folder, anywhere on the page.
  const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
  async function onDrop(e: DragEvent) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    // A dropped folder opens as the folder (Chromium hands over a handle; must be asked for now, in the event).
    const handles = Array.from(e.dataTransfer?.items || [])
      .filter((it) => it.kind === 'file' && typeof (it as any).getAsFileSystemHandle === 'function')
      .map((it) => (it as any).getAsFileSystemHandle() as Promise<FileSystemHandle | null>);
    const files = Array.from(e.dataTransfer?.files || []);
    const got = await Promise.all(handles).catch((): (FileSystemHandle | null)[] => []);
    const dirs = got.filter((h): h is FileSystemDirectoryHandle => h?.kind === 'directory');
    const loose = files.filter((f) => !dirs.some((d) => d.name === f.name));
    if (loose.length) await sender.addFiles(loose);
    if (dirs[0]) await sender.openFolder(dirs[0]);
  }
</script>

<svelte:window onkeydown={onKey} onfocus={() => sender.onFocus()} />

<div
  class="ui page-overlay text-fg"
  role="dialog"
  tabindex="-1"
  aria-label="Send"
  data-send
  ondragenter={(e) => hasFiles(e) && (e.preventDefault(), depth++)}
  ondragover={(e) => hasFiles(e) && e.preventDefault()}
  ondragleave={() => (depth = Math.max(0, depth - 1))}
  ondrop={onDrop}>
  <AppHeader title="Send" icon="send" {onMenu} {onHome} {onClose} closeLabel="Close Send (Esc)" />

  <main class="flex min-h-0 max-md:flex-col">
    <EmailList {sender} dropping={depth > 0} onAdd={() => fileInput?.click()} onFolder={pickFolder} />
    <section class="flex min-h-0 min-w-0 flex-1 flex-col bg-ground">
      <Message bind:this={message} {sender} />
      <footer class="grid flex-none grid-cols-[minmax(0,1fr)] gap-2 border-t border-line py-3 pl-4 pr-3 text-xs">
        <ToField bind:this={toField} recipients={r} item={sender.selected}>
          <Button
            variant="primary"
            icon={sender.progress ? 'spinner' : sender.done ? 'check' : 'mail'}
            class={['mj-done h-(--ds-ctl-lg) min-w-24 flex-none', sender.done && '[--ds-main-hover:var(--mj-success)] [--ds-main:var(--mj-success)]']}
            disabled={!!sender.progress || !sender.canSend}
            title={sender.sendTitle}
            data-go
            onclick={send}>{label}</Button>
        </ToField>
        <div class="ml-7.5 text-2xs empty:hidden" aria-live="polite" data-note={sender.note?.kind ?? (sender.needsSetup ? 'setup' : undefined)}>
          {#if sender.note}
            <span class={sender.note.kind === 'ok' ? 'text-success' : 'text-danger'}>{sender.note.text}</span>
          {:else if sender.needsSetup}
            <span class="text-danger">Sending isn’t set up on this server.</span>
            <Button variant="ghost" size="sm" class="text-primary" onclick={() => sender.setUp()}>Set up sending…</Button>
          {/if}
        </div>
      </footer>
    </section>
  </main>

  <input bind:this={fileInput} type="file" accept=".eml,message/rfc822" multiple hidden data-files onchange={(e) => sender.addFiles(taken(e.currentTarget))} />
  <input bind:this={dirInput} type="file" webkitdirectory hidden onchange={(e) => sender.uploadFolder(taken(e.currentTarget))} />
</div>
