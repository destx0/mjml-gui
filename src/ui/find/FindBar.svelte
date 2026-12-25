<!--
  Find and replace, over the canvas's corner. Matches are tinted with the CSS
  Custom Highlight API: nothing of it gets into the email.
-->
<script lang="ts">
  import type { Component, Editor } from 'grapesjs';
  import { onMount, tick } from 'svelte';
  import { type Hit, blockOf, countIn, findText, rangesOf, replaceText } from '../../mah/editor/findText';
  import { evMahState } from '../../mah/editor/state';
  import Button from '../kit/Button.svelte';
  import IconButton from '../kit/IconButton.svelte';
  import TextInput from '../kit/TextInput.svelte';

  type Props = { editor: Editor; last: { query: string; by: string; matchCase: boolean }; close: () => void; hidden: () => boolean; said: (n: number) => void };
  let { editor, last, close, hidden, said }: Props = $props();

  let query = $state('');
  let by = $state('');
  let matchCase = $state(false);
  let replacing = $state(false);
  let hits = $state.raw<Hit[]>([]);
  let at = $state(0);
  let field = $state<HTMLInputElement>();
  let byField = $state<HTMLInputElement>();
  /** In the canvas's top right corner, over the marks drawn on it (they are the page's, not the canvas's). */
  let corner = $state({ top: 0, right: 0, width: 348 });
  let gone = false;

  const ALL = 'mah-find';
  const NOW = 'mah-find-now';
  const CSS_TEXT = `::highlight(${ALL}) { background-color: #f3d98b; color: #2b2410; } ::highlight(${NOW}) { background-color: #e67e42; color: #1c0f05; }`;

  /** The canvas, with its colours for matches in it. */
  function canvas() {
    const win = editor.Canvas.getWindow() as (Window & { CSS?: { highlights?: Map<string, unknown> }; Highlight?: new (...r: Range[]) => { priority: number } }) | undefined;
    const doc = win?.document;
    if (!doc?.head || !win?.CSS?.highlights || !win.Highlight) return null;
    if (!doc.head.querySelector('style[data-mah-find]')) {
      const style = doc.createElement('style');
      style.setAttribute('data-mah-find', '');
      style.textContent = CSS_TEXT;
      doc.head.appendChild(style);
    }
    return { marks: win.CSS.highlights, Highlight: win.Highlight };
  }

  function paint(go: boolean) {
    const c = canvas();
    const ranges = rangesOf(hits, query, { matchCase });
    const now = hits[at] && ranges.get(hits[at]);
    if (c) {
      c.marks.set(ALL, new c.Highlight(...hits.flatMap((x, i) => (i === at ? [] : ranges.get(x) || []))));
      const mark = new c.Highlight(...(now ? [now] : []));
      mark.priority = 2;
      c.marks.set(NOW, mark);
    }
    go && now && show(now, hits[at]);
  }

  /** Bring a match in sight, clear of this bar. */
  function show(range: Range, hit: Hit) {
    const frame = editor.Canvas.getFrameEl();
    const r = range.getBoundingClientRect();
    if (!frame || !(r.width || r.height)) return;
    const f = frame.getBoundingClientRect();
    const view = editor.Canvas.getElement().getBoundingClientRect();
    const scale = frame.offsetWidth ? f.width / frame.offsetWidth : 1;
    const top = f.top + r.top * scale;
    if (top >= Math.max(view.top, f.top) + 90 && top + r.height * scale <= Math.min(view.bottom, f.bottom) - 24) return;
    const node = range.startContainer;
    const el = (node.nodeType === 1 ? node : node.parentElement) as HTMLElement | null;
    (el || (blockOf(hit).getEl() as HTMLElement))?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  function look(go = false) {
    if (gone) return;
    hits = findText(editor, query, { matchCase });
    at = Math.max(0, Math.min(at, hits.length - 1));
    paint(go);
  }

  /** The first match at or below what is in sight. */
  function nearest() {
    const ranges = rangesOf(hits, query, { matchCase });
    const frame = editor.Canvas.getFrameEl();
    const view = editor.Canvas.getElement().getBoundingClientRect();
    const f = frame?.getBoundingClientRect();
    const scale = f && frame!.offsetWidth ? f.width / frame!.offsetWidth : 1;
    const i = hits.findIndex((x) => {
      const r = ranges.get(x)?.getBoundingClientRect();
      return !!r && !!f && f.top + r.bottom * scale >= Math.max(view.top, f.top);
    });
    at = Math.max(0, i);
  }

  function typed() {
    last.query = query;
    last.matchCase = matchCase;
    hits = findText(editor, query, { matchCase });
    nearest();
    paint(true);
  }

  export function step(by: number) {
    if (!hits.length) return;
    at = (at + by + hits.length) % hits.length;
    paint(true);
  }

  export async function open(words: string, replace: boolean) {
    if (words !== query) {
      query = words;
      typed();
    }
    replacing ||= replace;
    await tick();
    (replace && query && document.activeElement === field ? byField : field)?.focus();
    (document.activeElement as HTMLInputElement | null)?.select?.();
  }

  const changes = (list: Hit[]) => countIn(by, query, { matchCase }) * list.length;
  function replaceOne() {
    const hit = hits[at];
    if (!hit) return;
    // On to the next one, also where the new words have the old ones in them.
    const skip = changes([hit]);
    replaceText(editor, [hit], query, by, { matchCase });
    look();
    at = hits.length ? (at + skip) % hits.length : 0;
    paint(true);
  }
  function replaceAll() {
    const n = hits.length;
    if (!n) return;
    replaceText(editor, hits, query, by, { matchCase });
    look();
    said(n);
  }

  function leave() {
    const hit = hits[at];
    close();
    // Where one was looking is where one goes on.
    if (hit) editor.select(blockOf(hit) as Component);
    (editor.Canvas.getFrameEl()?.contentWindow || window).focus();
  }

  function keys(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.isComposing) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      leave();
    } else if (e.key === 'Enter' && e.target === field) {
      e.preventDefault();
      step(e.shiftKey ? -1 : 1);
    } else if (e.key === 'Enter' && e.target === byField) {
      e.preventDefault();
      e.ctrlKey || e.metaKey ? replaceAll() : replaceOne();
    } else if (e.target === field && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      step(e.key === 'ArrowUp' ? -1 : 1);
    }
  }

  onMount(() => {
    by = last.by;
    matchCase = last.matchCase;
    let timer = 0;
    place();
    // Panels fold, pages open: many hands, no single event.
    const watch = setInterval(place, 150);
    const soon = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => look(), 60);
    };
    // Esc closes it from the canvas too (where it would select the parent), but not what is open over it.
    const esc = (e: KeyboardEvent) => {
      const from = e.target as HTMLElement | null;
      const open = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"], [role="menu"]')).some((x) => x.offsetWidth);
      if (e.key !== 'Escape' || open || editor.getEditing() || from?.closest?.('input, textarea, select')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      leave();
    };
    const views = [window, editor.Canvas.getWindow()].filter(Boolean) as Window[];
    views.forEach((w) => w.addEventListener('keydown', esc, true));
    const events = `component:add component:remove component:update undo redo canvas:frame:load ${evMahState}`;
    editor.on(events, soon);
    return () => {
      gone = true;
      clearInterval(watch);
      clearTimeout(timer);
      editor.off(events, soon);
      views.forEach((w) => w.removeEventListener('keydown', esc, true));
      const c = canvas();
      c?.marks.delete(ALL);
      c?.marks.delete(NOW);
    };
  });

  function place() {
    // Another page, the code or an inbox took the canvas's place.
    if (hidden()) return close();
    const r = editor.Canvas.getElement().getBoundingClientRect();
    corner = { top: r.top + 12, right: innerWidth - r.right + 12, width: Math.min(348, r.width - 24) };
  }

  const status = $derived(!query ? '' : hits.length ? `${at + 1} of ${hits.length}` : 'None');
</script>

<!-- svelte-ignore a11y_no_static_element_interactions, a11y_no_noninteractive_element_interactions -->
<div
  class="ui bar fixed z-[5] grid grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-x-1 gap-y-1.5 rounded-lg bg-popover p-1.5 text-xs shadow-pop"
  data-find-bar
  style:top="{corner.top}px"
  style:right="{corner.right}px"
  style:width="{corner.width}px"
  role="search"
  aria-label="Find on the canvas"
  onkeydown={keys}
  onmousedown={(e) => e.stopPropagation()}
  onpointerdown={(e) => e.stopPropagation()}>
  <IconButton size="sm" icon="chevron" label={replacing ? 'Find only' : 'Replace too (Ctrl+H)'} aria-expanded={replacing} class={replacing ? '' : '-rotate-90'} onclick={() => (replacing = !replacing)} />
  <div class="relative">
    <TextInput bind:el={field} bind:value={query} oninput={typed} placeholder="Find" aria-label="Find on the canvas" autocomplete="off" spellcheck="false" class="w-full pr-24" />
    <span class="absolute inset-y-0 right-1 flex items-center gap-1">
      <span class="tabular-nums {query && !hits.length ? 'text-warn' : 'text-fg-3'}" aria-live="polite">{status}</span>
      <button type="button" class="case" aria-pressed={matchCase} title="Match capitals" aria-label="Match capitals" onclick={() => ((matchCase = !matchCase), typed())}>Aa</button>
    </span>
  </div>
  <div class="flex">
    <IconButton size="sm" icon="chevron" label="Previous (Shift+Enter)" class="rotate-180" disabled={!hits.length} onclick={() => step(-1)} />
    <IconButton size="sm" icon="chevron" label="Next (Enter)" disabled={!hits.length} onclick={() => step(1)} />
    <IconButton size="sm" icon="close" label="Close (Esc)" onclick={leave} />
  </div>
  {#if replacing}
    <span></span>
    <TextInput bind:el={byField} bind:value={by} oninput={() => (last.by = by)} placeholder="Replace with" aria-label="Replace with" autocomplete="off" class="w-full" />
    <div class="flex gap-1">
      <Button size="sm" title="Replace this one (Enter)" disabled={!hits.length} onclick={replaceOne}>Replace</Button>
      <Button size="sm" title="Replace all of them (Ctrl+Enter)" disabled={!hits.length} onclick={replaceAll}>All</Button>
    </div>
  {/if}
</div>

<style>
  .bar {
    animation: mj-fade var(--mj-fast, 120ms) ease-out;
  }
  .case {
    height: 20px;
    padding: 0 5px;
    border-radius: 4px;
    color: var(--mj-fg-3);
    cursor: pointer;
  }
  .case:hover {
    color: var(--mj-fg);
  }
  .case[aria-pressed='true'] {
    background: var(--mj-accent-soft);
    color: var(--mj-accent);
  }
</style>
