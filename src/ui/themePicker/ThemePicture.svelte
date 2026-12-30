<!-- A palette in small: its panel, a page with words on it, its accent and signal colours. -->
<script lang="ts">
  import type { ResolvedThemeTokens } from '../theme';

  let { theme, class: cls = 'h-15' }: { theme: ResolvedThemeTokens; class?: string } = $props();
  const c = $derived(theme.swatches);
</script>

<span class="relative block w-full overflow-hidden rounded-sm {cls}" style="background:{c[0]}" aria-hidden="true">
  <span class="absolute inset-y-0 left-0 w-[30%]" style="background:{c[1]}"></span>
  <span class="absolute top-[20%] left-2 h-1 w-[16%] rounded-full" style="background:{c[2]}"></span>
  <span class="absolute top-[20%] right-3 left-[38%] h-[10%] rounded-full" style="background:{c[3]};opacity:.85"></span>
  <span class="absolute top-[40%] right-8 left-[38%] h-[10%] rounded-full" style="background:{c[3]};opacity:.4"></span>
  <span class="absolute bottom-[13%] left-[38%] flex gap-1">
    <i class="block h-2.5 w-5 rounded-sm" style="background:{c[4]}"></i>
    {#each [7, 6, 5] as n (n)}<i class="block size-2.5 rounded-sm" style="background:{c[n]}"></i>{/each}
  </span>
</span>
