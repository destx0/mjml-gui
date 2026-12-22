<script lang="ts">
  import type { SectionContext } from '../../ui';
  import Button from '../../../ui/kit/Button.svelte';
  import { kb, plural } from '../../../core/dom';
  import { fromStore } from '../../../ui/kit/store';
  import { changedSettings, onSettings } from '../../schema';
  import { STORED, clearStored, exportSettings, pickSettingsFile, resetAppPreferences, resetEverything, settingsSnapshot, storedKeys } from '../../snapshot';
  import Group from '../Group.svelte';
  import Row from '../Row.svelte';

  let { ctx: _ctx }: { ctx: SectionContext } = $props();

  const sizeOf = (snap: Record<string, string>, keys: string[]) => keys.reduce((n, k) => n + (k.length + snap[k].length) * 2, 0);
  const read = () => {
    const snap = settingsSnapshot();
    const keys = Object.keys(snap);
    return {
      keys: keys.length,
      bytes: sizeOf(snap, keys),
      changed: changedSettings().length,
      stored: STORED.map((s) => ({ s, bytes: sizeOf(snap, storedKeys(s, snap)) })),
    };
  };
  const store = fromStore(read, onSettings);
  const now = $derived(store.current);
</script>

<Group title="In this browser">
  <Row label="Everything stored" keywords="storage localstorage size keys usage preferences">
    <span class="text-sm text-fg-2 tabular">{plural(now.keys, 'key')} · {kb(now.bytes)}</span>
  </Row>
  <Row label="Settings changed" hint="From how mahMail comes." keywords="storage changed modified defaults">
    <span class="text-sm text-fg-2 tabular">{now.changed}</span>
  </Row>
</Group>

<Group title="Clear one thing">
  {#each now.stored as { s, bytes } (s.id)}
    <Row label={s.label} hint={s.hint} keywords="storage clear delete forget reset cache">
      {#if !s.clear}<span class="text-sm text-fg-3 tabular">{bytes ? kb(bytes) : 'Empty'}</span>{/if}
      <Button disabled={!s.clear && !bytes} onclick={() => void clearStored(s)}>Clear</Button>
    </Row>
  {/each}
</Group>

<Group title="Backup">
  <Row label="Settings file" hint="Move preferences to another browser or PC. Never includes the Resend key." keywords="export import backup restore json migrate">
    <Button icon="export" onclick={exportSettings}>Export</Button>
    <Button icon="import" onclick={() => pickSettingsFile()}>Import</Button>
  </Row>
</Group>

<Group title="Reset">
  <Row label="Editor and app" hint="What Changed lists, except inboxes, output and Studio’s layout." keywords="reset editor defaults app preferences">
    <Button onclick={resetAppPreferences}>Reset</Button>
  </Row>
  <Row label="Everything" hint="Every mahMail preference in this browser. Files, projects and .env stay." keywords="reset factory clear wipe storage all">
    <Button variant="danger" onclick={() => void resetEverything()}>Reset all</Button>
  </Row>
</Group>
