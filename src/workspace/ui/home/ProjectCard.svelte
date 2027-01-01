<!-- A project (or a component of the library): its first email as a small live picture, its name, when it was edited, and its menu. -->
<script lang="ts">
  import Icon from '../../../ui/kit/Icon.svelte';
  import IconButton from '../../../ui/kit/IconButton.svelte';
  import { warm } from '../../../core/warm';
  import { sameMenu } from '../../../core/contextMenu';
  import { onPref, pref } from '../../../settings/preferences';
  import { fromStore } from '../../../ui/kit/store';
  import type { ProjectInfo } from '../../workspace';
  import { type MenuAnchor, ago } from '../kit';

  type Props = {
    info: ProjectInfo;
    thumbnail: (info: ProjectInfo) => { html: Promise<string>; release: () => void };
    onOpen: () => void;
    onMenu: (anchor: MenuAnchor) => void;
    /** Shown under the name; by default how many emails, and when edited. */
    detail?: string;
    /** Picked: it is on its way. */
    opening?: boolean;
  };
  let { info, thumbnail, onOpen, onMenu, detail, opening = false }: Props = $props();

  /** The email is laid out this wide, then scaled into the card. */
  const EMAIL_WIDTH = 640;
  let width = $state(0);
  let boxHeight = $state(0);
  let html = $state('');
  /** The picture is drawn: it fades in, and is as long as the email. */
  let drawn = $state(false);
  let length = $state(EMAIL_WIDTH * 0.75);
  let moreEl = $state<HTMLElement>();

  /** Its missing images are drawn in it. */
  const style = fromStore(() => pref('placeholderStyle'), (fn) => onPref(['placeholderStyle'], fn));
  // Drawn again only when the project (or that style) changed, not each time the list is read.
  const version = $derived(`${info.id}|${info.updatedAt}|${info.emails[0] ?? ''}`);
  $effect(() => {
    void version;
    void style.current;
    drawn = false;
    if (!info.emails.length) {
      html = '';
      return;
    }
    let gone = false;
    const thumb = thumbnail(info);
    void thumb.html.then((h) => gone || (html = h));
    return () => {
      gone = true;
      thumb.release();
    };
  });

  function measure(e: Event) {
    const doc = (e.currentTarget as HTMLIFrameElement).contentDocument;
    // Very long emails: their beginning is enough.
    length = Math.min(4000, Math.max(EMAIL_WIDTH * 0.75, doc?.documentElement.scrollHeight ?? 0));
    drawn = true;
  }

  const scale = $derived(width / EMAIL_WIDTH);
  /** How far the email runs past the card. Pointing at the card lets it pass by, at a pace to read headings. */
  const past = $derived(Math.max(0, length * scale - boxHeight));

  const count = $derived(`${info.emails.length} email${info.emails.length === 1 ? '' : 's'}`);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (the same menu as its ⋯ button) -->
<div class="group relative" oncontextmenu={sameMenu(onMenu)} onpointerenter={() => void warm('editor')} onfocusin={() => void warm('editor')}>
  <button type="button" data-card data-project={info.id} class="block w-full rounded-lg text-left" aria-label="Open {info.name}" onclick={onOpen}>
    {#if info.emails.length > 1}<span class="sheet" aria-hidden="true"></span>{/if}
    <span
      class={['relative grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-lg bg-raised ds-frame transition-shadow duration-(--ds-fast) group-hover:[box-shadow:0_0_0_2px_var(--mj-accent)]', opening && '[box-shadow:0_0_0_2px_var(--mj-accent)]']}
      bind:clientWidth={width}
      bind:clientHeight={boxHeight}>
      <Icon name={info.library ? 'component' : 'mail'} size={30} class="opacity-60 {info.library ? 'text-(--mj-k-component)' : 'text-(--mj-k-email)'}" />
      {#if html && width}
        <iframe
          class="picture pointer-events-none absolute left-0 top-0 origin-top-left border-0 bg-white {drawn ? '' : 'opacity-0'}"
          style:width="{EMAIL_WIDTH}px"
          style:height="{length}px"
          style:--scale={scale}
          style:--past="{-past}px"
          style:--pace="{Math.max(1, past / 90).toFixed(2)}s"
          onload={measure}
          title=""
          tabindex="-1"
          aria-hidden="true"
          sandbox="allow-same-origin"
          loading="lazy"
          scrolling="no"
          srcdoc={html}></iframe>
      {/if}
      {#if opening}
        <span class="wait absolute inset-0 grid place-items-center bg-[color-mix(in_srgb,var(--mj-bg)_62%,transparent)] text-fg" role="status" aria-label="Opening {info.name}"><Icon name="spinner" size={26} /></span>
      {/if}
    </span>
    <span class="mt-2.5 block truncate-1 pr-8 font-semibold" title={info.name}>{info.name}</span>
    <span class="block text-2xs text-fg-2">{detail ?? `${count}${info.updatedAt ? ` · edited ${ago(info.updatedAt)}` : ''}`}</span>
  </button>
  <IconButton
    bind:el={moreEl}
    icon="dots"
    label="More for {info.name}"
    aria-haspopup="menu"
    class="absolute bottom-2.5 right-0 opacity-0 focus-visible:opacity-100 group-hover:opacity-100 aria-expanded:opacity-100"
    onclick={() => moreEl && onMenu(moreEl)} />
</div>

<style>
  /* Only when it takes longer than a blink. */
  .wait { animation: mj-fade 0.16s ease-out 0.12s both; }
  .picture {
    transform: translateY(0) scale(var(--scale));
    /* Back to the top at once when left; the way down waits for someone who stays. */
    transition: transform 0.4s var(--mj-ease), opacity 0.24s ease-out;
  }
  @media (prefers-reduced-motion: no-preference) {
    .group:hover .picture,
    [data-card]:focus-visible .picture {
      transform: translateY(var(--past)) scale(var(--scale));
      transition: transform var(--pace) cubic-bezier(0.3, 0, 0.6, 1) 0.45s, opacity 0.24s ease-out;
    }
  }
  /* More than one email: the next one shows behind the first. */
  .sheet {
    position: absolute;
    top: -6px;
    left: 10px;
    right: 10px;
    height: 20px;
    border-radius: var(--ds-r-pop) var(--ds-r-pop) 0 0;
    background: var(--mj-bg-3);
    box-shadow: 0 0 0 1px var(--mj-line-2);
    transition: translate var(--mj-mid) var(--mj-ease);
  }
  .group:hover .sheet { translate: 0 -3px; }
</style>
