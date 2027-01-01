<!--
  Words for the agent, with what they are about: `@` tags a test case, template,
  inbox or problem, a click in the email tags a thing, and pictures are pasted,
  dropped or chosen. For messages, comments and decisions alike.
-->
<script lang="ts">
  import { onDestroy, tick, type Snippet } from 'svelte';
  import Icon from '../src/ui/kit/Icon.svelte';
  import IconButton from '../src/ui/kit/IconButton.svelte';
  import Menu from '../src/ui/kit/Menu.svelte';
  import MenuRow from '../src/ui/kit/MenuRow.svelte';
  import { post, shownUrl } from './api';
  import { TAG_ICON, type Draft, desk, offers, sameTag, tagText, tagTitle } from './desk.svelte';
  import type { ElementTag, Review, Tag } from './types';

  type Props = {
    rv: Review;
    draft: Draft;
    placeholder: string;
    label: string;
    rows?: number;
    /** Every click in an email tags it, as long as this is there. */
    always?: boolean;
    /** The page finds it by this, to put the cursor in. */
    note?: boolean;
    focused?: boolean;
    onsend: () => void;
    /** Something in it is different, and typing is over. */
    onkeep?: () => void;
    onescape?: () => void;
    /** At the end of its buttons. */
    end?: Snippet;
    /** To show it with exact changes instead. */
    oninspect?: () => void;
  };
  let { rv, draft = $bindable(), placeholder, label, rows = 2, always = false, note = false, focused = false, onsend, onkeep, onescape, end, oninspect }: Props = $props();

  let area = $state<HTMLTextAreaElement>();
  let adding = $state(false);
  let more = $state<HTMLElement>();
  let file = $state<HTMLInputElement>();
  let error = $state('');
  let sending = $state(0);
  const uid = $props.id();

  /* ---------- tags ---------- */

  /** What is typed after an `@`, and where that stands. */
  let typed = $state.raw<{ from: number; text: string } | null>(null);
  let at = $state(0);
  const groups = $derived(typed ? offers(rv, typed.text) : []);
  const flat = $derived(groups.flatMap((g) => g.tags));
  function look() {
    const m = /(?:^|\s)@([^@\n]{0,40})$/.exec(draft.text.slice(0, area?.selectionStart ?? 0));
    typed = m ? { from: (area?.selectionStart ?? 0) - m[1].length - 1, text: m[1] } : null;
    at = 0;
  }
  async function put(words: string, from: number, to: number) {
    draft.text = draft.text.slice(0, from) + words + draft.text.slice(to);
    await tick();
    area?.focus({ preventScroll: true });
    area?.setSelectionRange(from + words.length, from + words.length);
  }
  function add(g: Tag, from?: number) {
    if (!draft.tags.some((x) => sameTag(x, g))) draft.tags = [...draft.tags, g];
    const end = area?.selectionStart ?? draft.text.length;
    const start = from ?? end;
    const gap = start && !/\s$/.test(draft.text.slice(0, start)) ? ' ' : '';
    typed = null;
    void put(`${gap}@${tagText(rv, g)} `, start, end).then(() => onkeep?.());
  }
  function drop(g: Tag) {
    draft.tags = draft.tags.filter((x) => x !== g);
    draft.text = draft.text.replace(new RegExp(`@${tagText(rv, g).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} ?`), '');
    onkeep?.();
  }
  const ask = () => {
    const pos = area?.selectionStart ?? draft.text.length;
    void put(pos && !/\s$/.test(draft.text.slice(0, pos)) ? ' @' : '@', pos, pos).then(look);
  };
  /** From a click in an email. */
  const take = (g: ElementTag) => {
    desk.lit = g;
    if (!always) desk.want = null;
    add(g);
  };
  const picking = $derived(desk.want === take);
  $effect(() => {
    if (always) desk.want = take;
  });
  onDestroy(() => {
    if (desk.want === take) desk.want = null;
  });

  /* ---------- pictures ---------- */

  const images = (list?: FileList | null) => [...(list ?? [])].filter((f) => f.type.startsWith('image/'));
  async function attach(list: File[]) {
    error = '';
    for (const f of list) {
      sending++;
      try {
        const data = await new Promise<string>((ok, no) => {
          const r = new FileReader();
          r.onload = () => ok(r.result as string);
          r.onerror = () => no(new Error('That picture can’t be read.'));
          r.readAsDataURL(f);
        });
        const { file: name } = await post<{ file: string }>(`/${rv.id}/picture`, { data });
        if (!draft.pictures.includes(name)) draft.pictures = [...draft.pictures, name];
      } catch (err) {
        error = (err as Error).message;
      }
      sending--;
    }
    onkeep?.();
  }
  function onpaste(e: ClipboardEvent) {
    const list = images(e.clipboardData?.files);
    if (!list.length) return;
    e.preventDefault();
    void attach(list);
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.isComposing) return;
    const used = () => (e.preventDefault(), e.stopPropagation());
    if (typed && flat.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') return used(), void (at = (at + (e.key === 'ArrowDown' ? 1 : flat.length - 1)) % flat.length);
      if (e.key === 'Enter' || e.key === 'Tab') return used(), add(flat[at], typed.from);
      if (e.key === 'Escape') return used(), void (typed = null);
    }
    if (e.key === 'Enter' && !e.shiftKey) return used(), sending ? undefined : onsend();
    if (e.key === 'Escape' && onescape) return used(), onescape();
  }
  /** Above the field, in front of everything; the field keeps the focus. */
  const place = (pop: HTMLElement) => {
    document.body.append(pop);
    $effect(() => {
      void groups;
      const r = area!.getBoundingClientRect();
      const up = r.top > innerHeight - r.bottom;
      pop.style.cssText = `left:${Math.max(8, Math.min(r.left, innerWidth - 296))}px;width:288px;max-height:${Math.min(300, (up ? r.top : innerHeight - r.bottom) - 14)}px;${up ? `bottom:${innerHeight - r.top + 4}px` : `top:${r.bottom + 4}px`}`;
    });
    $effect(() => pop.querySelector(`#${CSS.escape(`${uid}-${at}`)}`)?.scrollIntoView({ block: 'nearest' }));
    return () => pop.remove();
  };
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (pictures are dropped on it; the button does the same) -->
<div class="box" ondragover={(e) => e.dataTransfer?.types.includes('Files') && e.preventDefault()} ondrop={(e) => { const list = images(e.dataTransfer?.files); if (list.length) { e.preventDefault(); void attach(list); } }}>
  {#if draft.pictures.length || sending}
    <ul class="m-0 flex list-none flex-wrap gap-1.5 p-2 pb-0" aria-label="Pictures">
      {#each draft.pictures as f (f)}<li class="group relative"><img src={shownUrl(rv.id, f)} alt="To send" class="block size-14 rounded-md object-cover" /><button type="button" class="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-raised-2 text-fg shadow-pop" aria-label="Take this picture away" title="Take it away" onclick={() => ((draft.pictures = draft.pictures.filter((x) => x !== f)), onkeep?.())}><Icon name="close" size={11} /></button></li>{/each}
      {#if sending}<li class="grid size-14 place-items-center rounded-md bg-raised-2 text-fg-3"><Icon name="spinner" size={16} class="animate-spin" /></li>{/if}
    </ul>
  {/if}
  <div class="flex items-end">
  <textarea
    bind:this={area}
    bind:value={draft.text}
    data-note={note ? '' : undefined}
    {rows}
    style="--tall:{rows * 19 + 14}px"
    {placeholder}
    aria-label={label}
    role="combobox"
    aria-expanded={!!typed && flat.length > 0}
    aria-controls="{uid}-tags"
    aria-activedescendant={typed && flat.length ? `${uid}-${at}` : undefined}
    class="words field-sizing-content block max-h-[42vh] min-w-0 flex-1 resize-none bg-transparent px-2.5 py-1.5 text-fg outline-none placeholder:text-fg-3"
    {@attach (el: HTMLElement) => void (focused && el.focus({ preventScroll: true }))}
    oninput={look}
    onclick={look}
    onblur={() => (typed = null)}
    onchange={() => onkeep?.()}
    {onpaste}
    {onkeydown}></textarea>
    <div class="flex flex-none p-0.5" bind:this={more}><IconButton size="sm" icon="plus" label="Tag or picture" aria-haspopup="menu" aria-expanded={adding} onclick={() => (adding = !adding)} />{@render end?.()}</div>
  </div>
  {#if draft.tags.length}
    <ul class="m-0 flex list-none flex-wrap gap-1 px-2 pb-1" aria-label="Tagged">
      {#each draft.tags as g (JSON.stringify(g))}<li class="tag" title={tagTitle(rv, g)}><Icon name={TAG_ICON[g.kind]} size={11} /><span class="truncate-1">{tagText(rv, g)}</span><button type="button" class="-mr-0.5 grid size-4 flex-none place-items-center rounded-sm text-fg-3 hover:text-fg" aria-label="Untag {tagText(rv, g)}" onclick={() => drop(g)}><Icon name="close" size={10} /></button></li>{/each}
    </ul>
  {/if}
  {#if error}<p class="px-2 pb-1 text-2xs text-danger" role="alert">{error}</p>{/if}
  {#if picking && !always}<p class="px-2 pb-1 text-2xs text-fg-3">Click it in the email</p>{/if}
  <input bind:this={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden onchange={(e) => (void attach(images(e.currentTarget.files)), (e.currentTarget.value = ''))} />
</div>

<Menu bind:open={adding} anchor={more} label="Tag or picture">
  <MenuRow label="Tag" aside="@" onclick={() => ((adding = false), ask())} />
  {#if !always}<MenuRow label="Pick in the email" onclick={() => ((adding = false), (desk.want = take))} />{/if}
  <MenuRow label="Picture" aside="Ctrl+V" onclick={() => ((adding = false), file?.click())} />
  {#if oninspect}<MenuRow label="Show in the Inspector" aside="Alt+I" onclick={() => ((adding = false), oninspect())} />{/if}
</Menu>

{#if typed && flat.length}
  <div {@attach place} id="{uid}-tags" role="listbox" aria-label="Tag" data-ds="pop" class="ui fixed z-[1000] overflow-y-auto p-1.5 text-2xs">
    {#each groups as g (g.title)}
      <p class="px-2 pt-1 pb-0.5 text-fg-3">{g.title}</p>
      {#each g.tags as tag (JSON.stringify(tag))}
        {const i = $derived(flat.indexOf(tag))}
        <!-- svelte-ignore a11y_click_events_have_key_events (the field has the keys) -->
        <div id="{uid}-{i}" role="option" tabindex="-1" aria-selected={i === at} data-ds="row" class="flex h-7 cursor-pointer items-center gap-2 px-2" onpointerdown={(e) => e.preventDefault()} onpointermove={() => (at = i)} onclick={() => add(tag, typed?.from)}><Icon name={TAG_ICON[tag.kind]} size={13} class="flex-none text-fg-3" /><span class="truncate-1">{tagText(rv, tag)}</span></div>
      {/each}
    {/each}
  </div>
{/if}

<style>
  .box {
    border: 1px solid var(--mj-line-2);
    border-radius: 8px;
    background: var(--mj-bg);
  }
  .words {
    min-height: var(--tall);
    font-size: 13px;
    line-height: 19px;
  }
  @media (max-width: 820px) {
    .words {
      min-height: min(var(--tall), 71px);
    }
  }
  .box:focus-within {
    border-color: var(--mj-accent);
  }
  .box.box textarea:focus,
  .box textarea {
    outline: none !important;
    box-shadow: none !important;
  }
  .tag {
    display: flex;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    height: 20px;
    padding: 0 5px;
    border-radius: 5px;
    background: color-mix(in srgb, var(--mj-override) 18%, transparent);
    font-size: 11px;
  }
</style>
