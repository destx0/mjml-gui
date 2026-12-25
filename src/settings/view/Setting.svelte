<!-- One setting from the schema (../schema): its row, the control its kind asks for, and "back to default" once changed. -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { type MenuItem, SEP, tidy, titled } from '../../core/contextMenu';
  import { recordKeys } from '../../palette/recorder';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import Segmented from '../../ui/kit/Segmented.svelte';
  import Select from '../../ui/kit/Select.svelte';
  import Switch from '../../ui/kit/Switch.svelte';
  import TextInput from '../../ui/kit/TextInput.svelte';
  import { fromStore } from '../../ui/kit/store';
  import { type Setting, isChanged, onSettings, resetSetting, setSetting, valueText } from '../schema';
  import type { SectionContext } from '../ui';
  import Row from './Row.svelte';

  let { setting: s, ctx }: { setting: Setting; ctx: SectionContext } = $props();

  const store = fromStore(() => untrack(() => ({ value: s.get(), changed: isChanged(s), live: s.live ? s.live() : true })), onSettings);
  const now = $derived(store.current);
  const c = $derived(s.control);
  // Read again on every change: some lists follow other settings.
  const options = $derived(now && c.kind === 'choice' ? c.options : []);
  const name = $derived(s.aria || s.label);
  const set = (v: boolean | number | string) => setSetting(s, v, ctx.editor);

  let typed = $state('');
  $effect(() => {
    typed = String(now.value);
  });
  const commit = () => {
    if (typed !== String(now.value)) set(c.kind === 'number' ? Number(typed) : typed.trim());
    // Out of range, or not a number: what was kept.
    typed = String(s.get());
  };
  const onEnter = (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    commit();
  };

  const menu = (): MenuItem[] => {
    const out: MenuItem[] = [titled(s.label, 'settings', valueText(s, now.value))];
    if (c.kind === 'toggle') out.push({ label: now.value ? 'Turn off' : 'Turn on', icon: 'check', disabled: !now.live, run: () => set(!now.value) });
    if (c.kind === 'choice') options.forEach((o) => out.push({ label: o.label, swatch: o.color, checked: o.value === String(now.value), run: () => set(o.value) }));
    if (now.changed) out.push(SEP, { label: `Back to the default: ${valueText(s, s.def)}`, icon: 'reset', run: () => resetSetting(s, ctx.editor) });
    out.push(SEP, { label: 'Give it a shortcut…', icon: 'keyboard', run: () => recordKeys({ id: `setting:${s.id}`, title: name }) }, { label: 'Copy its name', icon: 'copy', run: () => navigator.clipboard?.writeText(s.label) });
    return tidy(out);
  };
</script>

<Row label={s.label} hint={s.hint} tip={s.tip} keywords="{s.keywords || ''} {s.group}" changed={now.changed} dim={!now.live} id={s.id} {menu}>
  {#if now.changed}
    <IconButton icon="reset" size="sm" label="Back to the default: {valueText(s, s.def)}" onclick={() => resetSetting(s, ctx.editor)} />
  {/if}
  {#if c.kind === 'toggle'}
    <Switch label={name} checked={!!now.value} disabled={!now.live} onchange={set} />
  {:else if c.kind === 'choice' && options.every((o) => o.color)}
    <div class="flex items-center gap-1.5" role="radiogroup" aria-label={name}>
      {#each options as o (o.value)}
        <button
          type="button"
          role="radio"
          aria-checked={o.value === now.value}
          title={o.label}
          aria-label={o.label}
          class="size-6 rounded-full shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08),0_0_0_1px_var(--mj-line-2)] transition-shadow aria-checked:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08),0_0_0_2px_var(--mj-bg),0_0_0_4px_var(--mj-accent)]"
          style="background:{o.color}"
          onclick={() => set(o.value)}></button>
      {/each}
    </div>
  {:else if c.kind === 'choice' && !c.list && options.length < 7}
    <Segmented label={name} {options} value={String(now.value)} onchange={set} />
  {:else if c.kind === 'choice'}
    <Select class="w-56" label={name} {options} value={String(now.value)} onchange={set} />
  {:else if c.kind === 'number'}
    <TextInput
      class="w-20 text-right tabular"
      type="number"
      min={c.min}
      max={c.max}
      step={c.step || 1}
      bind:value={typed}
      aria-label={name}
      title="{c.min} to {c.max}{c.zero ? ` (0: ${c.zero.toLowerCase()})` : ''}"
      onchange={commit}
      onkeydown={onEnter} />
    <span class="w-[68px] text-sm text-fg-3">{c.zero && Number(now.value) === 0 ? c.zero : c.unit || ''}</span>
  {:else}
    <TextInput class="w-64" type={c.type || 'text'} mono={c.mono} bind:value={typed} placeholder={c.placeholder} aria-label={name} onchange={commit} onkeydown={onEnter} />
  {/if}
</Row>
