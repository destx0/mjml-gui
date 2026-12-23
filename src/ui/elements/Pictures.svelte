<!-- Chosen by eye: the components as pictures, each at its own height, and links that jump between the groups. -->
<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import Element from './Element.svelte';
  import { GROUPS, type ElementItem, type GroupId } from './catalog';
  import type { Previews } from './preview';

  type Props = { items: ElementItem[]; previews: Previews; drawn: number; searching: boolean };
  let { items, previews, drawn, searching }: Props = $props();

  // Components come right after the basics: they are what the pictures are for.
  const ORDER: GroupId[] = ['content', 'sections', 'cards', 'parts', 'library', 'ready', 'layout', 'code'];
  const groups = $derived(ORDER.map((id) => ({ ...GROUPS.find((g) => g.id === id)!, items: items.filter((i) => i.group === id) })).filter((g) => g.items.length).map((g) => ({ ...g, shapes: g.items.filter((i) => i.shape), drawings: g.items.filter((i) => !i.shape) })));
  const first = $derived(searching ? groups[0]?.items[0]?.id : '');

  let body = $state<HTMLElement>();
  let here = $state<GroupId>('content');
  /** The group asked for: near the end the list can't scroll up to it. */
  let asked: GroupId | undefined;
  const sections = () => Array.from(body?.querySelectorAll<HTMLElement>('[data-group]') ?? []);

  function look() {
    if (!body) return;
    const { scrollTop, clientHeight, scrollHeight } = body;
    const list = sections();
    let now = list[0];
    for (const s of list) if (s.offsetTop - scrollTop < 40) now = s;
    const end = scrollTop + clientHeight >= scrollHeight - 2 && scrollTop > 0;
    here = (end ? (asked ?? list[list.length - 1]?.dataset.group) : now?.dataset.group) as GroupId;
  }
  function jump(id: GroupId) {
    asked = id;
    const target = sections().find((s) => s.dataset.group === id);
    body?.scrollTo({ top: target?.offsetTop ?? 0, behavior: 'smooth' });
    look();
  }
  /** Keeps the link of the group on screen in sight. */
  const current = (id: GroupId): Attachment<HTMLElement> => (el) => {
    const bar = el.parentElement!;
    if (id === here && bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left: el.offsetLeft - bar.clientWidth / 2 + el.offsetWidth / 2 });
  };
</script>

{#if !searching}
  <nav class="relative flex flex-none justify-between gap-2 overflow-x-auto border-b border-line px-3 [scrollbar-width:none]" aria-label="Groups">
    {#each groups as g (g.id)}
      <button
        type="button"
        class={['flex-none border-b-2 pb-1.5 pt-1 text-[10.5px] hover:text-fg', here === g.id ? 'border-primary text-fg' : 'border-transparent text-fg-2']}
        aria-current={here === g.id ? 'true' : undefined}
        title={g.title}
        data-jump={g.id}
        onclick={() => jump(g.id)}
        {@attach current(g.id)}>{g.label}</button>
    {/each}
  </nav>
{/if}
<div class="relative min-h-0 flex-1 overflow-y-auto pb-3" bind:this={body} onscroll={look} onwheel={() => (asked = undefined)}>
  {#each groups as g (g.id)}
    <section aria-label={g.label} data-group={g.id}>
      <h3 class="px-3 pb-1.5 pt-2.5 font-semibold" title={g.title}>{g.label}</h3>
      {#if g.items[0].component}
        <div class="columns-[104px] gap-2.5 px-3">
          {#each g.items as item (item.id)}<Element {item} {previews} {drawn} look="picture" first={item.id === first} />{/each}
        </div>
      {:else}
        <div class="grid grid-cols-[repeat(auto-fill,minmax(70px,1fr))] gap-1 px-3">
          {#each g.drawings as item (item.id)}<Element {item} {previews} {drawn} look="block" first={item.id === first} />{/each}
        </div>
        {#if g.shapes.length}
          <div class="grid grid-cols-[repeat(auto-fill,minmax(42px,1fr))] gap-1 px-3 pt-1 [&>*]:bg-raised [&>*:hover]:bg-raised-2">
            {#each g.shapes as item (item.id)}<Element {item} {previews} {drawn} look="shape" first={item.id === first} />{/each}
          </div>
        {/if}
      {/if}
    </section>
  {/each}
</div>
