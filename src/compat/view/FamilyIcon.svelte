<!-- A client family's real icon; its first letter when there is none. -->
<script lang="ts">
  import { familyName } from '../data';
  import { familyIcon } from '../familyIcons';

  let { family, size = 16, class: cls = '' }: { family: string; size?: number; class?: string } = $props();
  const html = $derived(familyIcon(family));
</script>

<span class="icon {cls}" data-family={family} style:width="{size}px" style:height="{size}px" aria-hidden="true">
  {#if html}{@html html}{:else}<b style:font-size="{size * 0.6}px">{familyName(family).charAt(0)}</b>{/if}
</span>

<style>
  .icon {
    /* Yahoo's purple, lighter where the page is dark. */
    --mj-brand-yahoo: #a37bff;
    display: grid;
    flex: none;
    place-items: center;
  }
  :global(html[data-mjml-theme='light']) .icon { --mj-brand-yahoo: #6001d2; }
  .icon :global(:is(img, svg)) {
    display: block;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    object-fit: contain;
  }
  /* White icons keep an edge on light pages. */
  :global(html[data-mjml-theme='light']) .icon :global(img) { filter: drop-shadow(0 0 0.6px rgb(0 0 0 / 0.5)); }
  b { font-weight: 600; line-height: 1; color: var(--mj-fg-3); }
</style>
