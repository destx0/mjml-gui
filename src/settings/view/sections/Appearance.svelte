<script lang="ts">
  import Segmented from '../../../ui/kit/Segmented.svelte';
  import Icon from '../../../ui/kit/Icon.svelte';
  import { applyTheme, currentThemeId, listThemes, onThemeChange } from '../../../ui/theme';
  import type { SectionContext } from '../../ui';
  import Group from '../Group.svelte';
  import Row from '../Row.svelte';
  import Settings from '../Settings.svelte';

  let { ctx }: { ctx: SectionContext } = $props();

  const themes = listThemes();
  let polarity = $state<'all' | 'dark' | 'light'>('all');
  let themeId = $state(currentThemeId());
  /** Pointing at a card shows its theme; leaving the cards goes back to the chosen one. */
  let trying = false;
  let timer = 0;
  $effect(() => onThemeChange((t) => trying || (themeId = t.id)));
  function look(id: string) {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      trying = id !== themeId;
      applyTheme(id, false);
    }, 140);
  }
  function back() {
    clearTimeout(timer);
    if (trying) applyTheme(themeId, false);
    trying = false;
  }
  function choose(id: string) {
    clearTimeout(timer);
    trying = false;
    applyTheme(id, true);
  }
  $effect(() => back);
  const shown = $derived(polarity === 'all' ? themes : themes.filter((t) => t.mode === polarity));
</script>

<Group title="Theme">
  {#snippet aside()}
    <Segmented
      size="sm"
      label="Show themes"
      options={[
        { value: 'all', label: `All ${themes.length}` },
        { value: 'dark', label: 'Dark' },
        { value: 'light', label: 'Light' },
      ]}
      value={polarity}
      onchange={(v) => (polarity = v)} />
  {/snippet}
  <Row id="theme" label="Colour theme" keywords="theme dark light palette omarchy color colour" stack bare>
    <!-- svelte-ignore a11y_interactive_supports_focus (its radios take the focus) -->
    <div class="grid w-full grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-x-3 gap-y-4 pt-1" role="radiogroup" aria-label="Colour theme" onpointerleave={back}>
      {#each shown as t (t.id)}
        <button
          type="button"
          role="radio"
          aria-checked={t.id === themeId}
          class="group flex flex-col gap-1.5 text-left"
          onpointerenter={(e) => e.pointerType === 'mouse' && look(t.id)}
          onclick={() => choose(t.id)}>
          <span
            class="relative block h-16 w-full overflow-hidden rounded-lg shadow-[0_0_0_1px_var(--mj-line-2)] transition-shadow group-hover:shadow-[0_0_0_1px_var(--mj-fg-3)] group-aria-checked:shadow-[0_0_0_2px_var(--mj-accent)]"
            style="background:{t.swatches[0]}">
            <span class="absolute inset-y-0 left-0 w-[30%]" style="background:{t.swatches[1]}"></span>
            <span class="absolute left-[38%] right-3 top-3 h-1.5 rounded-full" style="background:{t.swatches[3]};opacity:.85"></span>
            <span class="absolute left-[38%] right-8 top-6 h-1.5 rounded-full" style="background:{t.swatches[3]};opacity:.4"></span>
            <span class="absolute bottom-2.5 left-[38%] flex gap-1">
              <i class="block h-2.5 w-5 rounded-sm" style="background:{t.swatches[4]}"></i>
              <i class="block size-2.5 rounded-sm" style="background:{t.swatches[7]}"></i>
              <i class="block size-2.5 rounded-sm" style="background:{t.swatches[6]}"></i>
              <i class="block size-2.5 rounded-sm" style="background:{t.swatches[5]}"></i>
            </span>
            <span class="absolute left-2 top-3 h-1 w-[16%] rounded-full" style="background:{t.swatches[2]}"></span>
            {#if t.id === themeId}
              <span class="absolute right-1.5 top-1.5 grid size-4 place-items-center rounded-full bg-primary text-primary-foreground"><Icon name="check" size={11} /></span>
            {/if}
          </span>
          <span class="flex items-baseline justify-between gap-2 px-0.5">
            <span class="truncate-1 text-sm font-medium text-fg">{t.name}</span>
            <span class="text-xs text-fg-3">{t.mode === 'dark' ? 'Dark' : 'Light'}</span>
          </span>
        </button>
      {/each}
    </div>
  </Row>
</Group>

<Settings section="appearance" {ctx} />
