<!-- Every template and test case at once: a square each, by how it stands. -->
<script lang="ts">
  import { type Square, type Tone, B, C, T, plural, squares } from './logic';
  import type { Prefs } from './prefs';
  import type { At, Problem, Review } from './types';

  type Props = { rv: Review; problems: Problem[]; template: number | null; inbox: string; prefs: Prefs; onopen: (at: At) => void; ontemplate: (t: number) => void; onused: (tones: Tone[]) => void };
  let { rv, problems, template, inbox, prefs, onopen, ontemplate, onused }: Props = $props();

  const ts = $derived(template === null ? rv.templates.map((_, i) => i) : [template]);
  const grid = $derived(prefs.grid !== 'auto' ? prefs.grid : ts.length > 1 ? 'templates-cases' : 'cases-inboxes');
  const list = $derived(inbox ? problems.map((p) => ({ ...p, at: p.at.filter((a) => a[B] === inbox), before: p.before?.filter((a) => a[B] === inbox), left: p.left?.filter((a) => a[B] === inbox) })) : problems);
  const inboxes = $derived(inbox ? rv.inboxes.filter((b) => b.id === inbox) : rv.inboxes);

  interface Col { key: string; label: string }
  interface Row { key: string; label: string; t: number; head?: string }
  /** Cases of one name are one column, wherever they stand in their template. */
  const cols = $derived<Col[]>(grid === 'templates-cases' ? [...new Set(ts.flatMap((t) => rv.templates[t].cases))].map((label) => ({ key: label, label })) : inboxes.map((b) => ({ key: b.id, label: b.name })));
  const rows = $derived<Row[]>(
    grid === 'cases-inboxes'
      ? ts.flatMap((t) => rv.templates[t].cases.map((label, c) => ({ key: `${t}|${c}`, label, t, head: c === 0 && ts.length > 1 ? rv.templates[t].name : undefined })))
      : ts.map((t) => ({ key: String(t), label: rv.templates[t].name, t })),
  );
  const found = $derived(
    squares(rv, list, (a) => (grid === 'templates-cases' ? `${a[T]}|${rv.templates[a[T]].cases[a[C]]}` : grid === 'templates-inboxes' ? `${a[T]}|${a[B]}` : `${a[T]}|${a[C]}|${a[B]}`)),
  );
  const NONE: Square = { tone: 'none', n: 0, says: [] };

  function screenAt(row: Row, col: Col): At | null {
    if (grid === 'templates-cases') {
      const c = rv.templates[row.t].cases.indexOf(col.key);
      if (c < 0) return null;
      // Where there is something to see.
      const hit = list.flatMap((p) => (p.left?.length ? p.left : p.at)).find((a) => a[T] === row.t && a[C] === c);
      return { t: row.t, c, client: inbox || hit?.[B] || rv.inboxes[0].id };
    }
    if (grid === 'cases-inboxes') return { t: row.t, c: Number(row.key.split('|')[1]), client: col.key };
    const hit = list.flatMap((p) => (p.left?.length ? p.left : p.at)).find((a) => a[T] === row.t && a[B] === col.key);
    return { t: row.t, c: hit?.[C] ?? 0, client: col.key };
  }
  const SIGN: Partial<Record<Tone, string>> = { good: '✓', not: '✗', other: '!' };
  const SAYS: Record<Tone, string> = { special: 'To decide', every: 'To decide, in every case of it', plan: 'Will be fixed', good: 'Fixed', not: 'Not fixed here', other: 'Something else changed', none: 'Nothing to decide' };
  let room = $state(800);
  /** As wide as the page allows, within reason. */
  const size = $derived(prefs.square === 'fit' ? Math.round(Math.max(22, Math.min(rows.length > 9 ? 28 : 44, (room - 210) / Math.max(1, cols.length) - 3))) : { s: 20, m: 28, l: 42 }[prefs.square]);
  const pending = (row: Row, col: Col) => {
    const at = screenAt(row, col);
    return at ? rv.cells[`${at.t},${at.c}`] : undefined;
  };
  $effect(() => onused([...new Set([...found.values()].map((s) => s.tone))]));
</script>

<div class="px-5 py-4" bind:clientWidth={room}>
  <table class="border-separate" style="border-spacing:3px;--sq:{size}px">
    <thead>
      <tr>
        <th></th>
        {#each cols as col (col.key)}
          <th class="p-0 align-bottom font-normal"><div class="head" title={col.label}>{col.label}</div></th>
        {/each}
      </tr>
    </thead>
    <tbody>
      {#each rows as row (row.key)}
        {#if row.head}<tr><th class="pt-3 pb-1 text-left text-xs font-semibold text-fg" colspan={cols.length + 1}>{row.head}</th></tr>{/if}
        <tr>
          <th class="max-w-52 pr-3 text-left text-xs font-normal">
            {#if grid === 'cases-inboxes'}<span class="block truncate-1 text-fg-2">{row.label}</span>
            {:else}<button type="button" class="block max-w-full truncate-1 text-fg-2 hover:text-fg hover:underline" title="Only {row.label}" onclick={() => ontemplate(row.t)}>{row.label}{rv.approved.includes(row.t) ? ' ✓' : ''}</button>{/if}
          </th>
          {#each cols as col (col.key)}
            {const sq = $derived(found.get(`${row.key}|${col.key}`) ?? NONE)}
            {const at = $derived(screenAt(row, col))}
            {const cell = $derived(pending(row, col))}
            <td class="p-0">
              {#if at}
                <button
                  type="button"
                  class="sq"
                  data-tone={cell?.pending ? 'wait' : cell?.error ? 'not' : sq.tone}
                  aria-label="{row.label}, {col.label}: {SAYS[sq.tone]}{sq.n ? `, ${plural(sq.n, 'problem')}` : ''}"
                  title="{row.label} · {col.label}{'\n'}{cell?.error ?? (sq.says.slice(0, 5).join('\n') || SAYS.none)}{sq.says.length > 5 ? `\n+ ${sq.says.length - 5}` : ''}"
                  onclick={() => onopen(at)}>{cell?.pending ? '' : cell?.error ? '✗' : (SIGN[sq.tone] ?? (prefs.numbers && sq.n ? sq.n : ''))}</button>
              {/if}
            </td>
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .head {
    width: var(--sq);
    max-height: 130px;
    writing-mode: vertical-rl;
    transform: rotate(180deg);
    line-height: var(--sq);
    font-size: 12px;
    color: var(--mj-fg-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sq {
    background: color-mix(in srgb, var(--mj-fg) 6%, transparent);
    color: var(--mj-fg-3);
  }
  .sq {
    display: grid;
    place-items: center;
    width: var(--sq);
    height: var(--sq);
    padding: 0;
    border: 0;
    border-radius: 4px;
    font: 500 12px/1 var(--font-sans);
    cursor: pointer;
    transition: filter 120ms;
  }
  .sq:hover {
    filter: brightness(1.15);
  }
  [data-tone='special'],
  [data-tone='not'] {
    background: var(--mj-danger);
    color: var(--mj-bg);
  }
  [data-tone='every'] {
    background: color-mix(in srgb, var(--mj-danger) 42%, var(--mj-bg));
    color: var(--mj-fg);
  }
  [data-tone='plan'] {
    background: color-mix(in srgb, var(--mj-override) 26%, var(--mj-bg));
    color: var(--mj-override);
  }
  [data-tone='good'] {
    background: color-mix(in srgb, var(--mj-success) 26%, var(--mj-bg));
    color: var(--mj-success);
  }
  [data-tone='other'] {
    background: var(--mj-warn);
    color: var(--mj-bg);
  }
  [data-tone='wait'] {
    animation: wait 1.2s ease-in-out infinite alternate;
  }
  @keyframes wait {
    to {
      opacity: 0.35;
    }
  }
</style>
