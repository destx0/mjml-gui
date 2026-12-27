<!-- One section: its title and settings. While searching, hidden when none of its rows match. -->
<script lang="ts">
  import PageTitle from '../../ui/kit/PageTitle.svelte';
  import type { SectionContext, SectionSpec } from '../ui';
  import { RowRegistry, provideSection, useSearch } from './search.svelte';

  let { spec, ctx }: { spec: SectionSpec; ctx: SectionContext } = $props();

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

<section class="mb-14 last:mb-0" hidden={search.active && !rows.any} aria-label={spec.title} data-settings-section={spec.id} style:scroll-margin-top="28px">
  <PageTitle class="mb-5" data-section-title>{spec.title}</PageTitle>
  <View {ctx} />
</section>
