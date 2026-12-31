<!-- A colour in a value: what it is, and with a click the project's colours and any other. -->
<script lang="ts">
  import { toHexColor } from '../../inspector/fields';
  import Button from '../../ui/kit/Button.svelte';
  import Menu from '../../ui/kit/Menu.svelte';

  type Props = { color: string; readonly?: boolean; colors: () => { name?: string; value: string }[]; use: (text: string) => void; preview: (text: string | null) => void };
  let { color, readonly = false, colors, use, preview }: Props = $props();

  let open = $state(false);
  let button = $state<HTMLButtonElement>();
  let native = $state<HTMLInputElement>();
  let known = $state.raw<{ name?: string; value: string }[]>([]);
  const same = (a: string, b: string) => (toHexColor(a) || a).toLowerCase() === (toHexColor(b) || b).toLowerCase();
</script>

<button
  bind:this={button}
  type="button"
  tabindex="-1"
  disabled={readonly}
  aria-label={`Colour ${color}`}
  title={color}
  aria-haspopup="menu"
  aria-expanded={open}
  class="insp-swatch cursor-pointer"
  style:--sw={color}
  onclick={() => ((known = colors()), (open = !open))}></button>
<Menu bind:open anchor={button} label="Colours" class="w-56">
  <div class="grid grid-cols-8 gap-1 p-1">
    {#each known as c (c.name || c.value)}
      <button
        type="button"
        role="menuitemradio"
        aria-checked={same(c.value, color)}
        aria-label={c.name || c.value}
        title={c.name ? `${c.name}  ${c.value}` : c.value}
        class="insp-swatch insp-swatch-lg"
        style:--sw={c.value}
        onpointerenter={() => preview(c.value)}
        onpointerleave={() => preview(null)}
        onclick={() => {
          open = false;
          preview(null);
          use(c.name || c.value);
        }}></button>
    {/each}
  </div>
  <label class="relative mt-1 block">
    <Button variant="ghost" size="sm" icon="palette" class="w-full justify-start" onclick={() => native?.showPicker?.()}>Another colour…</Button>
    <input
      bind:this={native}
      type="color"
      tabindex="-1"
      aria-label="Another colour"
      class="pointer-events-none absolute inset-0 h-full w-full opacity-0"
      value={toHexColor(color) || '#000000'}
      oninput={(e) => preview(e.currentTarget.value)}
      onchange={(e) => {
        const next = e.currentTarget.value;
        open = false;
        preview(null);
        use(next);
      }} />
  </label>
</Menu>
