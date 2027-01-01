<!-- /review lists the reviews; /review/<id> is one. -->
<script lang="ts">
  import Page from './Page.svelte';
  import Start from './Start.svelte';

  const read = () => /^\/review\/(\w+)/.exec(location.pathname)?.[1] ?? '';
  let id = $state(read());
  const open = (to: string) => {
    history.pushState(null, '', to ? `/review/${to}` : '/review');
    id = to;
  };
</script>

<svelte:window onpopstate={() => (id = read())} />
{#if id}{#key id}<Page {id} onleave={() => open('')} />{/key}{:else}<Start onopen={open} />{/if}
