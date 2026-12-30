<!--
  Looks, icon packs and palettes in one window, found by one search. Pointing
  at a card tries it on the whole app; leaving it goes back. A Look or a pack
  is kept when it is clicked; a palette too, and that closes the window.
-->
<script lang="ts">
  import { best } from '../../core/fuzzy';
  import { applyIconPack, currentIconPack, ICON_PACKS, type IconPackId } from '../../icons';
  import Button from '../kit/Button.svelte';
  import OptionCard from '../kit/OptionCard.svelte';
  import SearchField from '../kit/SearchField.svelte';
  import Segmented from '../kit/Segmented.svelte';
  import { applyLook, currentLook, type LookId, LOOKS } from '../looks';
  import { applyTheme, currentThemeId, listThemes } from '../theme';
  import { themeWords } from '../themeWords';
  import LookPicture from './LookPicture.svelte';
  import PackPicture from './PackPicture.svelte';
  import ThemePicture from './ThemePicture.svelte';

  let { onpick }: { /** A palette was clicked: that is the answer. */ onpick: () => void } = $props();

  const themes = listThemes();
  const dark = themes.filter((t) => t.mode === 'dark').length;
  const before = currentThemeId();

  let look = $state<LookId>(currentLook());
  let pack = $state<IconPackId>(currentIconPack());
  let theme = $state(before);
  let query = $state('');
  let mode = $state<'all' | 'dark' | 'light'>('all');
  let body: HTMLElement;
  let search = $state<HTMLInputElement | null>(null);

  const words = $derived(query.trim());
  const looks = $derived(words ? best([...LOOKS], words, (l) => ({ title: l.name, keywords: `${l.id} ${l.tagline} ${l.keywords}` })) : LOOKS);
  const packs = $derived(words ? best([...ICON_PACKS], words, (p) => ({ title: p.name, keywords: `${p.id} ${p.tagline} ${p.keywords}` })) : ICON_PACKS);
  const palettes = $derived(best(themes.filter((t) => mode === 'all' || t.mode === mode), query, (t) => ({ title: t.name, keywords: themeWords(t) })));
  const worn = $derived(LOOKS.find((l) => l.id === look)!);

  const wear = (id: string) => {
    theme = id;
    applyTheme(id, false);
  };
  const pick = (id: string) => {
    wear(id);
    onpick();
  };

  /** The window closed: what was chosen stays, what was only tried goes. */
  export function finish(keep: boolean): string | null {
    applyLook(look, false);
    applyIconPack(pack, false);
    applyTheme(keep ? theme : before, keep);
    return keep ? theme : null;
  }

  /** Arrows walk the cards of a group, as they lie; ↓ in the search goes to the first one worth it. */
  function onkeydown(e: KeyboardEvent) {
    const at = e.target as HTMLElement;
    const inSearch = at.matches('input');
    const across = { ArrowLeft: -1, ArrowRight: 1 }[e.key] ?? 0;
    const down = { ArrowUp: -1, ArrowDown: 1 }[e.key] ?? 0;
    if (!(across || down) || (inSearch && !down) || (!inSearch && !at.closest('[data-cards]'))) return;
    const group = inSearch ? (body.querySelector<HTMLElement>('[data-cards="palettes"]') ?? body.querySelector<HTMLElement>('[data-cards]')) : at.closest<HTMLElement>('[data-cards]');
    const cards = Array.from(group?.querySelectorAll<HTMLElement>('[role="radio"]') ?? []);
    if (!cards.length) return;
    e.preventDefault();
    const columns = cards.filter((c) => c.offsetTop === cards[0].offsetTop).length;
    const i = inSearch ? cards.findIndex((c) => c.getAttribute('aria-checked') === 'true') : cards.indexOf(at);
    const next = inSearch ? Math.max(0, i) : across ? (i + across + cards.length) % cards.length : i + down * columns;
    const card = cards[next];
    card?.focus();
    card?.scrollIntoView?.({ block: 'nearest' });
  }
  /** Enter in the search applies: what it found, unless what is worn is among it. Before the dialog hears it and closes. */
  function onenter(e: KeyboardEvent) {
    if (e.key === 'Enter' && e.target === search && palettes[0] && !palettes.some((t) => t.id === theme)) wear(palettes[0].id);
  }
  /** One card a group is reached with Tab: the chosen one, or the first. */
  const tab = (ids: readonly { id: string }[], chosen: string, id: string) => (id === (ids.some((x) => x.id === chosen) ? chosen : ids[0]?.id) ? 0 : -1);
</script>

<svelte:window onkeydowncapture={onenter} />

<!-- svelte-ignore a11y_no_static_element_interactions (keys for what is in it) -->
<div class="flex min-h-0 flex-1 flex-col gap-3" {onkeydown} data-theme-picker>
  <div class="flex items-center gap-2 pt-px">
    <SearchField bind:value={query} bind:el={search} class="min-w-0 flex-1" placeholder="Search {themes.length} palettes, {LOOKS.length} looks, {ICON_PACKS.length} icon packs…" aria-label="Search themes, looks, and icon packs" />
    <Segmented
      label="Show palettes"
      value={mode}
      onchange={(v) => (mode = v)}
      options={[
        { value: 'all', label: `All (${themes.length})` },
        { value: 'dark', label: `Dark (${dark})` },
        { value: 'light', label: `Light (${themes.length - dark})` },
      ]} />
  </div>

  <div bind:this={body} class="-mx-4.5 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4.5 py-0.5">
    {#if looks.length}
      <section>
        <div class="mb-1.5 flex min-h-6 items-center justify-between gap-2">
          <h3 data-ds="label">Look</h3>
          {#if worn.suggestedPalette !== theme}
            <Button size="sm" title="The palette this Look was drawn with" data-suggest onclick={() => (wear(worn.suggestedPalette), search?.focus())}>Suggested palette: {worn.suggestedPaletteName}</Button>
          {/if}
        </div>
        <div class="grid grid-cols-4 gap-2 max-[540px]:grid-cols-2" role="radiogroup" tabindex="-1" aria-label="Look" data-cards="looks" onpointerleave={() => applyLook(look, false)} onfocusout={() => applyLook(look, false)}>
          {#each looks as l (l.id)}
            <OptionCard
              on={l.id === look}
              name={l.shortName}
              title="{l.name} — {l.tagline}"
              tabindex={tab(looks, look, l.id)}
              data-look-id={l.id}
              ontry={() => applyLook(l.id, false)}
              onfocus={() => applyLook(l.id, false)}
              onchoose={() => (look = applyLook(l.id, true))}><LookPicture id={l.id} /></OptionCard>
          {/each}
        </div>
      </section>
    {/if}

    {#if packs.length}
      <section>
        <div class="mb-1.5 flex min-h-6 items-center"><h3 data-ds="label">Icon pack</h3></div>
        <div class="grid grid-cols-5 gap-2 max-[540px]:grid-cols-2" role="radiogroup" tabindex="-1" aria-label="Icon pack" data-cards="packs" onpointerleave={() => applyIconPack(pack, false)} onfocusout={() => applyIconPack(pack, false)}>
          {#each packs as p (p.id)}
            <OptionCard
              on={p.id === pack}
              name={p.name}
              title="{p.name} — {p.tagline}"
              tabindex={tab(packs, pack, p.id)}
              data-pack-id={p.id}
              ontry={() => applyIconPack(p.id, false)}
              onfocus={() => applyIconPack(p.id, false)}
              onchoose={() => (pack = applyIconPack(p.id, true))}><PackPicture pack={p} size={15} class="py-0.5" /></OptionCard>
          {/each}
        </div>
      </section>
    {/if}

    {#if palettes.length}
      <section>
        <div class="mb-1.5 flex min-h-6 items-center"><h3 data-ds="label">Color palette</h3></div>
        <div class="grid grid-cols-4 gap-2 max-[540px]:grid-cols-2" role="radiogroup" tabindex="-1" aria-label="Color palette" data-cards="palettes" onpointerleave={() => applyTheme(theme, false)}>
          {#each palettes as t (t.id)}
            <OptionCard
              on={t.id === theme}
              name={t.name}
              title="{t.name}, {t.mode}"
              tabindex={tab(palettes, theme, t.id)}
              data-theme-id={t.id}
              ontry={() => applyTheme(t.id, false)}
              onfocus={() => wear(t.id)}
              onchoose={() => pick(t.id)}><ThemePicture theme={t} class="h-10" /></OptionCard>
          {/each}
        </div>
      </section>
    {/if}

    {#if !looks.length && !packs.length && !palettes.length}
      <p class="py-10 text-center text-xs text-fg-2" data-none>Nothing matches “{words}”</p>
    {/if}
  </div>
</div>
