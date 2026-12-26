<!-- Classes: every class of the project, how it looks, where it is used; rename it, delete it, light up its blocks. -->
<script lang="ts">
  import type { Editor } from 'grapesjs';
  import { tick } from 'svelte';
  import { plural } from '../../core/dom';
  import { SEP, context, tidy, titled } from '../../core/contextMenu';
  import Button from '../kit/Button.svelte';
  import Icon from '../kit/Icon.svelte';
  import IconButton from '../kit/IconButton.svelte';
  import SearchField from '../kit/SearchField.svelte';
  import Segmented from '../kit/Segmented.svelte';
  import TextInput from '../kit/TextInput.svelte';
  import { says } from '../../core/fuzzy';
  import { blocksWith, hoverClass, keepClass, keptClass } from './light';
  import { type ClassRow, canDelete, listClasses, sampleStyle } from './model';

  type Props = {
    editor: Editor;
    open: (path: string, start: number, end: number) => void;
    rename: (name: string, to: string) => Promise<string | undefined>;
    remove: (names: string[]) => Promise<void>;
  };
  let { editor, open, rename, remove }: Props = $props();

  type Show = 'all' | 'unused' | 'missing';
  let rows = $state.raw<ClassRow[]>([]);
  let here = $state.raw(new Map<string, number>());
  let query = $state('');
  let show = $state<Show>('all');
  let chosen = $state<string | null>(null);
  let renaming = $state(false);
  let next = $state('');
  let wrong = $state('');
  let list = $state<HTMLElement>();

  const counts = $derived({ unused: rows.filter((c) => c.unused).length, missing: rows.filter((c) => c.missing).length });
  const found = $derived.by(() => {
    const words = query.toLowerCase().replace(/^\./, '').split(/\s+/).filter(Boolean);
    const some = rows.filter((c) => show === 'all' || c[show]);
    if (!words.length) return some;
    const text = (c: ClassRow) => `${c.name} ${c.name.replace(/[-_]/g, ' ')} ${c.summary} ${Object.entries(c.decls).map(([k, v]) => `${k} ${v}`).join(' ')}`.toLowerCase();
    const exact = some.filter((c) => words.every((w) => text(c).includes(w)));
    return exact.length ? exact : some.filter((c) => says(words, ` ${text(c)}`, true));
  });
  const deletable = $derived(rows.filter(canDelete).map((c) => c.name));

  export function refresh() {
    rows = listClasses(editor);
    here = new Map(rows.map((c) => [c.name, blocksWith(editor, c.name).length]));
    if (chosen && !rows.some((c) => c.name === chosen)) choose(null);
  }
  export async function reveal(name: string) {
    query = '';
    show = 'all';
    choose(name);
    await tick();
    list?.querySelector(`[data-class="${CSS.escape(name)}"]`)?.scrollIntoView({ block: 'nearest' });
  }
  function choose(name: string | null) {
    chosen = name;
    renaming = false;
    wrong = '';
    if (name !== keptClass(editor)) keepClass(editor, name);
  }
  /** Files by how often they use it. */
  const byFile = (c: ClassRow) => {
    const out = new Map<string, ClassRow['uses']>();
    c.uses.forEach((u) => out.set(u.path, [...(out.get(u.path) || []), u]));
    return [...out];
  };
  const short = (path: string) => path.replace(/^(emails|components|styles)\//, '').replace(/\.mah$/, '');
  async function submit(name: string) {
    const to = next.trim().replace(/^\./, '');
    if (!to || to === name) return void (renaming = false);
    const why = await rename(name, to);
    if (why) return void (wrong = why);
    renaming = false;
    if (why === undefined) {
      refresh();
      void reveal(to);
    }
  }
  const startRename = (c: ClassRow) => {
    chosen !== c.name && choose(c.name);
    next = c.name;
    wrong = '';
    renaming = true;
  };
  const where = (c: ClassRow) => (c.missing ? 'No stylesheet has it' : c.maybe ? 'Maybe used: a variable or another rule can name it' : c.unused ? 'Not used in the project' : `${here.get(c.name) || 0} in this email · ${plural(c.uses.length, 'use')} in ${plural(byFile(c).length, 'file')}`);
  const openRule = (c: ClassRow) => open(c.rules[0].path, c.rules[0].start, c.rules[0].end);
  const drop = (c: ClassRow) => void remove([c.name]).then(refresh);
  const menuOf = (c: ClassRow) =>
    context(() =>
      tidy([
        titled(`.${c.name}`, 'style', c.summary),
        !!here.get(c.name) && { label: 'Select its blocks', icon: 'target', run: () => editor.select(blocksWith(editor, c.name).filter((b) => !b.get('mahFrozen'))) },
        c.rules.length > 0 && { label: 'Open its rule', icon: 'code', run: () => openRule(c) },
        { label: 'Copy its name', icon: 'copy', run: () => void navigator.clipboard?.writeText(c.name) },
        SEP,
        c.rules.length > 0 && { label: 'Rename…', icon: 'tText', hint: 'F2', run: () => startRename(c) },
        canDelete(c) && { label: 'Delete', icon: 'trash', danger: true, run: () => drop(c) },
      ]),
    );
</script>

<div class="ui flex h-full min-h-0 flex-col text-xs" data-classes>
  <div class="grid flex-none gap-2 border-b border-line p-2.5">
    <SearchField bind:value={query} placeholder="Name, or what it does" aria-label="Search classes" />
    <div class="flex items-center gap-1">
      <Segmented
        label="Which classes"
        size="sm"
        value={show}
        onchange={(v) => ((show = v), choose(null), list?.scrollTo?.(0, 0))}
        options={[
          { value: 'all', label: `All ${rows.length}` },
          { value: 'unused', label: `Unused ${counts.unused}`, title: 'Nothing in the project names them' },
          { value: 'missing', label: `No rule ${counts.missing}`, title: 'Used, but no stylesheet has them' },
        ]} />
      <span class="flex-1"></span>
      {#if show === 'unused' && deletable.length > 1}
        <IconButton size="sm" icon="trash" label={`Delete the ${deletable.length} unused classes`} data-delete-all onclick={() => void remove(deletable).then(refresh)} />
      {/if}
    </div>
  </div>
  <div bind:this={list} class="min-h-0 flex-1 overflow-y-auto p-1.5" role="list" aria-label="Classes">
    {#each found as c (c.name)}
      {const on = $derived(chosen === c.name)}
      <div role="listitem" class={['rounded-md', on && 'bg-active']} data-class={c.name} {@attach menuOf(c)}>
        <button
          type="button"
          aria-expanded={on}
          class="flex h-10 w-full items-center gap-2.5 rounded-md px-1.5 text-left hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
          onclick={() => choose(on ? null : c.name)}
          onpointerenter={() => hoverClass(editor, c.name)}
          onpointerleave={() => hoverClass(editor, null)}
          onkeydown={(e) => e.key === 'F2' && (e.preventDefault(), startRename(c))}>
          <span class="grid h-7 w-10 flex-none place-items-center overflow-hidden rounded-[5px] bg-white text-[13px]/none text-[#222]" aria-hidden="true"><span class="px-1 py-0.5" style={sampleStyle(c.decls)}>Aa</span></span>
          <span class="grid min-w-0 flex-1 gap-0.5">
            <span class={['truncate-1 font-mono', c.unused && 'text-fg-3']}>{c.name}</span>
            {#if c.summary || c.missing}<span class="truncate-1 text-2xs text-fg-3">{c.missing ? 'no rule' : c.summary}</span>{/if}
          </span>
          <span class={['tabular flex-none text-2xs', c.missing ? 'text-warn' : 'text-fg-3']} title={where(c)}>{c.maybe ? '?' : c.uses.length || '–'}</span>
        </button>
        {#if on}
          <div class="grid gap-1.5 px-2 pb-2 pt-0.5">
            {#if renaming}
              <form class="grid gap-1" {@attach (form: HTMLElement) => { const f = form.querySelector('input');
                  f?.focus();
                  f?.select();
                }} onsubmit={(e) => (e.preventDefault(), void submit(c.name))}>
                <TextInput bind:value={next} aria-label="New name" aria-invalid={!!wrong} class="font-mono" onkeydown={(e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), (renaming = false))} />
                {#if wrong}<span class="text-2xs text-danger">{wrong}</span>{/if}
              </form>
            {/if}
            <span class="text-2xs text-fg-2">{where(c)}</span>
            {#each byFile(c) as [path, uses] (path)}
              <button type="button" class="-mx-1 flex h-6 items-center gap-1.5 rounded px-1 text-left hover:bg-hover" title={`Open ${path} there`} onclick={() => open(path, uses[0].start, uses[0].end)}>
                <Icon name={path.startsWith('components/') || path.startsWith('library/') ? 'component' : 'mail'} size={13} class="flex-none text-fg-3" />
                <span class="truncate-1 flex-1">{short(path)}</span>
                <span class="tabular text-2xs text-fg-3">{uses.length}</span>
              </button>
            {/each}
            {#if Object.keys(c.decls).length}
              <div class="max-h-28 overflow-y-auto rounded bg-raised px-2 py-1.5 font-mono text-[11px]/[1.5] text-fg-2">{#each Object.entries(c.decls) as [k, v] (k)}<div class="truncate-1"><span class="text-fg-3">{k}:</span> {v}</div>{/each}</div>
            {/if}
            <div class="-ml-1.5 flex items-center gap-0.5">
              {#if c.rules.length}
                <Button variant="ghost" size="sm" icon="code" title={`${short(c.rules[0].path)}: its rule`} onclick={() => openRule(c)}>Rule</Button>
                <Button variant="ghost" size="sm" icon="tText" title="Rename it in every file (F2)" onclick={() => startRename(c)}>Rename</Button>
              {/if}
              {#if canDelete(c)}<Button variant="ghost" size="sm" icon="trash" class="text-danger" title="Take its rules out of the stylesheets" onclick={() => drop(c)}>Delete</Button>{/if}
            </div>
          </div>
        {/if}
      </div>
    {:else}
      <div class="px-3 py-6 text-center text-fg-3">{rows.length ? (show === 'unused' && !query ? 'Every class is used' : show === 'missing' && !query ? 'Every class has a rule' : 'No class like that') : 'No classes yet'}</div>
    {/each}
  </div>
</div>
