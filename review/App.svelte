<!--
  /review is the session: everything open, at the place one was last. /review/<id>
  is one review in it, and /review/all every review there is, the done ones too.
  A page of the app as the others are (src/reviewPage), in a tab of the header.
-->
<script lang="ts" module>
  export interface Links {
    onClose: () => void;
    onHome: () => void;
    onMenu: (anchor: HTMLElement) => void;
  }
  /** What was open when its tab was left. */
  let last = '';
</script>

<script lang="ts">
  import { onDestroy } from 'svelte';
  import Page from './Page.svelte';
  import Start from './Start.svelte';
  import { entrance, home, placeIn } from './home.svelte';

  let links: Links = $props();

  onDestroy(home.start());
  const HERE = /^\/review(?:\/(\w+)|\/?$)/;
  const read = () => HERE.exec(location.pathname)?.[1] ?? '';
  const addressOf = (to: string) => `/review/${to}${to === 'all' ? '' : placeIn(to)}`;
  let id = $state(read() || last);
  if (!read() && last) history.replaceState(history.state, '', addressOf(last));
  $effect(() => void (last = id));
  /** One that was open before opens where one left it. */
  const open = (to: string, problem?: string) => {
    history.pushState(null, '', problem ? `/review/${to}#v=problem&p=${problem}` : addressOf(to));
    id = to;
  };
  /** Deleted while one looks at it (an agent was asked to): on to what there is. */
  let had = '';
  $effect(() => {
    if (!home.list || id === 'all') return;
    if (home.of(id)) had = id;
    else if (id && had === id) ((had = ''), (id = ''));
  });
  $effect(() => {
    if (id || !home.list) return;
    const to = entrance(home.list) ?? 'all';
    history.replaceState(history.state, '', addressOf(to));
    id = to;
  });
</script>

<!-- Back to another page of the app: that is the router's. -->
<svelte:window onpopstate={() => HERE.test(location.pathname) && (id = read())} />
<div class="ui page-overlay block!" data-page="review" role="dialog" aria-label="Review" tabindex="-1">
  {#if id === 'all' || (!id && home.error)}<Start {links} onopen={open} />{:else if id}{#key id}<Page {id} {links} onleave={() => open('all')} onreview={open} />{/key}{/if}
</div>
