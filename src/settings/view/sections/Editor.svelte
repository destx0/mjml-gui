<script lang="ts">
  import type { SectionContext } from '../../ui';
  import Segmented from '../../../ui/kit/Segmented.svelte';
  import Switch from '../../../ui/kit/Switch.svelte';
  import TextInput from '../../../ui/kit/TextInput.svelte';
  import { fromStore } from '../../../ui/kit/store';
  import { type AppPreferences, type LineNumbersMode, type WhitespaceMode, appPreferences } from '../../preferences';
  import Group from '../Group.svelte';
  import Row from '../Row.svelte';

  let { ctx: _ctx }: { ctx: SectionContext } = $props();

  const prefs = fromStore(appPreferences.get, appPreferences.subscribe);
  const p = $derived(prefs.current);
  const set = (patch: Partial<AppPreferences>) => appPreferences.set(patch);

  let fontSize = $state(String(appPreferences.get().editorFontSize));
  $effect(() => {
    fontSize = String(p.editorFontSize);
  });

  const sample = $derived.by(() => {
    const ind = ' '.repeat(p.editorTabSize);
    return [`<table role="presentation" width="600">`, `${ind}#if($lead.Vip)`, `${ind}${ind}<tr><td style="padding: 16px;">Hello, $lead.FirstName!</td></tr>`, `${ind}#end`, `</table>`];
  });
</script>

<Group title="Text">
  <Row label="Font size" hint="10 to 22 px; line height follows." keywords="font size monaco text zoom">
    <TextInput
      class="w-20 text-right tabular"
      type="number"
      min="10"
      max="22"
      bind:value={fontSize}
      aria-label="Editor font size"
      onchange={() => (fontSize = String(set({ editorFontSize: Number(fontSize) }).editorFontSize))} />
    <span class="text-sm text-fg-3">px</span>
  </Row>
  <Row label="Tab size" keywords="indent tab spaces formatting">
    <Segmented
      label="Tab size"
      options={[
        { value: '2', label: '2 spaces' },
        { value: '4', label: '4 spaces' },
      ]}
      value={String(p.editorTabSize) as '2' | '4'}
      onchange={(v) => set({ editorTabSize: v === '4' ? 4 : 2 })} />
  </Row>
  <Row label="Word wrap" hint="Wrap long lines instead of scrolling sideways." keywords="word wrap line wrap horizontal scroll">
    <Switch label="Word wrap" checked={p.editorWordWrap} onchange={(on) => set({ editorWordWrap: on })} />
  </Row>
  <Row label="Font ligatures" hint="When your monospace font has them." keywords="ligatures font mono">
    <Switch label="Font ligatures" checked={p.editorLigatures} onchange={(on) => set({ editorLigatures: on })} />
  </Row>
</Group>

<Group title="Gutter and overview">
  <Row label="Line numbers" keywords="line numbers gutter relative">
    <Segmented
      label="Line numbers"
      options={[
        { value: 'on', label: 'On' },
        { value: 'relative', label: 'Relative' },
        { value: 'off', label: 'Off' },
      ]}
      value={p.editorLineNumbers}
      onchange={(v: LineNumbersMode) => set({ editorLineNumbers: v })} />
  </Row>
  <Row label="Minimap" hint="The code overview at the right edge." keywords="minimap overview scrollbar">
    <Switch label="Minimap" checked={p.editorMinimap} onchange={(on) => set({ editorMinimap: on })} />
  </Row>
  <Row label="Show whitespace" keywords="whitespace render spaces tabs invisible characters">
    <Segmented
      label="Show whitespace"
      options={[
        { value: 'none', label: 'None' },
        { value: 'boundary', label: 'Boundary' },
        { value: 'selection', label: 'Selection' },
        { value: 'all', label: 'All' },
      ]}
      value={p.editorWhitespace}
      onchange={(v: WhitespaceMode) => set({ editorWhitespace: v })} />
  </Row>
</Group>

<Group title="Preview">
  <Row label="How code looks" hint="Studio and the .mah code view use these settings." keywords="preview sample code monaco" stack>
    <pre
      class="w-full overflow-x-auto rounded-lg bg-code px-4 py-3 text-fg-2 shadow-[inset_0_0_0_1px_var(--mj-line)]"
      style="font-size:{p.editorFontSize}px;line-height:{Math.round(p.editorFontSize * 1.55)}px;white-space:{p.editorWordWrap ? 'pre-wrap' : 'pre'};font-variant-ligatures:{p.editorLigatures
        ? 'normal'
        : 'none'}">{#each sample as line, i}{#if p.editorLineNumbers !== 'off'}<span class="select-none text-fg-3 opacity-60">{String(p.editorLineNumbers === 'relative' ? Math.abs(i - 2) || 3 : i + 1).padStart(2, ' ')}  </span>{/if}{line}{'\n'}{/each}</pre>
  </Row>
</Group>
