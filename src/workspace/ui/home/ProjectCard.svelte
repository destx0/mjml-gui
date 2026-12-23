<!-- A project (or a component of the library): its first email as a small live picture, its name, when it was edited, and its menu. -->
<script lang="ts">
  import IconButton from '../../../ui/kit/IconButton.svelte';
  import { sameMenu } from '../../../core/contextMenu';
  import type { ProjectInfo } from '../../workspace';
  import { type MenuAnchor, ago } from '../kit';

  type Props = {
    info: ProjectInfo;
    thumbnail: (info: ProjectInfo) => { html: Promise<string>; release: () => void };
    onOpen: () => void;
    onMenu: (anchor: MenuAnchor) => void;
    /** Shown under the name; by default how many emails, and when edited. */
    detail?: string;
  };
  let { info, thumbnail, onOpen, onMenu, detail }: Props = $props();

  /** The email is laid out this wide, then scaled into the card. */
  const EMAIL_WIDTH = 640;
  let width = $state(0);
  let html = $state('');
  let moreEl = $state<HTMLElement>();

  // Drawn again only when the project changed, not each time the list is read.
  const version = $derived(`${info.id}|${info.updatedAt}|${info.emails[0] ?? ''}`);
  $effect(() => {
    void version;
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

  const count = $derived(`${info.emails.length} email${info.emails.length === 1 ? '' : 's'}`);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (the same menu as its ⋯ button) -->
<div class="group relative" oncontextmenu={sameMenu(onMenu)}>
  <button type="button" data-card data-project={info.id} class="block w-full rounded-lg text-left" aria-label="Open {info.name}" onclick={onOpen}>
    <span
      class="relative block aspect-[4/3] w-full overflow-hidden rounded-lg bg-raised shadow-[0_0_0_1px_var(--mj-line-2)] transition-shadow group-hover:shadow-[0_0_0_2px_var(--mj-accent)]"
      bind:clientWidth={width}>
      {#if html && width}
        <iframe
          class="pointer-events-none absolute left-0 top-0 origin-top-left border-0 bg-white"
          style:width="{EMAIL_WIDTH}px"
          style:height="{EMAIL_WIDTH * 0.75}px"
          style:transform="scale({width / EMAIL_WIDTH})"
          title=""
          tabindex="-1"
          aria-hidden="true"
          sandbox="allow-same-origin"
          loading="lazy"
          scrolling="no"
          srcdoc={html}></iframe>
      {/if}
    </span>
    <span class="mt-2.5 block truncate-1 pr-8 font-semibold" title={info.name}>{info.name}</span>
    <span class="block text-xs text-fg-3">{detail ?? `${count}${info.updatedAt ? ` · edited ${ago(info.updatedAt)}` : ''}`}</span>
  </button>
  <IconButton
    bind:el={moreEl}
    icon="dots"
    label="More for {info.name}"
    aria-haspopup="menu"
    class="absolute bottom-2.5 right-0 opacity-0 focus-visible:opacity-100 group-hover:opacity-100 aria-expanded:opacity-100"
    onclick={() => moreEl && onMenu(moreEl)} />
</div>
