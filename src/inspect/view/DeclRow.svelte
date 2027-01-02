<!-- One declaration as written: on or off, its name, its value; what overrules it, and what the inboxes make of it. -->
<script lang="ts">
  import { SEP, context, tidy, titled } from '../../core/contextMenu';
  import Button from '../../ui/kit/Button.svelte';
  import Icon from '../../ui/kit/Icon.svelte';
  import { type Applied, colorsIn, valid } from '../cascade';
  import { type NewDecl, parseTyped, splitImportant, words } from '../edits';
  import type { InspectSession } from '../session.svelte';
  import { nameOffers, valueOffers } from '../suggest';
  import type { IDecl } from '../types';
  import ColorPick from './ColorPick.svelte';
  import ValueInput from './ValueInput.svelte';

  type Props = { s: InspectSession; a: Applied; d: IDecl; openGuide?: (slug: string) => void; /** After its value: another one. */ last?: () => void };
  let { s, a, d, openGuide, last }: Props = $props();

  let told = $state(false);
  const colors = () => s.host.colors(a.rule.block?.path);
  const why = $derived(d.at ? s.canEdit(a) : d.from ? 'Written by a mixin: click its line to change it there' : 'Written by a loop: change it in the code');
  const beaten = $derived(s.look?.beaten.get(d));
  const wrong = $derived(!d.off && d.final !== undefined && !valid(d.name, d.final));
  const troubles = $derived(s.troubles(a, d).filter((t) => t.severity !== 'hint'));
  const fix = $derived(told ? s.fixOf(a, d) : undefined);
  const instead = $derived(s.changed.get(d));
  const full = $derived(`${d.value}${d.important ? ' !important' : ''}`);
  /** The colours of the value, each with the word it is written as. */
  const swatches = $derived.by(() => {
    if (d.final === undefined && !d.off) return [];
    const [src, out] = [words(d.value), words(d.final ?? d.value)];
    if (src.length !== out.length) return src.length === 1 ? colorsIn(d.final ?? '').slice(0, 3).map((color) => ({ color, i: -1 })) : [];
    return out.flatMap((w, i) => (colorsIn(w).length === 1 && colorsIn(w)[0] === w ? [{ color: w, i }] : []));
  });
  const swap = (i: number, text: string) => words(d.value).map((w, k) => (k === i ? text : w)).join(' ');
  const plainOf = (text: string) => {
    // A name of a colour is no colour to the browser.
    const name = colors().find((c) => c.name === text);
    return name ? name.value : text;
  };
  const show = (text: string | null) => {
    if (text === null) return s.endTry();
    const { value } = splitImportant(text);
    const real = value.replace(/var\(\s*--[\w-]+\s*\)/g, (v) => plainOf(v));
    if (!/var\(/.test(real)) s.try(a, { [d.name]: real });
  };
  const setValue = (text: string) => {
    if (!text) return s.remove(a, d);
    const all = parseTyped(`${d.name}: ${text}`) ?? [];
    if (all.length > 1) return s.change(a, d, all[0]).then(() => s.add(a, all.slice(1) as NewDecl[], d));
    const { value, important } = splitImportant(text);
    return s.change(a, d, { value, important });
  };
  const menu = context(() =>
    tidy([
      titled(`${d.name}: ${full}`, 'style'),
      { label: 'Why it looks like this', icon: 'info', run: () => ((s.asked = d.name), s.setTab('why')) },
      { label: 'Copy', icon: 'copy', run: () => void navigator.clipboard?.writeText(`${d.name}: ${full};`) },
      { label: 'Copy the rule', icon: 'copy', run: () => void navigator.clipboard?.writeText(`${a.rule.selector || '.name'} {\n${a.rule.decls.filter((x) => !x.off).map((x) => `  ${x.name}: ${x.value}${x.important ? ' !important' : ''};`).join('\n')}\n}`) },
      SEP,
      !why && !!a.rule.selector && a.uses > 1 && { label: 'Only for this element', icon: 'target', run: () => void s.change(a, d, {}, true) },
      !why && { label: d.off ? 'Turn on' : 'Turn off', icon: d.off ? 'eye' : 'noneMark', run: () => void s.toggle(a, d) },
      !why && { label: 'Delete', icon: 'trash', danger: true, run: () => void s.remove(a, d) },
    ]),
  );
</script>

<div class={['insp-decl', (d.off || beaten) && 'is-idle', (beaten || d.off) && 'is-beaten']} data-decl={d.name} {@attach menu}>
  <input
    type="checkbox"
    class="insp-check"
    tabindex="-1"
    checked={!d.off}
    disabled={!!why}
    aria-label={`${d.name} on`}
    onchange={() => void s.toggle(a, d)} />
  <span class="insp-name">
    <ValueInput
      value={d.name}
      label={`Property ${d.name}`}
      readonly={!!why}
      title={why}
      eager
      ends=":"
      offers={(t) => nameOffers(t ?? '')}
      commit={(name) => (name ? s.change(a, d, { name: name.toLowerCase() }) : s.remove(a, d))} /></span
  ><span class="text-fg-3">:</span>
  {#each swatches as w, k (k)}
    <ColorPick color={w.color} readonly={!!why || w.i < 0} {colors} preview={(c) => show(c === null ? null : swap(w.i, c))} use={(c) => void s.change(a, d, { value: swap(w.i, c) })} />
  {/each}
  <span class="insp-value">
    <ValueInput
      value={full}
      label={`Value of ${d.name}`}
      readonly={!!why}
      title={beaten ? `Overruled by ${beaten.browser ? 'the browser: ' : beaten.attr ? `${beaten.attr}=` : `${beaten.by.rule.selector || 'the element’s own style'}: `}${beaten.decl.value}` : (why ?? (d.final !== undefined && d.final !== d.value ? d.final : undefined))}
      numbers
      ends=";"
      offers={(t) => valueOffers(d.name, t, { colors: colors(), fonts: s.host.fonts() })}
      preview={show}
      {last}
      commit={setValue} />
  </span>
  {#if wrong}
    <span class="flex-none text-warn" title="Browsers don’t know this: nothing happens"><Icon name="alert" size={13} /></span>
  {/if}
  {#if beaten}
    <button type="button" tabindex="-1" class="insp-mark text-fg-3" aria-label={`Why ${d.name} doesn’t count`} title="Overruled: see by what" onclick={() => ((s.asked = d.name), s.setTab('why'))}><Icon name="info" size={13} /></button>
  {/if}
  {#if troubles.length}
    <button
      type="button"
      tabindex="-1"
      class={['insp-mark is-shown', troubles.some((t) => t.severity === 'error') ? 'text-danger' : 'text-warn']}
      aria-expanded={told}
      aria-label={`Inbox trouble with ${d.name}`}
      title={troubles.map((t) => `${t.fails ? 'Fails' : 'Partly works'} in ${t.who}`).join('\n')}
      onclick={() => (told = !told)}><Icon name="mail" size={13} /></button>
  {/if}
  {#if d.from}
    <button type="button" class="insp-place" onclick={() => s.host.openPlace(d.from!)}>{d.from.path.replace(/^.*\//, '')}:{d.from.line}</button>
  {/if}
</div>
{#if instead !== undefined && !beaten}
  <div class="insp-note text-warn">{s.host.inbox()} shows {instead || 'nothing'}</div>
{/if}
{#if told}
  {#each troubles as t (t.slug)}
    <div class="insp-note">
      <span>{t.fails ? 'Fails' : 'Partly works'} in {t.who}</span>
      {#if t.instead}<span class="text-fg-3">{t.instead}</span>{/if}
      <span class="-ml-1.5 flex flex-wrap">
        {#if fix}<Button variant="ghost" size="sm" icon="check" onclick={() => void s.fix(a, d, fix)}>{fix.label}</Button>{/if}
        {#if openGuide}<Button variant="ghost" size="sm" icon="mail" onclick={() => openGuide(t.slug)}>Compatibility</Button>{/if}
      </span>
    </div>
  {/each}
{/if}
