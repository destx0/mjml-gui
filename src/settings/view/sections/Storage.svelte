<script lang="ts">
  import type { SectionContext } from '../../ui';
  import Button from '../../../ui/kit/Button.svelte';
  import { kb } from '../../../core/dom';
  import { downloadFile } from '../../../exportFiles';
  import { recentRecipients } from '../../../sendTest';
  import { confirm as confirmDialog, toast } from '../../../workspace/ui/kit';
  import { APP_PREFS_KEY, appPreferences } from '../../preferences';
  import { settingsSnapshot, SETTINGS_KEY_PREFIXES } from '../../snapshot';
  import Group from '../Group.svelte';
  import Row from '../Row.svelte';

  let { ctx: _ctx }: { ctx: SectionContext } = $props();

  let tick = $state(0);
  const stats = $derived.by(() => {
    void tick;
    const snap = settingsSnapshot();
    const keys = Object.keys(snap);
    return { keys: keys.length, bytes: keys.reduce((n, k) => n + (k.length + snap[k].length) * 2, 0), people: recentRecipients().length };
  });
  const refresh = () => tick++;

  let fileInput = $state<HTMLInputElement>();

  const exportJson = () => {
    const payload = JSON.stringify({ app: 'mahmail', exportedAt: new Date().toISOString(), storage: settingsSnapshot() }, null, 2);
    downloadFile(payload, 'mahmail-settings.json', 'application/json');
  };

  const importJson = async () => {
    const file = fileInput?.files?.[0];
    if (fileInput) fileInput.value = '';
    if (!file) return;
    try {
      const map = JSON.parse(await file.text())?.storage;
      if (!map || typeof map !== 'object') throw new Error('not a mahMail settings file');
      let count = 0;
      for (const [k, v] of Object.entries(map)) {
        if (typeof v === 'string' && SETTINGS_KEY_PREFIXES.some((p) => k.startsWith(p))) {
          localStorage.setItem(k, v);
          count++;
        }
      }
      appPreferences.replace(JSON.parse(localStorage.getItem(APP_PREFS_KEY) || '{}'));
      refresh();
      toast(`Imported ${count} settings. Reload to apply them everywhere.`);
    } catch (err: any) {
      toast(`Couldn’t import: ${err?.message || err}`, { kind: 'error' });
    }
  };

  const resetAll = async () => {
    const ok = await confirmDialog(
      'Reset every preference?',
      'Themes, editor options, compatibility, Studio layout and remembered recipients. Emails and projects stay.',
      'Reset preferences',
      true,
    );
    if (!ok) return;
    for (const k of Object.keys(settingsSnapshot())) {
      try {
        localStorage.removeItem(k);
      } catch {
        // storage unavailable
      }
    }
    appPreferences.reset();
    refresh();
    toast('Every preference is back to its default.');
  };
</script>

<Group title="In this browser">
  <Row label="Preferences" keywords="storage localstorage size keys usage">
    <span class="text-sm text-fg-2 tabular">{stats.keys} keys · {kb(stats.bytes)}</span>
  </Row>
  <Row label="Remembered recipients" keywords="storage recipients saved">
    <span class="text-sm text-fg-2 tabular">{stats.people}</span>
  </Row>
</Group>

<Group title="Backup">
  <Row label="Settings file" hint="Move preferences to another browser or PC. Never includes the Resend key." keywords="export import backup restore json migrate">
    <Button icon="export" onclick={exportJson}>Export</Button>
    <Button icon="import" onclick={() => fileInput?.click()}>Import</Button>
    <input bind:this={fileInput} type="file" accept=".json,application/json" hidden onchange={importJson} />
  </Row>
</Group>

<Group title="Reset">
  <Row label="Editor and app" hint="Font size, wrap, tab size and the startup page." keywords="reset editor defaults app preferences">
    <Button
      onclick={() => {
        appPreferences.reset();
        refresh();
        toast('Editor and app preferences reset.');
      }}>Reset</Button>
  </Row>
  <Row label="Studio layout" hint="Pane widths, zoom and drawers." keywords="reset studio layout panes">
    <Button
      onclick={() => {
        try {
          localStorage.removeItem('mahmail.studio');
        } catch {
          // storage unavailable
        }
        refresh();
        toast('Studio layout reset.');
      }}>Reset</Button>
  </Row>
  <Row label="Everything" hint="Every mahMail preference in this browser. Files, projects and .env stay." keywords="reset factory clear wipe storage all">
    <Button variant="danger" onclick={resetAll}>Reset all</Button>
  </Row>
</Group>
