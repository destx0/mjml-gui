<!-- A line the X-ray says of something, with a swatch before each colour. -->
<script lang="ts">
  import type { Line } from '../src/htmlTools/studio/xray/label';
  let { line, more }: { line: Line; more?: string } = $props();
</script>

<span class="row">{#each line as p, j (j)}<span class={[p.dim && 'text-fg-3']}>{#if p.color}<i style="background:{p.color.split(' ')[0]}"></i>{/if}{p.text}</span>{/each}{#if more}<span class="text-fg-3">{more}</span>{/if}</span>

<style>
  .row {
    display: flex;
    gap: 5px;
    height: 14px;
    font-size: 11px;
    line-height: 14px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  i {
    display: inline-block;
    width: 9px;
    height: 9px;
    margin-right: 4px;
    border-radius: 2px;
    box-shadow: 0 0 0 1px #8888;
    vertical-align: -1px;
  }
</style>
