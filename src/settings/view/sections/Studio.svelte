<script lang="ts">
  import type { SectionContext } from '../../ui';
  import Button from '../../../ui/kit/Button.svelte';
  import Segmented from '../../../ui/kit/Segmented.svelte';
  import Select from '../../../ui/kit/Select.svelte';
  import Switch from '../../../ui/kit/Switch.svelte';
  import TextInput from '../../../ui/kit/TextInput.svelte';
  import { fromStore } from '../../../ui/kit/store';
  import { DEFAULT_VARIANT } from '../../../clientPreview/clients';
  import { type OutlookEngine, fetchOutlookStatus, outlookEngine, setOutlookEngine, workerSummary } from '../../../clientPreview/realOutlook';
  import { loadSettings as loadToolSettings, saveSettings as saveToolSettings } from '../../../htmlTools/store';
  import { TOOLS } from '../../../htmlTools/tools';
  import { type AppPreferences, appPreferences } from '../../preferences';
  import Group from '../Group.svelte';
  import Row from '../Row.svelte';

  let { ctx: _ctx }: { ctx: SectionContext } = $props();

  const prefs = fromStore(appPreferences.get, appPreferences.subscribe);
  const p = $derived(prefs.current);
  const set = (patch: Partial<AppPreferences>) => appPreferences.set(patch);

  let engine = $state<OutlookEngine>(outlookEngine());
  let worker = $state<{ state: 'unknown' | 'on' | 'off' | 'checking'; text: string; title: string }>({ state: 'unknown', text: 'Not checked', title: '' });
  const probe = async () => {
    worker = { state: 'checking', text: 'Checking…', title: '' };
    try {
      worker = workerSummary(await fetchOutlookStatus(true));
    } catch {
      worker = { state: 'off', text: 'Offline', title: '' };
    }
  };

  let clip = $state(String(appPreferences.get().studioClipWarningKb));
  const saveDelay = $derived(String([0, 300, 800, 2000].includes(p.studioAutoSaveMs) ? p.studioAutoSaveMs : 800) as '0' | '300' | '800' | '2000');

  const tools = loadToolSettings(DEFAULT_VARIANT);
  let toolOn = $state({ ...tools.tools });
  const setTool = (id: keyof typeof toolOn, on: boolean) => {
    toolOn[id] = on;
    tools.tools[id] = on;
    saveToolSettings(tools);
  };
</script>

<Group title="Classic Outlook">
  <Row label="Preview engine" hint="Emulated in the browser, or rendered by Word or Outlook on the Windows worker." keywords="outlook word real render windows worker classic engine">
    <Segmented
      label="Classic Outlook engine"
      options={[
        { value: 'model', label: 'Emulated' },
        { value: 'word', label: 'Word' },
        { value: 'outlook', label: 'Outlook' },
      ]}
      value={engine}
      onchange={(e) => (setOutlookEngine(e), (engine = e))} />
  </Row>
  <Row label="Windows worker" hint="Renders the real Word and Outlook previews." keywords="outlook worker status health check windows">
    <span
      class="inline-flex items-center gap-1.5 text-sm {worker.state === 'on' ? 'text-success' : worker.state === 'off' ? 'text-warn' : 'text-fg-3'}"
      title={worker.title}>
      <span class="size-1.5 rounded-full bg-current"></span>{worker.text}
    </span>
    <Button disabled={worker.state === 'checking'} onclick={probe}>Check</Button>
  </Row>
</Group>

<Group title="Rendering">
  <Row label="Render ahead" hint="Prepare the next files and data cases while idle." keywords="prefetch prerender background performance cpu neighbours">
    <Switch label="Render ahead" checked={p.studioPrefetchNeighbours} onchange={(on) => set({ studioPrefetchNeighbours: on })} />
  </Row>
  <Row label="Gmail clipping warning" hint="Gmail clips emails over 102 KB." keywords="gmail clip size warning kb limit threshold">
    <TextInput
      class="w-20 text-right tabular"
      type="number"
      min="50"
      max="500"
      bind:value={clip}
      aria-label="Gmail clip threshold (KB)"
      onchange={() => (clip = String(set({ studioClipWarningKb: Number(clip) }).studioClipWarningKb))} />
    <span class="text-sm text-fg-3">KB</span>
  </Row>
</Group>

<Group title="Folder">
  <Row label="Sync on focus" hint="Pick up edits made in VS Code or git when you come back to the tab." keywords="folder sync focus vscode external edits">
    <Switch label="Sync on focus" checked={p.studioAutoSyncOnFocus} onchange={(on) => set({ studioAutoSyncOnFocus: on })} />
  </Row>
  <Row label="Auto-save" hint="How soon after typing changes are written." keywords="autosave save delay debounce disk">
    <Select
      class="w-44"
      label="Auto-save delay"
      options={[
        { value: '300', label: 'Fast (300 ms)' },
        { value: '800', label: 'Balanced (800 ms)' },
        { value: '2000', label: 'Relaxed (2 s)' },
        { value: '0', label: 'Only with ⌘S' },
      ]}
      value={saveDelay}
      onchange={(v) => set({ studioAutoSaveMs: Number(v) })} />
  </Row>
</Group>

<Group title="Tools on new files">
  {#each TOOLS as t (t.id)}
    <Row label={t.label} tip={t.title} keywords="studio tools pipeline minify comb crush detergent entities default">
      <Switch label={t.label} checked={!!toolOn[t.id]} onchange={(on) => setTool(t.id, on)} />
    </Row>
  {/each}
</Group>
