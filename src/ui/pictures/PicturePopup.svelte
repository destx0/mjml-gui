<!-- Choose a picture: a placeholder with a size and a cid name, a picture of the project, or a file. -->
<script lang="ts">
  import type { Editor } from 'grapesjs';
  import { onMount } from 'svelte';
  import { assetForCid } from '../../cidAssets';
  import { displayAssetUrl, getLibraryActions, getLibraryContext } from '../../library/context';
  import { scrubInput } from '../../core/scrubInput';
  import { cidName } from '../../placeholder';
  import { besides } from '../place';
  import Button from '../kit/Button.svelte';
  import SearchField from '../kit/SearchField.svelte';
  import TextInput from '../kit/TextInput.svelte';
  import type { PictureAsk, PictureSize } from './types';

  type Props = { editor: Editor; ask: PictureAsk; close: (refocus?: boolean) => void };
  let { editor, ask, close }: Props = $props();

  const SIZES: [number, number, string][] = [
    [600, 300, 'Banner'],
    [600, 200, 'Low banner'],
    [300, 200, 'Half the width'],
    [200, 200, 'Square'],
    [120, 120, 'Logo'],
    [60, 60, 'Icon'],
  ];
  const MAX = 2000;
  /** With more pictures than this there is a search. */
  const MANY = 8;

  // What it opened with: it asks once.
  // svelte-ignore state_referenced_locally
  const { src: was, size: had, fresh, anchor } = ask;
  const first = cidName(was) || cidName(fresh);
  let name = $state(first);
  let width = $state(String(had?.width ?? ''));
  let height = $state(String(had?.height ?? ''));
  let query = $state('');
  let error = $state('');
  let busy = $state(false);
  let over = $state(false);
  let el = $state<HTMLElement>();
  let field = $state<HTMLInputElement>();
  let files = $state<HTMLInputElement>();
  let place = $state({ left: 0, top: 0 });

  /** A name every client finds its picture by: no spaces, nothing that ends an attribute or a `url()`. */
  const clean = (s: string) => s.trim().replace(/^cid:/i, '').trim().replace(/\s+/g, '-').replace(/[<>"'()\\]/g, '');
  const side = (s: string) => {
    const n = Math.round(Number(s.trim().replace(/px$/i, '')));
    return s.trim() && n >= 1 && n <= MAX ? n : undefined;
  };
  const cid = $derived(clean(name));
  const size = $derived.by((): PictureSize | undefined => {
    const [w, h] = [side(width), side(height)];
    return had && w && h ? { width: w, height: h } : undefined;
  });
  const ok = $derived(!!cid && (!had || !!size));

  const { assetUrl, assets } = $derived.by(() => getLibraryContext(editor));
  /** The project's picture that has this name already. */
  const known = $derived(cid && assetUrl ? assetForCid(cid, (p) => !!assetUrl(p)) : undefined);
  const all = $derived((assets?.() || []).filter((p) => /\.(png|jpe?g|gif|webp|svg)$/i.test(p)).sort());
  const shown = $derived(all.filter((p) => p.toLowerCase().includes(query.trim().toLowerCase())));
  const now = $derived(/^\s*cid:/i.test(was) ? assetUrl && assetForCid(was, (p) => !!assetUrl(p)) : was.replace(/^\s*\.?\//, ''));
  const preview = $derived(cid ? displayAssetUrl(`cid:${cid}`, editor, size?.width, size?.height) : '');
  const canAdd = $derived(!!getLibraryActions(editor)?.addAsset);
  const sized = (el: Element) => scrubInput(el as HTMLInputElement, { min: 1, max: MAX });
  const fileName = (p: string) => p.split('/').pop() || p;

  function pick(src: string, sized?: PictureSize) {
    close();
    ask.onPick({ src, size: sized });
  }
  function use() {
    if (!ok) return;
    const changed = !!size && (size.width !== had?.width || size.height !== had?.height);
    pick(`cid:${cid}`, changed || !known ? size : undefined);
  }

  async function add(list: Iterable<File> | null | undefined) {
    const file = Array.from(list || []).find((f) => f.type.startsWith('image/'));
    const store = getLibraryActions(editor)?.addAsset;
    if (!file || busy) return;
    if (!store) return void (error = 'Open a project to add pictures');
    busy = true;
    error = '';
    try {
      // A name typed here is the file's name too: the cid finds it.
      const ext = /\.[^.]+$/.exec(file.name)?.[0] || `.${file.type.split('/')[1].replace('+xml', '')}`;
      const path = await store(cid && cid !== first && !known ? new File([file], cid.replace(/\.[^.]+$/, '') + ext, { type: file.type }) : file);
      // Closed meanwhile: it is in the project, nothing else changes.
      if (el?.isConnected) pick(path);
    } catch (e) {
      error = `Couldn’t add it: ${(e as Error)?.message || e}`;
    } finally {
      busy = false;
    }
  }

  function settle() {
    if (!el) return;
    place = besides(anchor, el);
  }

  onMount(() => {
    settle();
    field?.focus();
    field?.select();
    const views = [window, editor.Canvas.getWindow()].filter(Boolean) as Window[];
    const outside = (e: Event) => el?.contains(e.target as Node) || close(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    };
    const grown = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(settle);
    el && grown?.observe(el);
    views.forEach((w) => (w.addEventListener('pointerdown', outside, true), w.addEventListener('keydown', esc, true)));
    window.addEventListener('resize', settle);
    return () => {
      grown?.disconnect();
      views.forEach((w) => (w.removeEventListener('pointerdown', outside, true), w.removeEventListener('keydown', esc, true)));
      window.removeEventListener('resize', settle);
    };
  });
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  bind:this={el}
  class={['ui pop fixed z-[40] flex flex-col gap-2 overflow-y-auto p-2.5 text-xs', { over }]}
  data-ds="pop"
  data-picture-popup
  style:left="{place.left}px"
  style:top="{place.top}px"
  role="dialog"
  tabindex="-1"
  aria-label="Choose a picture"
  onkeydown={(e) => e.stopPropagation()}
  onpaste={(e) => {
    if (!Array.from(e.clipboardData?.files || []).some((f) => f.type.startsWith('image/'))) return;
    e.preventDefault();
    void add(e.clipboardData?.files);
  }}
  ondragover={(e) => {
    e.preventDefault();
    over = true;
  }}
  ondragleave={() => (over = false)}
  ondrop={(e) => {
    e.preventDefault();
    over = false;
    void add(e.dataTransfer?.files);
  }}>
  <form
    class="flex flex-col gap-2"
    onsubmit={(e) => {
      e.preventDefault();
      use();
    }}>
    <div class="preview">{#if preview}<img src={preview} alt="" />{/if}</div>
    <label class="flex items-center gap-1.5">
      <span class="w-7 font-mono text-fg-3" title="The name the email finds this picture by">cid:</span>
      <TextInput bind:el={field} bind:value={name} mono aria-label="CID name" aria-invalid={!cid} autocomplete="off" spellcheck="false" class="min-w-0 flex-1" />
    </label>
    {#if had}
      <div class="flex items-center gap-1.5">
        <span class="w-7 text-fg-3">Size</span>
        <TextInput {@attach sized} bind:value={width} inputmode="numeric" aria-label="Width" title="Width (px)" aria-invalid={!side(width)} autocomplete="off" class="w-0 min-w-0 flex-1 tabular-nums" />
        <span class="text-fg-3">×</span>
        <TextInput {@attach sized} bind:value={height} inputmode="numeric" aria-label="Height" title="Height (px)" aria-invalid={!side(height)} autocomplete="off" class="w-0 min-w-0 flex-1 tabular-nums" />
      </div>
      <div class="grid grid-cols-3 gap-1">
        {#each SIZES as [w, h, label] (label)}
          <button type="button" class="size" title={label} aria-pressed={size?.width === w && size?.height === h} onclick={() => ((width = String(w)), (height = String(h)))}>
            <i style:aspect-ratio="{w} / {h}"></i>{w}×{h}
          </button>
        {/each}
      </div>
    {/if}
    <Button type="submit" variant="primary" size="sm" disabled={!ok}>{known ? `Use ${fileName(known)}` : 'Use placeholder'}</Button>
  </form>

  <div class="flex items-center gap-1.5">
    <span class="flex-1 text-fg-3">Project pictures</span>
    {#if canAdd}<Button size="sm" variant="ghost" icon="upload" title="From this computer. Dropping or pasting one here works too" disabled={busy} onclick={() => files?.click()}>Upload</Button>{/if}
  </div>
  <input bind:this={files} type="file" accept="image/*" hidden onchange={(e) => void add(e.currentTarget.files)} />
  {#if all.length > MANY}<SearchField bind:value={query} placeholder="Search pictures" aria-label="Search pictures" />{/if}
  {#if all.length}
    <div class="grid max-h-[124px] grid-cols-4 gap-1 overflow-y-auto" data-pictures>
      {#each shown as path (path)}
        <button type="button" class="thumb" title={fileName(path)} aria-label={fileName(path)} aria-pressed={path === now} onclick={() => pick(path)}><img src={assetUrl?.(path)} alt="" loading="lazy" /></button>
      {/each}
    </div>
  {/if}
  {#if error}<p class="text-danger" role="alert">{error}</p>{/if}
</div>

<style>
  .pop {
    width: 264px;
    max-height: calc(100vh - 16px);
    animation: mj-pop var(--mj-mid, 0.18s) var(--mj-ease, ease-out);
  }
  .pop.over {
    outline: 2px solid var(--mj-accent);
    outline-offset: -2px;
  }
  .preview {
    display: grid;
    place-items: center;
    height: 92px;
  }
  .preview img {
    max-width: 100%;
    max-height: 92px;
    border-radius: var(--ds-r-in);
  }
  .size {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    height: 24px;
    border-radius: var(--ds-r-ctl);
    color: var(--mj-fg-2);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }
  .size i {
    width: 12px;
    max-height: 12px;
    border-radius: calc(var(--ds-r-in) / 4);
    background: currentColor;
    opacity: 0.45;
  }
  .size:hover,
  .thumb:hover {
    background: var(--mj-hover, color-mix(in srgb, currentColor 10%, transparent));
  }
  .size[aria-pressed='true'] {
    background: var(--mj-accent-soft);
    color: var(--mj-accent);
  }
  .thumb {
    display: grid;
    place-items: center;
    height: 56px;
    padding: 3px;
    border-radius: var(--ds-r-ctl);
    cursor: pointer;
  }
  .thumb img {
    max-width: 100%;
    max-height: 50px;
    border-radius: calc(var(--ds-r-in) / 2);
  }
  .thumb[aria-pressed='true'] {
    outline: 2px solid var(--mj-accent);
    outline-offset: -2px;
  }
  :is(.size, .thumb):focus-visible {
    outline: 2px solid var(--mj-accent);
    outline-offset: -2px;
  }
</style>
