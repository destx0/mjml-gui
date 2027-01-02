<!-- Every property that is set, what it comes to, and who had a say in it: the winner first. -->
<script lang="ts">
  import { keep } from '../../core/fuzzy';
  import { cssWords } from '../../core/cssWords';
  import Icon from '../../ui/kit/Icon.svelte';
  import SearchField from '../../ui/kit/SearchField.svelte';
  import { type Said, colorsIn, reason } from '../cascade';
  import { computed } from '../live';
  import type { InspectSession } from '../session.svelte';
  import { labelOf } from '../tree';

  let { s }: { s: InspectSession } = $props();
  let query = $state('');

  const names = $derived([...(s.look?.props.keys() ?? [])].sort());
  const rows = $derived.by(() => {
    if (!query.trim()) return names;
    const el = s.el;
    // Asked for by name: also what nobody set.
    const rest = el ? [...el.ownerDocument.defaultView!.getComputedStyle(el)].filter((n) => !names.includes(n) && !n.startsWith('-')) : [];
    const text = (n: string) => ({ title: n, keywords: cssWords(n) });
    return [...keep(names, query, text), ...keep(rest, query, text).slice(0, 20)];
  });
  const now = (name: string) => {
    void s.seen;
    return (s.el && computed(s.el, name)) || s.look?.props.get(name)?.[0].decl.final || '';
  };
  const who = (x: Said) => (x.browser ? 'The browser' : x.attr ? `${x.attr}="${x.raw ?? x.decl.value}"` : x.by.rule.selector || (x.by.inherited ? labelOf(x.by.node) : 'This element'));
  const where = (x: Said) => (x.by.rule.place ? `${x.by.rule.place.path.replace(/^.*\//, '') || 'line'}${x.by.rule.place.path ? ':' : ' '}${x.by.rule.place.line}` : '');
  const show = (x: Said) => {
    const { place } = x.by.rule;
    place ? s.host.openPlace(place) : s.host.openNode(x.by.node);
  };
</script>

<div class="p-2"><SearchField bind:value={query} placeholder="Property" aria-label="Search properties" /></div>
<div class="min-h-0 flex-1 overflow-y-auto pb-2" data-ds="clip">
  {#each rows as name (name)}
    {const said = $derived(s.look?.props.get(name))}
    {const on = $derived(s.asked === name)}
    {const value = $derived(now(name))}
    <div data-why={name}>
      <button type="button" disabled={!said} aria-expanded={said ? on : undefined} data-ds="row" class="flex min-h-6 w-full items-center gap-1.5 px-2.5 text-left font-mono" onclick={() => (s.asked = on ? null : name)}>
        <span class={['text-fg-3 transition-transform', on && 'rotate-90', !said && 'invisible']}><Icon name="chevronRight" size={12} /></span>
        <span class="insp-key flex-none">{name}</span>
        <span class="flex min-w-0 flex-1 items-center justify-end gap-1 text-right break-all">
          {#each colorsIn(value).slice(0, 1) as c (c)}<span class="insp-swatch" style:--sw={c}></span>{/each}
          <span class={['min-w-0 break-words', !said && 'text-fg-3']}>{value}</span>
        </span>
      </button>
      {#if on && said}
        <div class="grid gap-0.5 pb-2 pl-7 pr-2.5">
          {#each said as x, i (i)}
            {const lost = $derived(i > 0 && s.look?.beaten.has(x.decl))}
            <button type="button" data-ds="row" class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 rounded-sm px-1.5 py-0.5 text-left font-mono" title={s.host.apart ? undefined : 'Show in the code'} onclick={() => show(x)}>
              <span class={['break-words', lost && 'text-fg-3 line-through']}>{x.decl.name === name ? '' : `${x.decl.name}: `}{x.decl.value}{x.decl.important ? ' !important' : ''}</span>
              <span class="text-right text-fg-3">{where(x)}</span>
              <span class="break-words text-fg-2">{who(x)}</span>
              <span class="text-right font-sans text-fg-3">{i === 0 ? 'wins' : lost ? reason(said[0], x) : 'counts in part'}</span>
            </button>
          {/each}
          {#if said[0] && s.changed.get(said[0].decl) !== undefined}<span class="px-1.5 text-warn">{s.host.inbox()} shows {s.changed.get(said[0].decl) || 'nothing'}</span>{/if}
        </div>
      {/if}
    </div>
  {:else}
    <div class="px-3 py-6 text-center text-fg-3">{names.length ? 'No property like that' : 'Nothing is set here'}</div>
  {/each}
</div>
