<!--
  Keyboard shortcuts: every command, its keys, and "press the new one". The
  same dialog opens from the palette (Alt+Enter on a command).
-->
<script lang="ts">
  import type { MenuItem } from '../../../core/contextMenu';
  import { fromStore } from '../../../ui/kit/store';
  import Button from '../../../ui/kit/Button.svelte';
  import IconButton from '../../../ui/kit/IconButton.svelte';
  import Icon from '../../../ui/kit/Icon.svelte';
  import Kbd from '../../../ui/kit/Kbd.svelte';
  import { CATALOG, commandInfo } from '../../../palette/catalog';
  import { chordKeys, chordText, keyOverrides, keysFor, normalChord, onKeys, setKeys } from '../../../palette/keys';
  import { resetKeys } from '../../../palette/clash';
  import { recordKeys, restoreKeys } from '../../../palette/recorder';
  import type { SectionContext } from '../../ui';
  import Group from '../Group.svelte';
  import Row from '../Row.svelte';
  import { useSearch } from '../search.svelte';

  let { ctx: _ctx }: { ctx: SectionContext } = $props();

  const search = useSearch();
  /** Commands without a shortcut too. */
  let all = $state(false);

  const own = fromStore(keyOverrides, onKeys);
  type Line = { id: string; title: string; keys: string[]; defaults: string[]; fixed?: boolean; words: string };
  const groups = $derived.by(() => {
    const changed = own.current;
    const out: { title: string; lines: Line[] }[] = [];
    // Settings, elements and editor commands somebody gave a shortcut.
    const extra = Object.keys(changed).filter((id) => !commandInfo(id));
    if (extra.length) out.push({ title: 'Added by you', lines: extra.map((id) => ({ id, title: changed[id].title || id, keys: changed[id].keys, defaults: [], words: '' })) });
    for (const c of CATALOG) {
      let g = out.find((x) => x.title === c.category);
      if (!g) out.push((g = { title: c.category, lines: [] }));
      g.lines.push({ id: c.id, title: c.title, keys: keysFor(c.id, c.keys), defaults: (c.keys || []).map(normalChord), fixed: c.fixed, words: c.keywords || '' });
    }
    // While searching, every command is there to find.
    if (all || search.active) return out;
    return out.map((g) => ({ ...g, lines: g.lines.filter((l) => l.keys.length || changed[l.id]) })).filter((g) => g.lines.length);
  });
  const anyChanged = $derived(Object.keys(own.current).length > 0);

  const menuFor = (l: Line): MenuItem[] => {
    const out: MenuItem[] = [];
    if (!l.fixed) out.push({ label: l.keys.length ? 'Change the shortcut…' : 'Add a shortcut…', icon: 'keyboard', run: () => void recordKeys({ id: l.id, title: l.title, keys: l.defaults }) });
    if (!l.fixed && l.keys.length) out.push({ label: 'No shortcut', icon: 'close', run: () => setKeys(l.id, [], l.defaults, l.title) });
    if (own.current[l.id]) out.push({ label: `Back to ${l.defaults.length ? chordText(l.defaults[0]) : 'no shortcut'}`, icon: 'reset', run: () => restoreKeys(l.id) });
    return out;
  };
</script>

{#each groups as g, i (g.title)}
  <Group title={g.title}>
    {#snippet aside()}
      {#if !i}
        {#if anyChanged}<Button size="sm" onclick={() => resetKeys()}>Reset every shortcut</Button>{/if}
        <Button size="sm" variant="ghost" aria-pressed={all} title="Commands that have no shortcut yet too" onclick={() => (all = !all)}>{all ? 'Only set ones' : 'All commands'}</Button>
      {/if}
    {/snippet}
    {#each g.lines as l (l.id)}
      <Row label={l.title} keywords="shortcut key {l.words} {l.keys.map(chordText).join(' ')} {g.title}" changed={!!own.current[l.id]} dense id="key:{l.id}" menu={() => menuFor(l)}>
        {#if own.current[l.id]}<IconButton icon="reset" size="sm" label="Back to {l.defaults.length ? chordText(l.defaults[0]) : 'no shortcut'}" onclick={() => restoreKeys(l.id)} />{/if}
        {#if l.fixed}
          <span class="flex h-(--ds-ctl) items-center gap-2.5 px-1.5" title="This one can’t be changed">
            {#each l.keys as k (k)}{@render chord(k)}{/each}
          </span>
        {:else}
          <button
            type="button"
            class="group/keys flex h-(--ds-ctl) min-w-16 items-center justify-end gap-2.5 rounded-md px-1.5 hover:bg-hover"
            title="Change the shortcut"
            aria-label="Shortcut for {l.title}: {l.keys.map(chordText).join(' or ') || 'none'}. Change it"
            onclick={() => void recordKeys({ id: l.id, title: l.title, keys: l.defaults })}>
            {#each l.keys as k (k)}{@render chord(k)}{:else}<span class="flex items-center gap-1 text-xs text-fg-3 opacity-0 transition-opacity group-hover/keys:opacity-100 group-focus-visible/keys:opacity-100"><Icon name="plus" size={13} />Add</span>{/each}
          </button>
        {/if}
      </Row>
    {/each}
  </Group>
{/each}

{#snippet chord(k: string)}
  <span class="flex gap-1">{#each chordKeys(k) as part, n (n)}<Kbd>{part}</Kbd>{/each}</span>
{/snippet}
