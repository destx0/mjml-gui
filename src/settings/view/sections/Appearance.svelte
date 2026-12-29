<script lang="ts">
  import Button from '../../../ui/kit/Button.svelte';
  import OptionCard from '../../../ui/kit/OptionCard.svelte';
  import Segmented from '../../../ui/kit/Segmented.svelte';
  import Icon from '../../../ui/kit/Icon.svelte';
  import { ICON_PACKS, type IconPackId, applyIconPack, currentIconPack, onIconPackChange } from '../../../icons';
  import { getActiveDockHost, getDockHost } from '../../../ui/dock/host';
  import { DOCK_PRESETS, type DockPresetId } from '../../../ui/dock/presets';
  import { clearLayout } from '../../../ui/dock/store';
  import { ALL_ARTS, FOOT_ARTS, type FootArtChoice, type FootArtId } from '../../../ui/footArt/arts';
  import { artReady, artsLoading, loadArt, loadAllArts, onArts, readArts, removeArts } from '../../../ui/footArt/download';
  import { PAINTED_ARTS, type PaintedArtId } from '../../../ui/footArt/painted';
  import { ART_THUMBS } from '../../../ui/footArt/thumbs';
  import { footArtSvg } from '../../../ui/footArt/scenes';
  import { fromStore } from '../../../ui/kit/store';
  import { LOOKS, type LookId, applyLook, currentLook, onLookChange } from '../../../ui/looks';
  import { applyTheme, currentThemeId, getThemePalette, listThemes, onThemeChange } from '../../../ui/theme';
  import { onPref, pref } from '../../preferences';
  import { setSetting, settingById } from '../../schema';
  import type { SectionContext } from '../../ui';
  import Group from '../Group.svelte';
  import LookPreview from '../LookPreview.svelte';
  import Row from '../Row.svelte';
  import Settings from '../Settings.svelte';

  let { ctx }: { ctx: SectionContext } = $props();

  const themes = listThemes();
  let polarity = $state<'all' | 'dark' | 'light'>('all');
  let themeId = $state(currentThemeId());
  let lookId = $state<LookId>(currentLook());
  let packId = $state<IconPackId>(currentIconPack());

  /** Pointing at a card previews it; leaving goes back to the chosen one. */
  let tryingTheme = false;
  let themeTimer = 0;
  let tryingLook = false;
  let tryingPack = false;

  $effect(() => onThemeChange((t) => tryingTheme || (themeId = t.id)));
  $effect(() => onLookChange((l) => tryingLook || (lookId = l)));
  $effect(() => onIconPackChange((p) => tryingPack || (packId = p)));

  function previewTheme(id: string) {
    clearTimeout(themeTimer);
    themeTimer = window.setTimeout(() => {
      tryingTheme = id !== themeId;
      applyTheme(id, false);
    }, 140);
  }
  function revertTheme() {
    clearTimeout(themeTimer);
    if (tryingTheme) applyTheme(themeId, false);
    tryingTheme = false;
  }
  function chooseTheme(id: string) {
    clearTimeout(themeTimer);
    tryingTheme = false;
    themeId = id;
    applyTheme(id, true);
  }

  function previewLook(id: LookId) {
    tryingLook = id !== lookId;
    applyLook(id, false);
  }
  function revertLook() {
    if (tryingLook) applyLook(lookId, false);
    tryingLook = false;
  }
  function chooseLook(id: LookId) {
    tryingLook = false;
    lookId = applyLook(id, true);
  }

  function previewPack(id: IconPackId) {
    tryingPack = id !== packId;
    applyIconPack(id, false);
  }
  function revertPack() {
    if (tryingPack) applyIconPack(packId, false);
    tryingPack = false;
  }
  function choosePack(id: IconPackId) {
    tryingPack = false;
    packId = applyIconPack(id, true);
  }

  $effect(() => () => {
    revertTheme();
    revertLook();
    revertPack();
  });

  /** Drawn in the theme on screen, also one that is only pointed at. */
  const artTheme = fromStore(() => getThemePalette(currentThemeId())!, onThemeChange);
  const art = fromStore(() => pref('studioArt'), (fn) => onPref(['studioArt'], fn));
  const artSetting = settingById('studioArt');
  const ARTS: { id: FootArtChoice; label: string }[] = [{ id: 'off', label: 'Off' }, ...FOOT_ARTS];
  const picture = (id: FootArtChoice) => (id === 'off' ? '' : `url("data:image/svg+xml,${encodeURIComponent(footArtSvg(id as FootArtId, 'panel', artTheme.current))}")`);

  /** Which painted ones are in this browser, and which are on their way. */
  const got = fromStore(() => ({ ready: PAINTED_ARTS.filter((a) => artReady(a.id)).length, busy: artsLoading() }), onArts);
  $effect(() => void readArts());
  const missing = $derived(got.current && PAINTED_ARTS.filter((a) => !artReady(a.id)));
  const size = (bytes: number) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1)} MB`);
  function choosePainted(id: PaintedArtId) {
    setSetting(artSetting, id, ctx.editor);
    void loadArt(id);
  }

  const activeLookInfo = $derived(LOOKS.find((l) => l.id === lookId) ?? LOOKS[0]);
  const shown = $derived(polarity === 'all' ? themes : themes.filter((t) => t.mode === polarity));

  function applyDockPreset(id: DockPresetId) {
    const host = getDockHost(ctx.editor) ?? getActiveDockHost();
    host?.applyPreset(id);
  }
  function resetDockLayout() {
    const host = getDockHost(ctx.editor) ?? getActiveDockHost();
    if (host) host.resetLayout();
    else clearLayout('editor', null);
  }
</script>

<Group title="Look">
  {#snippet aside()}
    {#if activeLookInfo.suggestedPalette !== themeId}
      <Button size="sm" title="The palette this Look was drawn with" onclick={() => chooseTheme(activeLookInfo.suggestedPalette)}>Try {activeLookInfo.suggestedPaletteName}</Button>
    {/if}
  {/snippet}
  <Row id="look" label="Structural look" keywords="look theme style appearance {LOOKS.map((l) => l.keywords).join(' ')}" stack bare>
    <!-- svelte-ignore a11y_interactive_supports_focus (its radios take the focus) -->
    <div class="grid w-full grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2 pt-1" role="radiogroup" aria-label="Structural look" onpointerleave={revertLook}>
      {#each LOOKS as l (l.id)}
        <OptionCard on={l.id === lookId} name={l.name} detail={l.tagline} ontry={() => previewLook(l.id)} onchoose={() => chooseLook(l.id)}><LookPreview id={l.id} /></OptionCard>
      {/each}
    </div>
  </Row>
</Group>

<Group title="Icon pack">
  <Row id="iconPack" label="Icon style" keywords="pack icon style colorful multicolor {ICON_PACKS.map((p) => p.keywords).join(' ')}" stack bare>
    <!-- svelte-ignore a11y_interactive_supports_focus (its radios take the focus) -->
    <!-- Three to a row at most: nine packs are three full rows. -->
    <div class="grid w-full grid-cols-[repeat(auto-fill,minmax(max(150px,calc((100%-16px)/3)),1fr))] gap-2 pt-1" role="radiogroup" aria-label="Icon pack" onpointerleave={revertPack}>
      {#each ICON_PACKS as p (p.id)}
        <OptionCard on={p.id === packId} name={p.name} detail={p.tagline} ontry={() => previewPack(p.id)} onchoose={() => choosePack(p.id)}>
          <span class="flex h-10 items-center justify-between px-1 text-fg">
            {#each p.sample as sampleName (sampleName)}<Icon name={sampleName} size={18} pack={p.id} />{/each}
          </span>
        </OptionCard>
      {/each}
    </div>
  </Row>
</Group>

<Group title="Artwork">
  {#snippet aside()}
    {#if got.current.busy.length}
      <span class="text-2xs text-fg-2" role="status">Downloading… {PAINTED_ARTS.length - missing.length} of {PAINTED_ARTS.length}</span>
    {:else if missing.length}
      <Button size="sm" title="Keeps them in this browser, so they also work offline" onclick={() => loadAllArts()}>Download all ({size(missing.reduce((n, a) => n + a.bytes, 0))})</Button>
    {:else}
      <Button size="sm" title="Deletes the pictures from this browser. They can be downloaded again." onclick={() => removeArts(art.current)}>Remove downloads</Button>
    {/if}
  {/snippet}
  <Row id="studioArt" label={artSetting.label} hint={artSetting.hint} tip={artSetting.tip} keywords="artwork {artSetting.keywords} {ALL_ARTS.map((a) => a.label).join(' ')} download painted" changed={art.current !== 'off'} stack>
    <div class="grid w-full grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2" role="radiogroup" aria-label={artSetting.label}>
      {#each ARTS as a (a.id)}
        <OptionCard on={a.id === art.current} name={a.label} onchoose={() => setSetting(artSetting, a.id, ctx.editor)}>
          <span class="block h-18 w-full rounded-sm" style="background:{picture(a.id) && `${picture(a.id)} 50% 100% / cover no-repeat, `}var(--mj-canvas)" data-art={a.id}></span>
        </OptionCard>
      {/each}
      <span class="col-span-full pt-2 text-2xs text-fg-2">Painted, in their own colours. Each is downloaded once.</span>
      {#each PAINTED_ARTS as a (a.id)}
        <OptionCard on={a.id === art.current} name={a.label} detail={got.current && artReady(a.id) ? a.hint : got.current.busy.includes(a.id) ? 'Downloading…' : `Download, ${size(a.bytes)}`} onchoose={() => choosePainted(a.id)}>
          <span class="block h-18 w-full rounded-sm" style="background:url('{ART_THUMBS[a.id]}') 50% 100% / cover no-repeat, var(--mj-canvas)" data-art={a.id}></span>
        </OptionCard>
      {/each}
    </div>
  </Row>
</Group>

<Group title="Theme">
  {#snippet aside()}
    <Segmented
      size="sm"
      label="Show themes"
      options={[
        { value: 'all', label: `All ${themes.length}` },
        { value: 'dark', label: 'Dark' },
        { value: 'light', label: 'Light' },
      ]}
      value={polarity}
      onchange={(v) => (polarity = v)} />
  {/snippet}
  <Row id="theme" label="Colour theme" keywords="theme dark light palette omarchy color colour" stack bare>
    <!-- svelte-ignore a11y_interactive_supports_focus (its radios take the focus) -->
    <div class="grid w-full grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2 pt-1" role="radiogroup" aria-label="Colour theme" onpointerleave={revertTheme}>
      {#each shown as t (t.id)}
        <OptionCard on={t.id === themeId} name={t.name} detail={t.mode === 'dark' ? 'Dark' : 'Light'} ontry={() => previewTheme(t.id)} onchoose={() => chooseTheme(t.id)}>
          <span class="relative block h-15 w-full overflow-hidden rounded-sm" style="background:{t.swatches[0]}">
            <span class="absolute inset-y-0 left-0 w-[30%]" style="background:{t.swatches[1]}"></span>
            <span class="absolute left-[38%] right-3 top-3 h-1.5 rounded-full" style="background:{t.swatches[3]};opacity:.85"></span>
            <span class="absolute left-[38%] right-8 top-6 h-1.5 rounded-full" style="background:{t.swatches[3]};opacity:.4"></span>
            <span class="absolute bottom-2 left-[38%] flex gap-1">
              <i class="block h-2.5 w-5 rounded-sm" style="background:{t.swatches[4]}"></i>
              {#each [7, 6, 5] as n (n)}<i class="block size-2.5 rounded-sm" style="background:{t.swatches[n]}"></i>{/each}
            </span>
            <span class="absolute left-2 top-3 h-1 w-[16%] rounded-full" style="background:{t.swatches[2]}"></span>
          </span>
        </OptionCard>
      {/each}
    </div>
  </Row>
</Group>

<Group title="Panel layout">
  <Row id="dockPresets" label="Dock presets" hint="Rearrange panels across Left, Right and Bottom docks." keywords="dock preset layout panels workspace default code design review focus zen" stack>
    <div class="flex flex-wrap items-center gap-1.5">
      {#each DOCK_PRESETS as preset (preset.id)}
        <Button size="sm" icon={preset.icon} title={preset.title} onclick={() => applyDockPreset(preset.id)}>{preset.label}</Button>
      {/each}
    </div>
  </Row>
  <Row id="dockReset" label="Reset panel layout" hint="Put every panel and rail back in its default dock." keywords="reset layout restore layout panels dock default">
    <Button size="sm" icon="reset" onclick={resetDockLayout}>Reset layout</Button>
  </Row>
</Group>

<Settings section="appearance" without={['Artwork']} {ctx} />
