<!--
  The header every page shares, drawn as the editor's own bar is
  (`.mah-header`, ui/headerCss.ts): wordmark + app menu, "/ Page", an
  optional centred slot (search, file), the page's actions, then close.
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
    /** The page's name, after the slash. */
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
    center?: Snippet;
    /** The centre is as wide as what's in it, and gives way first (default: a wide search). */
    centerFit?: boolean;
    /** With several views open, their tabs take the centre's place (they name the file as well). */
    centerYields?: boolean;
    actions?: Snippet;
  };
  let { title, icon, onHome, homeHref, homeLabel = 'mahMail: all projects', onMenu, onClose, closeLabel = 'Close (Esc)', crumb, center, centerFit = false, centerYields = false, actions }: Props = $props();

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

<header
  class={[
    'mah-header relative z-10 grid shrink-0 items-center gap-4 pl-2.5 pr-2',
    centerFit && !hasMultiViews ? 'grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(max-content,1fr)]' : hasMultiViews ? 'grid-cols-[minmax(max-content,1fr)_minmax(0,820px)_minmax(max-content,1fr)]' : 'grid-cols-[minmax(max-content,1fr)_minmax(0,560px)_minmax(max-content,1fr)]',
    // Phones: a wide search takes a row of its own.
    center && !centerFit && 'max-[640px]:h-auto! max-[640px]:grid-cols-[minmax(0,1fr)_auto] max-[640px]:gap-x-2 max-[640px]:gap-y-0 max-[640px]:[grid-template-rows:var(--mj-topbar-h,44px)_auto]',
  ]}>
  <div class="flex min-w-0 items-center">
    {#if homeHref}
      <a href={homeHref} title={homeLabel} aria-label={homeLabel} class="inline-flex h-(--mj-bar-h) items-center px-1.5 no-underline! hover:bg-hover">
        <Wordmark />
      </a>
    {:else}
      <button type="button" title={homeLabel} aria-label={homeLabel} class="inline-flex h-(--mj-bar-h) items-center px-1.5 hover:bg-hover" onclick={() => onHome?.()}>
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
        class="-ml-0.5 inline-grid h-(--mj-bar-h) w-5 place-items-center text-fg-2 hover:bg-hover hover:text-fg aria-expanded:bg-hover aria-expanded:text-fg"
        onclick={() => menuBtn && menuBtn.getAttribute('aria-expanded') !== 'true' && onMenu?.(menuBtn)}>
        <Icon name="chevron" size={14} />
      </button>
    {/if}
    <span class="mx-2 select-none text-fg-3 opacity-60" aria-hidden="true">/</span>
    {#if icon}<span class="mj-kinds mr-1.5 text-fg-2"><Icon name={icon} size={15} /></span>{/if}
    <h1 class="truncate-1 text-base font-semibold tracking-tight text-fg">{title}</h1>
    {#if crumb}<div class="ml-2 flex min-w-0 items-center gap-2">{@render crumb()}</div>{/if}
  </div>

  <div class={['flex min-w-0 items-center justify-center gap-1.5', center && !centerFit && 'max-[640px]:order-last max-[640px]:col-span-2 max-[640px]:pb-2']}>
    <!-- Beside the tabs with several views open; the same element, so what is typed and the focus stay. -->
    {#if center && !(centerYields && hasMultiViews)}
      <div class={hasMultiViews ? ['order-last flex shrink-0', !centerFit && 'w-[220px] max-[1100px]:w-[160px]'] : 'contents'} data-center>{@render center()}</div>
    {/if}
    <div class={['flex min-w-0 items-center justify-center', hasMultiViews && 'flex-1']} {@attach viewStripHost}></div>
  </div>

  <div class="flex min-w-0 items-center justify-end gap-1">
    <!-- One search box a page: its own, or the button to the command palette (Ctrl+P works on every page). -->
    {#if !center || centerFit}<span class="mr-1 flex shrink-0" {@attach search}></span>{/if}
    {#if actions}{@render actions()}{/if}
    {#if onClose}
      {#if actions}<span class="mx-1 h-4 w-px bg-line-2" aria-hidden="true"></span>{/if}
      <IconButton icon="close" label={closeLabel} onclick={() => onClose?.()} />
    {/if}
  </div>
</header>
