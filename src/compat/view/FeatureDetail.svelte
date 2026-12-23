<!--
  One feature: verdict for your inboxes, what this email uses, support per
  client (fails red and struck through, partly amber with the catch under it,
  works quiet), notes and links.
-->
<script lang="ts">
  import type { CompatFeature, SupportCode, SupportEntry } from '../data';
  import { KEY_FAMILIES, alternativeFor, allSupport, caniemailUrl, compatData, familyName, noteText, platformName, tierInfo, verdict } from '../data';
  import type { IssueGroup } from '../diagnose';
  import { CODE_COLOR, CODE_LABEL, TIER_COLOR, TIER_MARK } from '../ui';
  import FamilyIcon from './FamilyIcon.svelte';
  import Mark from './Mark.svelte';
  import Rich from './Rich.svelte';
  import { CATEGORY_LABEL, bySupport } from './order';
  import type { Target } from '../data';

  type Props = { feature: CompatFeature; families: string[]; targets: Target[]; group?: IssueGroup };
  let { feature: f, families, targets, group }: Props = $props();

  const v = $derived(verdict(f, targets));
  const tier = $derived(tierInfo(v.tier));
  const type = $derived(f.category === 'others' ? 'Other' : CATEGORY_LABEL[f.category]);

  // Support by client: your inboxes in full, other clients with a problem, the rest folded.
  const byFam = $derived.by(() => {
    const m = new Map<string, SupportEntry[]>();
    allSupport(f).forEach((s) => m.set(s.family, [...(m.get(s.family) || []), s]));
    return m;
  });
  const chosen = $derived(new Set(families));
  const fams = $derived.by(() => {
    const rank = (fam: string) => (chosen.has(fam) ? KEY_FAMILIES.indexOf(fam) : 99);
    return Array.from(byFam.keys()).sort((a, b) => rank(a) - rank(b));
  });
  const mine = $derived(fams.filter((fam) => chosen.has(fam)));
  const others = $derived(fams.filter((fam) => !chosen.has(fam)));
  const hasProblem = (fam: string) => byFam.get(fam)!.some((s) => s.code === 'n' || s.code === 'a');
  const othersShown = $derived(others.filter(hasProblem));
  const othersFolded = $derived(others.filter((fam) => !hasProblem(fam)));
  const othersFailing = $derived(others.filter((fam) => byFam.get(fam)!.some((s) => s.code === 'n')).length);
  let unfold = $state(false);
  $effect(() => {
    void f.slug;
    unfold = false;
  });

  // Verdict · bar · counts, over every platform of your inboxes.
  const tested = $derived(mine.flatMap((fam) => byFam.get(fam)!).filter((s) => s.code !== 'u'));
  const tally = $derived.by(() => {
    const n = { y: 0, a: 0, n: 0, u: 0 };
    tested.forEach((s) => n[s.code]++);
    return n;
  });
  const alt = $derived(v.tier !== 'safe' && v.tier !== 'partial' ? alternativeFor(f.slug) : undefined);

  const familyRows = (list: string[]) =>
    list.map((fam) => {
      const entries = byFam.get(fam)!.slice().sort(bySupport);
      const notes: string[] = [];
      entries.forEach((s) => (s.code === 'n' || s.code === 'a') && s.notes.forEach((x) => !notes.includes(x) && notes.push(x)));
      return { fam, name: compatData()?.families[fam]?.name || familyName(fam), entries, notes: notes.filter((x) => f.notesByNum?.[x]) };
    });
  const mineRows = $derived(familyRows(mine));
  const otherRows = $derived(familyRows(unfold ? [...othersShown, ...othersFolded] : othersShown));
  /** Notes shown under a client stay out of the Notes list. */
  const inline = $derived(new Set([...mineRows, ...otherRows].flatMap((r) => r.notes)));
  const restNotes = $derived(
    Object.keys(f.notesByNum || {})
      .filter((x) => !inline.has(x))
      .sort((a, b) => +a - +b),
  );
  const links = $derived(Object.entries(f.links || {}).filter(([, href]) => /^https?:/.test(href)));

  const tip = (s: SupportEntry) =>
    `${CODE_LABEL[s.code]} · tested ${s.version}${s.was ? `\nBefore: ${CODE_LABEL[s.was.code].toLowerCase()} (${s.was.version})` : ''}${s.notes
      .map((x) => `\n${x}. ${f.notesByNum?.[x] || ''}`)
      .join('')}`;
  const catchy = (c: SupportCode) => c === 'n' || c === 'a';
  /** What the email uses, each once, with how often. */
  const evidence = $derived.by(() => {
    const seen = new Map<string, number>();
    group?.hits.forEach((h) => seen.set(h.hit.evidence, (seen.get(h.hit.evidence) ?? 0) + 1));
    return [...seen];
  });
</script>

{#snippet clients(rows: ReturnType<typeof familyRows>, other: boolean)}
  <div class="border-y border-line">
    {#each rows as r (r.fam)}
      <div class="grid grid-cols-[172px_minmax(0,1fr)] gap-x-6 gap-y-1 border-t border-line py-2.5 first:border-t-0 max-[760px]:grid-cols-1">
        <div class="flex min-w-0 items-center gap-2.5 self-start {other ? 'text-fg-2' : 'font-medium text-fg'}">
          <FamilyIcon family={r.fam} size={20} /><span class="truncate-1">{r.name}</span>
        </div>
        <div class="flex flex-wrap items-baseline gap-x-4 gap-y-0.5">
          {#each r.entries as s (s.platform)}
            <span class="plat is-{s.code}" title={tip(s)}>
              <Mark kind={s.code} size={12} class="self-center" />
              <span class="name">{platformName(s.platform)}</span>
              {#if catchy(s.code) && s.notes.length}<sup class="text-[10px] leading-none">{s.notes.join(',')}</sup>{/if}
            </span>
          {/each}
          {#each r.notes as x (x)}
            <span class="basis-full text-xs leading-4 text-fg-3"><span class="tabular">{x}</span> · <Rich text={noteText(f.notesByNum![x])} /></span>
          {/each}
        </div>
      </div>
    {/each}
  </div>
{/snippet}

<article class="max-w-[740px]">
  <h1 class="text-2xl font-semibold tracking-tight text-balance text-fg">{f.title}</h1>
  <p class="mt-0.5 text-fg-3">{type}{f.tested ? ` · tested ${f.tested.slice(0, 7)}` : ''}</p>
  {#if f.description}<p class="mt-2 max-w-[68ch] text-fg-2"><Rich text={f.description} /></p>{/if}

  {#if tested.length}
    <section class="mt-6" aria-label="Verdict for your inboxes">
      <div class="flex flex-wrap items-center gap-x-6 gap-y-2">
        <span class="inline-flex items-center gap-2 text-lg font-semibold" style:color={TIER_COLOR[v.tier]} title={tier.description}>
          <Mark kind={TIER_MARK[v.tier]} size={17} />{tier.label}
        </span>
        <span class="ml-auto flex items-center gap-3.5 text-xs text-fg-3 tabular">
          {#each ['n', 'a', 'y'] as const as c (c)}
            <span class="inline-flex items-center gap-1" style:color={CODE_COLOR[c]} title="{CODE_LABEL[c]} in {tally[c]} of {tested.length} platforms of your inboxes">
              <Mark kind={c} size={12} /><b class="font-semibold">{tally[c]}</b>
            </span>
          {/each}
          <span>of {tested.length}</span>
        </span>
      </div>
      <div class="mt-3 flex h-1.5 gap-0.5" aria-hidden="true">
        {#each tested.slice().sort(bySupport) as s, i (i)}
          <i class="flex-1 rounded-full" style:background={CODE_COLOR[s.code]} style:opacity={s.code === 'y' ? 0.45 : 1}></i>
        {/each}
      </div>
    </section>
  {/if}

  {#if alt}
    <dl class="mt-5 grid max-w-[76ch] grid-cols-[max-content_1fr] gap-x-4">
      <dt class="text-fg-3">Instead</dt>
      <dd class="text-fg"><Rich text={alt} /></dd>
    </dl>
  {/if}

  {#if group}
    <h2 class="sec">In this email ({group.hits.length})</h2>
    <div class="grid gap-1">
      {#each evidence.slice(0, 6) as [text, n] (text)}
        <code class="flex gap-3 rounded-md bg-code px-2.5 py-1.5 font-mono text-xs text-fg-2"><span class="truncate-1 min-w-0 flex-1">{text}</span>{#if n > 1}<span class="tabular text-fg-3">×{n}</span>{/if}</code>
      {/each}
    </div>
  {/if}

  {#if mineRows.length}
    <h2 class="sec">Your inboxes</h2>
    {@render clients(mineRows, false)}
  {/if}

  {#if others.length}
    <h2 class="sec">
      Other clients
      <small class="text-xs font-normal text-fg-3">{othersFailing ? `${othersFailing} of ${others.length} fail somewhere` : `${others.length} clients`}</small>
    </h2>
    {#if otherRows.length}{@render clients(otherRows, true)}{/if}
    {#if othersFolded.length && !unfold}
      <button type="button" class="mt-1.5 -ml-2 inline-flex h-7 items-center gap-1 rounded-md px-2 text-sm text-fg-2 hover:bg-hover hover:text-fg" onclick={() => (unfold = true)}>
        {othersFolded.length} more client{othersFolded.length === 1 ? '' : 's'}, all working
        <svg class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
      </button>
    {/if}
  {/if}

  {#if f.notes || restNotes.length}
    <h2 class="sec">Notes</h2>
    {#if f.notes}<p class="mb-2 max-w-[68ch] text-fg-2"><Rich text={f.notes} /></p>{/if}
    {#if restNotes.length}
      <ol class="max-w-[68ch] list-decimal pl-5 text-fg-2 marker:text-fg-3">
        {#each restNotes as x (x)}<li value={+x} class="mb-1.5"><Rich text={f.notesByNum![x]} /></li>{/each}
      </ol>
    {/if}
  {/if}

  <h2 class="sec">Links</h2>
  <ul class="grid list-none gap-1.5 pl-0">
    <li><a href={caniemailUrl(f.slug)} target="_blank" rel="noopener noreferrer">{f.title} on caniemail.com</a></li>
    {#each links as [label, href] (label)}<li><a {href} target="_blank" rel="noopener noreferrer">{label}</a></li>{/each}
  </ul>

  <p class="mt-10 text-xs text-fg-3">
    Data from <a class="text-inherit! underline underline-offset-2" href="https://www.caniemail.com" target="_blank" rel="noopener noreferrer">caniemail.com</a> by Rémi
    Parmentier and contributors, MIT licence.
  </p>
</article>

<style>
  .sec {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    margin: 32px 0 8px;
    font-size: 14px;
    font-weight: 600;
    color: var(--mj-fg);
  }
  .plat {
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
    white-space: nowrap;
    cursor: default;
  }
  .plat.is-y { color: var(--mj-fg-3); }
  .plat.is-y :global(svg) { color: var(--mj-success); opacity: 0.75; }
  .plat.is-a { color: var(--mj-warn); font-weight: 500; }
  .plat.is-n { color: var(--mj-danger); font-weight: 600; }
  .plat.is-n .name {
    text-decoration: line-through;
    text-decoration-thickness: 1.5px;
    text-decoration-color: color-mix(in srgb, var(--mj-danger) 60%, transparent);
  }
  .plat.is-u { color: var(--mj-fg-3); opacity: 0.7; }
</style>
