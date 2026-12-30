<!--
  A Look in small: two tabs, a field, a button. `data-look-preview` gives it
  that Look's own `--ds-*` values (ui/designSystem.ts), so a new Look draws
  itself. What tokens can't say has a line in OWN.
-->
<script lang="ts">
  import type { LookId } from '../../ui/looks';

  let { id }: { id: LookId } = $props();

  type Own = { font?: string; tab?: (name: string) => string; ground?: string; radius?: string };
  const OWN: Partial<Record<string, Own>> = {
    glass: { ground: 'color-mix(in srgb, var(--mj-bg-2) 80%, var(--mj-accent) 12%)', radius: '12px' },
    tactile: { radius: '9px' },
    swiss: { radius: '0px' },
    terminal: { font: 'var(--mj-mono)', tab: (name) => `[${name}]`, radius: '2px' },
    blender: { ground: 'color-mix(in srgb, #000 18%, var(--mj-bg))', radius: '4px' },
    linear: { ground: 'var(--mj-bg)', radius: '8px' },
    paper: { ground: 'color-mix(in srgb, #d8b98a 9%, var(--mj-bg))', radius: '6px' },
  };
  const own = $derived(OWN[id] ?? {});
</script>

<span class="look" data-look-preview={id} aria-hidden="true" style:background={own.ground} style:border-radius={own.radius} style:font-family={own.font}>
  <span class="tabs"><b>{own.tab ? own.tab('Design') : 'Design'}</b><i>Layers</i></span>
  <span class="row"><i class="field"></i><i class="main"></i></span>
</span>

<style>
  .look {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    height: 60px;
    padding: 8px;
    overflow: hidden;
    border-radius: var(--ds-r-pop);
    background: var(--mj-canvas);
    font: 500 11px/1 var(--mj-font-ui);
    letter-spacing: 0;
  }
  .tabs,
  .row { display: flex; align-items: center; gap: 6px; }
  .tabs > * { padding: 3px 5px; font-style: normal; font-weight: 500; }
  .tabs > b {
    border-radius: var(--ds-seg-r);
    background: var(--ds-sheen), var(--ds-seg-on);
    color: var(--ds-seg-on-ink);
    box-shadow: var(--ds-seg-on-shadow);
  }
  .tabs > i { color: var(--mj-fg-2); }
  .field,
  .main { height: 16px; border-radius: var(--ds-r-ctl); }
  .field { flex: 1; background: var(--ds-field); box-shadow: var(--ds-field-shadow); }
  .main { width: 32px; background: var(--ds-sheen), var(--ds-main); box-shadow: var(--ds-main-shadow); }
</style>
