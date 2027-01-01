<!-- A rule for the picked element: who it is for, where it is written, its declarations, and room for more. -->
<script module lang="ts">
  /** A button of the mouse is down: nothing may move away from under it. */
  let pressed = false;
  addEventListener('pointerdown', () => (pressed = true), true);
  for (const type of ['pointerup', 'pointercancel', 'dragend']) addEventListener(type, () => (pressed = false), true);
</script>

<script lang="ts">
  import { tick } from 'svelte';
  import { plural } from '../../core/dom';
  import { SEP, context, tidy, titled } from '../../core/contextMenu';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import { type Applied, isInherited } from '../cascade';
  import { parseTyped, splitImportant } from '../edits';
  import type { InspectSession } from '../session.svelte';
  import { nameOffers, valueOffers } from '../suggest';
  import { labelOf } from '../tree';
  import DeclRow from './DeclRow.svelte';
  import ValueInput from './ValueInput.svelte';

  let { s, a, openGuide }: { s: InspectSession; a: Applied; openGuide?: (slug: string) => void } = $props();

  const own = $derived(!a.rule.selector);
  const why = $derived(s.canEdit(a));
  const place = $derived(a.rule.place);
  const file = $derived(place?.path.replace(/^.*\//, ''));
  /** Of what it is in only what it takes over. */
  const decls = $derived(a.inherited ? a.rule.decls.filter((d) => isInherited(d.name)) : a.rule.decls);
  let adding = $state(false);
  let name = $state('');
  let nameEl = $state<HTMLInputElement>();
  let valueEl = $state<HTMLInputElement>();

  export async function start() {
    adding = true;
    name = '';
    await tick();
    nameEl?.focus();
  }
  async function named(text: string, by: string) {
    name = text.toLowerCase();
    if (!name) return by !== 'tab' && done();
    await tick();
    valueEl?.focus();
  }
  const over = () => ((adding = false), (name = ''));
  /** The row goes once a click that left it is through: what is below moves up then. */
  const done = () => {
    if (!pressed) return over();
    const up = () => setTimeout(() => !nameEl?.matches(':focus') && !valueEl?.matches(':focus') && over(), 0);
    addEventListener('pointerup', up, { once: true, capture: true });
  };
  async function valued(text: string, by: string) {
    if (!text) return by !== 'tab' && done();
    const all = parseTyped(`${name}: ${text}`) ?? [{ name, ...splitImportant(text) }];
    const wrote = s.add(a, all);
    name = '';
    if (by === 'blur') done();
    else {
      await tick();
      nameEl?.focus();
    }
    await wrote;
  }
  const paste = (text: string) => {
    const all = parseTyped(text);
    if (!all) return false;
    void s.add(a, all);
    done();
    return true;
  };
  /** The focus went elsewhere, nothing was written. */
  const left = (e: FocusEvent) => {
    const to = e.relatedTarget as Node | null;
    setTimeout(() => adding && !(e.currentTarget as Node | null)?.contains(to) && !nameEl?.matches(':focus') && !valueEl?.matches(':focus') && done(), 0);
  };
  const title = $derived(own ? (a.inherited ? 'Its style' : 'This element') : a.rule.selector);
  const menu = context(() =>
    tidy([
      titled(title, 'style', own ? undefined : s.usedBy(a)),
      !why && { label: 'Add a property', icon: 'plus', run: () => void start() },
      !!place && !s.host.apart && { label: 'Show in the code', icon: 'code', run: () => s.host.openPlace(place) },
      { label: 'Copy', icon: 'copy', run: () => void navigator.clipboard?.writeText(`${a.rule.selector || '.name'} {\n${a.rule.decls.filter((x) => !x.off).map((x) => `  ${x.name}: ${x.value}${x.important ? ' !important' : ''};`).join('\n')}\n}`) },
      SEP,
      a.inherited && { label: `Pick ${labelOf(a.node)}`, icon: 'target', run: () => s.pick(a.node) },
    ]),
  );
</script>

<section class={['insp-rule', (!a.on || a.state) && 'is-off']} data-rule={a.rule.selector || 'style'} data-fields {@attach menu}>
  <!-- svelte-ignore a11y_no_static_element_interactions (pointing at it lights what it is for) -->
  <header class="insp-rule-head" onpointerenter={() => a.rule.selector && s.lightRule(a)} onpointerleave={() => s.lightRule(null)}>
    <span class={['min-w-0 break-words', own ? 'text-fg-2' : 'font-mono text-fg']}>
      {title}
      {#each a.rule.media as m (m)}<span class="block text-fg-3" title={a.on ? undefined : a.skipped ? `${s.host.inbox()} drops this rule` : 'Not at this width'}>{m}</span>{/each}
    </span>
    <span class="flex-1"></span>
    {#if !own && a.uses > 1}<span class="tabular flex-none text-fg-3" title={`For ${plural(a.uses, 'element')} of the email`}>{a.uses}×</span>{/if}
    {#if place && s.host.apart}<span class="insp-place">line {place.line}</span>{:else if place}<button type="button" class="insp-place" title={`Show in ${place.path || 'the code'}`} onclick={() => s.host.openPlace(place)}>{file ? `${file}:` : 'line '}{place.line}</button>{/if}
    {#if !why}<IconButton size="sm" icon="plus" label="Add a property" class="insp-add" tabindex={-1} onclick={() => void start()} />{/if}
  </header>
  {#each decls as d, i (i)}
    <DeclRow {s} {a} {d} {openGuide} last={why || i < decls.length - 1 ? undefined : () => void start()} />
  {/each}
  {#if adding}
    <!-- svelte-ignore a11y_no_static_element_interactions (only watches the focus) -->
    <div class="insp-decl" onfocusout={left} data-new>
      <span class="insp-check"></span>
      <span class="insp-name"><ValueInput bind:el={nameEl} value={name} label="New property" placeholder="property" eager ends=":" offers={(t) => nameOffers(t ?? '')} pasted={paste} commit={named} /></span><span class="text-fg-3">:</span>
      <span class="insp-value"><ValueInput bind:el={valueEl} value="" label="Its value" placeholder="value" ends=";" numbers offers={(t) => valueOffers(name, t, { colors: s.host.colors(a.rule.block?.path), fonts: s.host.fonts() })} preview={(t) => (t && name && !/var\(/.test(t) ? s.try(a, { [name]: splitImportant(t).value }) : s.endTry())} commit={valued} last={() => undefined} /></span>
    </div>
  {:else if !why}
    <!-- The room under the last one, as in DevTools. -->
    <button type="button" class="insp-more" aria-label="Add a property" onclick={() => void start()}></button>
  {/if}
</section>
