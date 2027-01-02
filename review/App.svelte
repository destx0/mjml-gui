<!--
  /review is the session: everything open, at the place one was last. /review/<id>
  is one review in it, and /review/all every review there is, the done ones too.
-->
<script lang="ts">
  import Page from './Page.svelte';
  import Start from './Start.svelte';
  import { entrance, home, placeIn } from './home.svelte';

  home.start();
  const read = () => /^\/review\/(\w+)/.exec(location.pathname)?.[1] ?? '';
  let id = $state(read());
  /** One that was open before opens where one left it. */
  const open = (to: string, problem?: string) => {
    history.pushState(null, '', `/review/${to}${to === 'all' ? '' : problem ? `#v=problem&p=${problem}` : placeIn(to)}`);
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
    history.replaceState(null, '', `/review/${to}${to === 'all' ? '' : placeIn(to)}`);
    id = to;
  });
</script>

<svelte:window onpopstate={() => (id = read())} />
{#if id === 'all' || (!id && home.error)}<Start onopen={open} />{:else if id}{#key id}<Page {id} onleave={() => open('all')} onreview={open} />{/key}{/if}
