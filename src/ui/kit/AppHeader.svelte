<!--
  The header every page shares, drawn as the editor's own bar is
  (`.mah-header`, ui/headerCss.ts). From left to right, so nothing before the
  tabs changes width and they start at the same place on every page:

    mahMail ⌄   / Page | tabs   what the page says of itself   …   search   actions   ✕

  With several views open their tabs name the page, and its title is for screen
  readers only. A page that has no tab (`tabless`: Settings) says it after them.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { paletteButton } from '../paletteButton';
  import type { UiIconName } from '../../icons';
  import { getActiveViewController, onViewControllerChange } from '../views/bridge';
  import { mountViewStrip, type MountedViewStrip } from '../views/ViewStrip';
  import Icon from './Icon.svelte';
  import IconButton from './IconButton.svelte';
  import Wordmark from './Wordmark.svelte';

  type Props = {
    /** The page's name. */
    title: string;
    /** The page's own picture, in its kind's colour. */
    icon?: UiIconName;
    /** The wordmark: to Projects (in the app) … */
    onHome?: () => void;
    /** … or a plain link (standalone pages). */
    homeHref?: string;
    homeLabel?: string;
    /** The chevron's menu, opened under `anchor`. */
    onMenu?: (anchor: HTMLElement) => void;
    onClose?: () => void;
    closeLabel?: string;
    /** After the title: a file name, a count. */
    crumb?: Snippet;
    /** The page's own search: in the place of the button to the command palette. */
    center?: Snippet;
    /** `center` is not a search but something of the page (a file, a switch): after the title, as wide as it is. */
    centerFit?: boolean;
    /** With several views open that gives way to their tabs (they name the file as well). */
    centerYields?: boolean;
    /** Never one of the tabs: with several views open it still says its name. */
    tabless?: boolean;
    actions?: Snippet;
  };
  let { title, icon, onHome, homeHref, homeLabel = 'mahMail: all projects', onMenu, onClose, closeLabel = 'Close (Esc)', crumb, center, centerFit = false, centerYields = false, tabless = false, actions }: Props = $props();

  let menuBtn = $state<HTMLButtonElement>();
  // Known from the start: the page's search keeps the focus it is given.
  let hasMultiViews = $state((getActiveViewController()?.getActiveSet().views.length ?? 0) > 1);
  const search = (host: HTMLElement) => {
    const b = paletteButton();
    host.append(b);
    return () => b.remove();
  };
  const viewStripHost = (host: HTMLElement) => {
    let mounted: MountedViewStrip | null = null;
    const attach = () => {
      mounted?.destroy();
      mounted = null;
      const ctrl = getActiveViewController();
      if (!ctrl) {
        hasMultiViews = false;
        return;
      }
      mounted = mountViewStrip(ctrl, {
        onMultiChange: (multi) => (hasMultiViews = multi),
        // The strip is as wide as its tabs: more room is seen from the bar.
        around: [host.closest('header') ?? undefined],
      });
      host.append(mounted.el);
      requestAnimationFrame(() => mounted?.paint());
    };
    attach();
    const off = onViewControllerChange(attach);
    return () => {
      off();
      mounted?.destroy();
    };
  };
</script>

{#snippet name()}
  <span class="mx-2 flex-none text-fg-3 opacity-60 select-none" aria-hidden="true">/</span>
  {#if icon}<span class="mj-kinds mr-1.5 flex-none text-fg-2"><Icon name={icon} size={15} /></span>{/if}
  <h1 class="truncate-1 font-sans! text-xs font-semibold tracking-tight text-fg">{title}</h1>
{/snippet}

<header
  class={[
    'mah-header relative z-10 flex shrink-0 items-center pr-2 pl-2.5',
    // Phones: a page's search takes a row of its own.
    center && !centerFit && 'max-[640px]:h-auto! max-[640px]:flex-wrap max-[640px]:py-2',
  ]}>
  <!-- With tabs open it is as wide as the editor's (viewsCss.ts puts them 120px from the left): a switch of tabs doesn't move them. -->
  <div class={['flex flex-none items-center', hasMultiViews && 'w-27.25']}>
    {#if homeHref}
      <a href={homeHref} title={homeLabel} aria-label={homeLabel} class="inline-flex h-(--mj-bar-h) flex-none items-center px-1.5 no-underline! hover:bg-hover">
        <Wordmark />
      </a>
    {:else}
      <button type="button" title={homeLabel} aria-label={homeLabel} class="inline-flex h-(--mj-bar-h) flex-none items-center px-1.5 hover:bg-hover" onclick={() => onHome?.()}>
        <Wordmark />
      </button>
    {/if}
    {#if onMenu}
      <button
        bind:this={menuBtn}
        type="button"
        title="Pages and shortcuts"
        aria-label="Pages and shortcuts"
        aria-haspopup="menu"
        class="-ml-0.5 inline-grid h-(--mj-bar-h) w-5 flex-none place-items-center text-fg-2 hover:bg-hover hover:text-fg aria-expanded:bg-hover aria-expanded:text-fg"
        onclick={() => menuBtn && menuBtn.getAttribute('aria-expanded') !== 'true' && onMenu?.(menuBtn)}>
        <Icon name="chevron" size={14} />
      </button>
    {/if}
  </div>

  {#if hasMultiViews}
    {#if !tabless}<h1 class="sr-only">{title}</h1>{/if}
  {:else}
    {@render name()}
  {/if}
  <!-- The room at its end keeps the strip from counting itself too narrow for its own tabs. -->
  <div class={['flex min-w-0 items-center', hasMultiViews ? 'pr-3' : 'ml-1.5 flex-none']} {@attach viewStripHost}></div>
  {#if hasMultiViews && tabless}{@render name()}{/if}
  {#if crumb}<div class="ml-2 flex min-w-0 shrink-[9] items-center gap-2 overflow-hidden">{@render crumb()}</div>{/if}
  {#if center && centerFit && !(centerYields && hasMultiViews)}<div class="ml-2 flex min-w-0 shrink-[9] items-center" data-center>{@render center()}</div>{/if}

  <span class="min-w-2 flex-1" aria-hidden="true"></span>

  <!-- One search box a page: its own, or the button to the command palette (Ctrl+P works on every page). -->
  {#if center && !centerFit}
    <div class="flex w-55 flex-none max-[900px]:w-40 max-[640px]:order-last max-[640px]:mt-2 max-[640px]:w-full" data-center>{@render center()}</div>
  {:else}
    <span class="palette-slot flex w-55 flex-none max-[900px]:w-auto" {@attach search}></span>
  {/if}
  {#if actions || onClose}
    <div class="ml-2 flex flex-none items-center gap-1">
      {#if actions}{@render actions()}{/if}
      {#if onClose}
        {#if actions}<span class="mx-1 h-4 w-px bg-line-2" aria-hidden="true"></span>{/if}
        <IconButton icon="close" label={closeLabel} onclick={() => onClose?.()} />
      {/if}
    </div>
  {/if}
</header>

<style>
  /* Its button fills the slot, words and shortcut always there (alone in the editor's bar it gives them up when that is full). */
  .palette-slot:has(> :global([hidden])) {
    display: none;
  }
  @media (min-width: 901px) {
    .palette-slot > :global(.mah-search) {
      flex: 1;
    }
    .palette-slot > :global(.mah-search > span) {
      display: inline;
    }
    .palette-slot > :global(.mah-search > kbd) {
      display: inline;
      margin-left: auto;
    }
  }
</style>
