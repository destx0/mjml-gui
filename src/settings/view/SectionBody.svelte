<!-- One section: its title and settings. While searching, hidden when none of its rows match. -->
<script lang="ts">
  import type { SectionContext, SectionSpec } from '../ui';
  import { RowRegistry, provideSection, useSearch } from './search.svelte';

  let { spec, ctx, heading }: { spec: SectionSpec; ctx: SectionContext; heading: 'h1' | 'h2' } = $props();

  const search = useSearch();
  const rows = new RowRegistry();
  provideSection({
    get text() {
      return spec.title.toLowerCase();
    },
    rows,
  });
  const View = $derived(spec.view);
</script>

<section class="mb-14 last:mb-0" hidden={search.active && !rows.any} aria-label={spec.title}>
  <svelte:element this={heading} class="mb-5 text-xl font-semibold tracking-tight text-fg" data-section-title>{spec.title}</svelte:element>
  <View {ctx} />
</section>
