<!--
  A tree of files with its filter (model.svelte.ts). Only the rows in view are
  drawn. The list itself has the focus and says which row is meant, so nothing
  is lost when that row scrolls away.
-->
<script lang="ts">
  import { Input } from '$lib/components/ui/input';
  import { onTreeRowHeight, treeRowHeight } from '../spacing';
  import Icon from '../kit/Icon.svelte';
  import type { FileTreeModel, TreeRow } from './model.svelte';

  let { tree }: { tree: FileTreeModel } = $props();

  const uid = $props.id();
  /** Drawn above and below what is in view; and all of them where nothing has a height (not shown yet). */
  const SPARE = 8;
  const UNSEEN = 60;
  /** A name this long keeps its end when it is cut: `Retirement-opt…ions.vm`. */
  const LONG = 12;

  let H = $state(treeRowHeight());
  $effect(() => onTreeRowHeight((px) => (H = px)));

  let view = $state<HTMLElement>();
  let field = $state<HTMLInputElement | null>(null);
  let top = $state(0);
  let tall = $state(0);
  const from = $derived(Math.max(0, Math.floor(top / H) - SPARE));
  const shown = $derived(tree.rows.slice(from, tall ? Math.ceil((top + tall) / H) + SPARE : from + UNSEEN));
  const inView = (path: string | null) => (path && shown.some((r) => r.path === path) ? path : null);
  const idOf = (path: string | null) => (inView(path) ? `${uid}-${encodeURIComponent(path!)}` : undefined);

  $effect(() => {
    const at = tree.wanted ? tree.rows.findIndex((r) => r.path === tree.wanted!.path) : -1;
    if (at < 0 || !view || !view.clientHeight) return;
    const y = at * H;
    if (y < view.scrollTop) view.scrollTop = y;
    else if (y + H > view.scrollTop + view.clientHeight) view.scrollTop = y + H - view.clientHeight;
  });

  export function focusList() {
    view?.focus({ preventScroll: true });
  }
  export function focusSearch() {
    field?.focus();
    field?.select();
  }

  const menuAt = (path: string, e?: MouseEvent, el?: Element) => {
    if (e && !el) return tree.openMenu(path, { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY });
    const r = (el ?? view?.querySelector(`[id="${idOf(path)}"]`) ?? view)?.getBoundingClientRect();
    return !!r && tree.openMenu(path, { left: r.left, right: r.right, top: r.top, bottom: r.bottom });
  };
  const oncontextmenu = (e: MouseEvent) => {
    if (e.target instanceof Element && e.target.closest('input')) return;
    // With the keyboard: for the row that has the focus.
    const byKey = e.button !== 2 && !e.ctrlKey && (e as PointerEvent).pointerType !== 'touch';
    const path = byKey ? tree.focused : (e.target as Element).closest<HTMLElement>('[data-item-path]')?.dataset.itemPath;
    if (path && menuAt(path, byKey ? undefined : e)) e.preventDefault();
  };

  const plain = (e: KeyboardEvent) => !e.ctrlKey && !e.metaKey && !e.altKey;
  const onkeydown = (e: KeyboardEvent) => {
    if (!plain(e) || e.target !== view) return;
    const page = Math.max(1, Math.floor((view?.clientHeight ?? 0) / H) - 1);
    if (!tree.press(e.key, page) && !(e.key.length === 1 && e.key !== ' ' && tree.type(e.key))) return;
    e.preventDefault();
    e.stopPropagation();
  };
  /** In the filter the arrows and Enter are the list's; Esc empties it first. */
  const onfilterkey = (e: KeyboardEvent) => {
    if (e.isComposing || !plain(e)) return;
    if (e.key === 'Escape' && tree.query) tree.query = '';
    else if (!/^(ArrowDown|ArrowUp|PageDown|PageUp|Enter)$/.test(e.key) || !tree.press(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
  };

  const rename = (el: HTMLInputElement, name: string) => {
    el.value = name;
    el.focus();
    el.setSelectionRange(0, name.lastIndexOf('.') > 0 ? name.lastIndexOf('.') : name.length);
    let over = false;
    const end = (value: string | null, back = true) => {
      if (over) return;
      over = true;
      tree.finishRenaming(value);
      if (back) focusList();
    };
    el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.isComposing) return;
      if (e.key === 'Enter') end(el.value);
      else if (e.key === 'Escape') end(null);
    });
    el.addEventListener('blur', () => end(el.value, false));
  };

  /** Where a long name is cut: what comes after always shows. */
  const cut = (r: TreeRow) => {
    if (r.name.length <= LONG) return r.name.length;
    const dot = r.folder ? -1 : r.name.lastIndexOf('.');
    return Math.max(4, (dot > 0 ? dot : r.name.length) - 4);
  };
  /** The whole name, only where it is cut. */
  const sayAll = (e: Event, name: string) => {
    const el = e.currentTarget as HTMLElement;
    const head = el.querySelector('.head');
    if (head && head.scrollWidth > head.clientWidth) el.title = name;
    else el.removeAttribute('title');
  };
  const STATUS = { added: ['A', 'New since the last version'], modified: ['M', 'Changed since the last version'], deleted: ['D', 'Deleted since the last version'], inside: ['•', 'Something in here changed'] } as const;
</script>

{#snippet drawing(svg: string)}<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">{@html svg}</svg>{/snippet}

<div class="filter" data-tree-filter>
  <Input
    bind:ref={field}
    bind:value={() => tree.query, (v) => (tree.query = String(v ?? ''))}
    type="text"
    autocomplete="off"
    spellcheck="false"
    placeholder="Filter files…"
    aria-label={tree.opts.searchLabel}
    aria-controls="{uid}-list"
    aria-activedescendant={tree.query ? idOf(tree.focused) : undefined}
    onkeydown={onfilterkey} />
</div>
<div
  bind:this={view}
  bind:clientHeight={tall}
  id="{uid}-list"
  class="list"
  role="tree"
  tabindex="0"
  aria-label={tree.opts.label}
  aria-activedescendant={idOf(tree.focused)}
  onscroll={() => (top = view?.scrollTop ?? 0)}
  onfocus={() => !tree.focused && tree.rows.length && (tree.focused = tree.has(tree.selected ?? '') ? tree.selected : tree.rows[0].path)}
  {oncontextmenu}
  {onkeydown}>
  <div class="all" style:height="{tree.rows.length * H}px">
    {#each shown as r, i (r.path)}
      {const look = $derived(tree.look(r.path))}
      {const status = $derived(tree.statusOf(r.path))}
      {const at = $derived(cut(r))}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus (the list has the focus and the keys) -->
      <div
        id={idOf(r.path)}
        role="treeitem"
        aria-level={r.level}
        aria-posinset={r.place}
        aria-setsize={r.of}
        aria-selected={tree.selected === r.path}
        aria-expanded={r.folder ? r.open : undefined}
        aria-label={look.mark ? `${r.name}, ${look.mark.title}` : r.name}
        data-ds="row"
        data-item-path={r.path}
        data-status={status}
        class={['row', tree.focused === r.path && 'is-at', tree.menuOf === r.path && 'is-asked', look.active && 'is-active', look.strong && 'is-strong', look.dim && 'is-dim', tree.opts.lane && !r.folder && 'in-lane']}
        style:top="{(from + i) * H}px"
        style:height="{H}px"
        style:--level={r.level - 1}
        onclick={() => tree.renaming !== r.path && tree.pick(r.path)}>
        {#each { length: r.level - 1 }, n}<i class="guide" style:--n={n}></i>{/each}
        {#if r.folder}
          <!-- svelte-ignore a11y_no_static_element_interactions (the arrow keys do it) -->
          <span class={['twist', r.open && 'is-open']} data-twist onclick={(e) => (e.stopPropagation(), (tree.focused = r.path), tree.toggle(r.path))}><Icon name="chevronRight" size={12} /></span>
        {/if}
        {#if look.svg}<span class="icon">{@render drawing(look.svg)}</span>{:else if look.icon}<span class="icon" style:color={look.color}><Icon name={look.icon} size={16} /></span>{/if}
        {#if tree.renaming === r.path}
          <input class="name-field" aria-label="New name" spellcheck="false" autocomplete="off" {@attach (el) => rename(el, r.name)} onclick={(e) => e.stopPropagation()} />
        {:else}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <span class="name" onpointerenter={(e) => sayAll(e, r.name)}><span class="head">{r.name.slice(0, at)}</span>{#if at < r.name.length}<span class="tail">{r.name.slice(at)}</span>{/if}</span>
          {#if look.mark}<span class={['mark', look.mark.tone]} title={look.mark.title}>{#if look.mark.svg}{@render drawing(look.mark.svg)}{:else}{look.mark.text}{/if}</span>{/if}
          {#if status}<span class="status" title={STATUS[status][1]}>{STATUS[status][0]}</span>{/if}
          {#if tree.opts.onMenu}
            <button type="button" tabindex="-1" class="more" aria-label="Actions for {r.name}" title="Actions" aria-haspopup="menu" onclick={(e) => (e.stopPropagation(), menuAt(r.path, e, e.currentTarget))}><Icon name="more" size={14} /></button>
          {/if}
        {/if}
      </div>
    {/each}
  </div>
  {#if tree.query.trim() && !tree.rows.length}<p class="none">No file like that</p>{/if}
</div>

<style>
  .filter { flex: none; padding: 7px var(--tree-tools, 8px) 5px 8px; }
  .filter :global([data-slot='input']) { box-shadow: var(--tree-field, var(--ds-field-shadow)); }
  .list { flex: 1; min-height: 0; padding: 0 8px; overflow: hidden auto; font: 400 12px var(--mj-font-ui); color: var(--mj-fg); user-select: none; }
  .all { position: relative; }
  .row {
    --step: 16px;
    position: absolute; left: 0; right: 0; display: flex; align-items: center; min-height: 0; padding: 0 6px;
    padding-left: calc(6px + var(--level) * var(--step)); white-space: nowrap; cursor: pointer;
  }
  .in-lane { padding-left: calc(22px + var(--level) * var(--step)); }
  /* Its keys: the list has the focus, this row shows it. */
  .list:focus-visible { outline: none !important; }
  .list:focus-visible .is-at, .filter:has(:global(:focus-visible)) + .list .is-at { outline: var(--ds-focus); outline-width: 1px; outline-offset: -1px; }
  .is-asked { background: var(--ds-row-hover); }
  .twist { flex: none; display: grid; place-items: center; width: 16px; height: 100%; color: var(--mj-fg-3); }
  .twist :global(svg) { transition: transform var(--ds-fast) ease-out; }
  .twist.is-open :global(svg) { transform: rotate(90deg); }
  .icon { flex: none; display: grid; width: 16px; }
  .icon + .name, .icon + .name-field, .twist + .name { margin-left: 5px; }
  /* Under the chevron of each folder it is in, while the pointer is over the list. */
  .guide { position: absolute; top: 0; bottom: 0; left: calc(13.5px + var(--n) * var(--step)); width: 1px; background: var(--mj-line-2); opacity: 0; transition: opacity var(--ds-fast); }
  .list:hover .guide { opacity: 1; }
  .name { flex: 1 1 auto; display: flex; min-width: 0; white-space: pre; }
  .head { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .tail { flex: none; }
  .is-active .name { color: var(--mj-accent); font-weight: 600; }
  .is-strong .name { font-weight: 600; }
  .is-dim { opacity: .6; }
  .mark { flex: 0 1 auto; display: flex; min-width: 0; max-width: 50%; margin-left: 8px; overflow: hidden; text-overflow: ellipsis; color: var(--mj-fg-3); font-size: 11px; font-variant-numeric: tabular-nums; }
  .mark.warn { color: var(--mj-warn); }
  .mark.danger { color: var(--mj-danger); }
  .status { flex: none; width: 12px; margin-left: 6px; text-align: center; font: 600 11px var(--mj-mono); }
  [data-status='added'] > :is(.status, .name) { color: var(--mj-success); }
  [data-status='modified'] > :is(.status, .name) { color: var(--mj-warn); }
  [data-status='deleted'] > :is(.status, .name) { color: var(--mj-danger); }
  [data-status='inside'] > .status { color: var(--mj-warn); }
  .row.is-active > .name { color: var(--mj-accent); }
  /* Over the end of a name, which doesn't move; beside a mark it has room of its own. */
  .more { flex: none; display: grid; visibility: hidden; place-items: center; width: 18px; height: 18px; margin: 0 -3px 0 4px; padding: 0; border: 0; border-radius: var(--ds-r-in); background: none; color: var(--mj-fg-3); cursor: pointer; }
  .name + .more { position: absolute; right: 6px; background: linear-gradient(var(--under, var(--ds-row-hover)) 0 0), var(--mj-bg); box-shadow: -6px 0 6px -2px var(--mj-bg); }
  .row[aria-selected='true'] { --under: var(--ds-row-on); }
  .more:hover { color: var(--mj-fg); }
  .row:hover > .more, .is-asked > .more, .list:focus-visible .is-at > .more { visibility: visible; }
  .name-field { flex: 1; min-width: 0; height: 20px; padding: 0 4px; border: 0; border-radius: var(--ds-r-in); background: var(--ds-field); color: var(--mj-fg); font: inherit; box-shadow: inset 0 0 0 1px var(--mj-accent); outline: none !important; }
  .none { margin: 0; padding: 18px 8px; text-align: center; color: var(--mj-fg-3); }
</style>
