<!-- The tag's own attributes and, when it holds only text, its words. -->
<script lang="ts">
  import { tick } from 'svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import type { InspectSession } from '../session.svelte';
  import type { INode } from '../types';
  import ValueInput from './ValueInput.svelte';

  let { s, n }: { s: InspectSession; n: INode } = $props();
  const list = $derived(n.attrs.filter((a) => a.name !== 'style'));
  const text = $derived(n.children.length ? undefined : s.host.textOf?.(n));
  let adding = $state(false);
  let name = $state('');
  let nameEl = $state<HTMLInputElement>();
  let valueEl = $state<HTMLInputElement>();
  const done = () => ((adding = false), (name = ''));
  async function start() {
    adding = true;
    await tick();
    nameEl?.focus();
  }
  async function named(text: string, by: string) {
    name = text.replace(/[^\w:-]/g, '');
    if (!name) return by !== 'tab' && done();
    await tick();
    valueEl?.focus();
  }
  async function rename(from: string, value: string | null, to: string) {
    await s.setAttr(from, null);
    if (to) await s.setAttr(to.replace(/[^\w:-]/g, ''), value);
  }
</script>

<section class="insp-rule" data-fields data-rule="attributes">
  <header class="insp-rule-head">
    <span class="text-fg-2">Attributes</span>
    <span class="flex-1"></span>
    {#if !n.locked}<IconButton size="sm" icon="plus" label="Add an attribute" class="insp-add" tabindex={-1} onclick={() => void start()} />{/if}
  </header>
  {#each list as a, i (i)}
    <div class="insp-decl" data-attr={a.name}>
      <span class="insp-check"></span>
      <span class="insp-name"><ValueInput value={a.name} label={`Attribute ${a.name}`} readonly={!!n.locked} title={n.locked} commit={(to) => rename(a.name, a.value, to)} /></span><span class="text-fg-3">=</span>
      <span class="insp-value"><ValueInput value={a.value ?? ''} label={`Value of ${a.name}`} readonly={!!n.locked} title={n.locked ?? (a.value || undefined)} numbers={/^(width|height|gap|border|cellpadding|cellspacing|colspan|rowspan|stack-at)$/.test(a.name)} placeholder={a.value === null ? 'on' : '""'} commit={(text) => s.setAttr(a.name, text)} /></span>
    </div>
  {/each}
  {#if adding}
    <div class="insp-decl" data-new>
      <span class="insp-check"></span>
      <span class="insp-name"><ValueInput bind:el={nameEl} value={name} label="New attribute" placeholder="name" ends="=" commit={named} /></span><span class="text-fg-3">=</span>
      <span class="insp-value"><ValueInput bind:el={valueEl} value="" label="Its value" placeholder="value" commit={(text) => {
        const at = name;
        done();
        return at ? s.setAttr(at, text) : undefined;
      }} /></span>
    </div>
  {/if}
  {#if text}
    <div class="insp-decl" data-text>
      <span class="insp-check"></span>
      <span class="insp-name text-fg-2">text</span>
      <span class="insp-value"><ValueInput value={text} label="Its text" readonly={!!n.locked} title={n.locked ?? text} commit={(now) => (now ? s.setText(now) : undefined)} /></span>
    </div>
  {/if}
</section>
