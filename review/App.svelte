<!-- /review lists the reviews; /review/<id> is one. -->
<script lang="ts">
  import Page from './Page.svelte';
  import Start from './Start.svelte';
  import { home, placeIn } from './home.svelte';

  home.start();
  const read = () => /^\/review\/(\w+)/.exec(location.pathname)?.[1] ?? '';
  let id = $state(read());
  /** One that was open before opens where one left it. */
  const open = (to: string, problem?: string) => {
    history.pushState(null, '', to ? `/review/${to}${problem ? `#v=problem&p=${problem}` : placeIn(to)}` : '/review');
    id = to;
  };
</script>

<svelte:window onpopstate={() => (id = read())} />
{#if id}{#key id}<Page {id} onleave={() => open('')} onreview={open} />{/key}{:else}<Start onopen={open} />{/if}
