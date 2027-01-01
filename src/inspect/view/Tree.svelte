<!-- The email's own tags and conditions. Only the rows in sight are drawn: a long email has thousands. -->
<script lang="ts">
  import { tick } from 'svelte';
  import { SEP, context, tidy, titled } from '../../core/contextMenu';
  import Icon from '../../ui/kit/Icon.svelte';
  import type { InspectSession } from '../session.svelte';
  import { type Row, attrOf, classesOf, labelOf } from '../tree';
  import type { INode } from '../types';

  let { s, onenter }: { s: InspectSession; onenter: () => void } = $props();

  const H = 22;
  let view = $state<HTMLElement>();
  let top = $state(0);
  let tall = $state(300);
  let across = $state(300);
  const from = $derived(Math.max(0, Math.floor(top / H) - 8));
  const shown = $derived(s.rows.slice(from, from + Math.ceil(tall / H) + 16));
  const at = $derived(s.rows.findIndex((r) => r.node === s.node || r.shell.includes(s.node!)));

  // What is picked, on the page too, is in sight.
  $effect(() => {
    if (at < 0 || !view) return;
    void s.node;
    void tick().then(() => {
      if (!view) return;
      const y = at * H;
      if (y < view.scrollTop + H || y > view.scrollTop + view.clientHeight - 2 * H) view.scrollTop = Math.max(0, y - view.clientHeight / 2.5);
    });
  });

  // Deep in an email there is still room for the words.
  const step = $derived(Math.min(12, Math.max(4, (across * 0.3) / Math.max(1, ...s.rows.map((r) => r.depth)))));
  const pad = (depth: number) => 6 + depth * step;
  const id = (n: INode) => {
    const v = attrOf(n, 'id');
    return v && !/[$#{]/.test(v) ? `#${v}` : '';
  };
  const extra = (n: INode) => {
    if (n.text) return '';
    const v = attrOf(n, 'alt') || attrOf(n, 'src') || attrOf(n, 'href');
    return v ? v.replace(/^.*\/(?=[^/]{3,}$)/, '') : '';
  };
  function onkeydown(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const row: Row | undefined = s.rows[at];
    const go = (i: number) => {
      const r = s.rows[Math.max(0, Math.min(s.rows.length - 1, i))];
      if (r) s.pick(r.node);
    };
    const keys: Record<string, () => void> = {
      ArrowDown: () => go(at + 1),
      ArrowUp: () => go(at < 0 ? 0 : at - 1),
      Home: () => go(0),
      End: () => go(s.rows.length - 1),
      PageDown: () => go(at + Math.floor(tall / H) - 1),
      PageUp: () => go(at - Math.floor(tall / H) + 1),
      ArrowRight: () => row && (row.more && !row.open ? s.fold(row.node, true) : row.more && go(at + 1)),
      ArrowLeft: () => {
        if (!row) return;
        if (row.open) return s.fold(row.node, false);
        const up = s.rows.slice(0, at).findLastIndex((r) => r.depth < row.depth);
        if (up >= 0) go(up);
      },
      Enter: onenter,
      Delete: () => s.node && void s.removeNode(s.node),
    };
    const run = keys[e.key];
    if (!run) return;
    e.preventDefault();
    e.stopPropagation();
    run();
  }
  const menuOf = (r: Row) =>
    context(() => {
      if (s.node !== r.node && !r.shell.includes(s.node!)) s.pick(r.node);
      const n = s.node ?? r.node;
      const cls = classesOf(n);
      return tidy([
        titled(labelOf(n), n.kind === 'code' ? 'logic' : 'code', n.line ? `line ${n.line}` : undefined),
        !s.host.apart && { label: 'Show in the code', icon: 'code', run: () => s.host.openNode(n) },
        !!r.shell.length && { label: 'Pick a table around it', icon: 'tTable', items: r.shell.map((x) => ({ label: labelOf(x), run: () => s.pick(x) })) },
        !!n.parent && { label: 'Pick what it is in', icon: 'arrowUp', run: () => s.pick(n.parent) },
        SEP,
        r.more && { label: 'Open everything in it', icon: 'chevron', run: () => s.fold(r.node, true, true) },
        r.more && { label: 'Close everything in it', icon: 'chevronRight', run: () => s.fold(r.node, false, true) },
        SEP,
        !!cls.length && { label: 'Copy its classes', icon: 'copy', run: () => void navigator.clipboard?.writeText(cls.join(' ')) },
        n.kind === 'element' && !!s.host.styleOf(n) && { label: 'Copy its style', icon: 'copy', run: () => void navigator.clipboard?.writeText(s.host.styleOf(n)) },
        SEP,
        n.kind === 'element' && !n.locked && { label: 'Delete', icon: 'trash', hint: 'Del', danger: true, run: () => void s.removeNode(n) },
      ]);
    });
</script>

<div
  bind:this={view}
  bind:clientHeight={tall}
  bind:clientWidth={across}
  class="insp-tree"
  role="tree"
  tabindex="0"
  aria-label="Elements of the email"
  aria-activedescendant={at >= from && at < from + shown.length ? `insp-row-${at}` : undefined}
  data-ds="clip"
  onscroll={() => (top = view?.scrollTop ?? 0)}
  onpointerleave={() => s.light(null)}
  {onkeydown}>
  <div style:height="{s.rows.length * H}px" class="relative">
    {#each shown as r, i (r.node.key)}
      {const n = $derived(r.node)}
      {const on = $derived(from + i === at)}
      <!-- svelte-ignore a11y_click_events_have_key_events (the tree has the keys) -->
      <div
        id="insp-row-{from + i}"
        role="treeitem"
        tabindex="-1"
        aria-level={r.depth + 1}
        aria-selected={on}
        aria-expanded={r.more ? r.open : undefined}
        data-ds="row"
        data-node={n.key}
        class="insp-row"
        style:top="{(from + i) * H}px"
        style:height="{H}px"
        style:padding-left="{pad(r.depth)}px"
        onclick={() => s.pick(n)}
        ondblclick={() => r.more && s.fold(n)}
        onpointerenter={() => s.light(n)}
        {@attach menuOf(r)}>
        <button
          type="button"
          tabindex="-1"
          aria-label={r.open ? 'Close' : 'Open'}
          class={['insp-twist', r.open && 'is-open', !r.more && 'invisible']}
          onclick={(e) => (e.stopPropagation(), s.fold(n, !r.open, e.altKey))}
          ondblclick={(e) => e.stopPropagation()}><Icon name="chevronRight" size={12} /></button>
        {#each r.shell as x (x.key)}
          <button type="button" tabindex="-1" class={['insp-shell', x === s.node && 'is-on']} title={`Pick this ${labelOf(x)}`} onclick={(e) => (e.stopPropagation(), s.pick(x))}>{x.tag}</button><span class="insp-sep" aria-hidden="true">›</span>
        {/each}
        {#if n.kind === 'code'}
          <span class="insp-code">{n.tag}</span>
        {:else}
          <span class={['insp-tag', n.locked && 'opacity-60']}>{n.tag}</span>
          {#if id(n) || classesOf(n).length}<span class="insp-class">{id(n)}{classesOf(n).map((c) => `.${c}`).join('')}</span>{/if}
          <span class="insp-text">{n.text || extra(n)}</span>
        {/if}
      </div>
    {/each}
  </div>
  {#if !s.rows.length}<div class="px-3 py-6 text-center text-fg-3">{s.query ? 'No element like that' : 'No elements'}</div>{/if}
</div>
