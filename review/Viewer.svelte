<!--
  One problem, or one email, looked at closely: in one inbox or in all, before
  and after, with the X-ray. A click in the email is a comment.
-->
<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import Button from '../src/ui/kit/Button.svelte';
  import IconButton from '../src/ui/kit/IconButton.svelte';
  import Segmented from '../src/ui/kit/Segmented.svelte';
  import Select from '../src/ui/kit/Select.svelte';
  import Switch from '../src/ui/kit/Switch.svelte';
  import PaneSplitter from '../src/ui/kit/PaneSplitter.svelte';
  import TextInput from '../src/ui/kit/TextInput.svelte';
  import Changes from './Changes.svelte';
  import Compare from './Compare.svelte';
  import Decide from './Decide.svelte';
  import Row from './Row.svelte';
  import Screen from './Screen.svelte';
  import Side from './Side.svelte';
  import { B, C, type Mark, STAND, T, alsoChanged, inboxName, marksFor, type NumberedMark, placesOf, plural, shownOn, marksOfShow, standOf, together } from './logic';
  import { draftKey, drafts, triedIn } from './drafts.svelte';
  import { DEFAULTS, INSPECT_WIDTHS, type Prefs, XRAY } from './prefs';
  import Composer from './Composer.svelte';
  import { blank, desk, elementTag } from './desk.svelte';
  import Words from './Words.svelte';
  import { LABELS, hasLabels, stylesOf } from './xray';
  import type { At, Problem, Review, Scene, SceneItem, Scope, Tag } from './types';
  import { TONE, statusOf } from './words';

  type Props = {
    rv: Review;
    p: Problem | null;
    /** All that may be seen on this screen. */
    problems: Problem[];
    screen: At;
    onscreen: (at: At) => void;
    onselect: (id: string) => void;
    prefs: Prefs;
    set: (patch: Partial<Prefs>) => void;
    every: boolean;
    onevery: (on: boolean) => void;
    old: boolean;
    onold: (on: boolean) => void;
    act: (action: string, body: object) => Promise<boolean>;
    ondone: () => void;
    onfail: (text: string) => void;
    ontag: (g: Tag) => void;
  };
  let { rv, p, problems, screen, onscreen, onselect, prefs, set, every, onevery, old, onold, act, ondone, onfail, ontag }: Props = $props();

  const inbox = $derived(rv.inboxes.find((b) => b.id === screen.client) ?? rv.inboxes[0]);
  const again = $derived(rv.round > 1);
  /** Which version is "before": the last one, unless another is chosen. */
  let chosen = $state<number>();
  const before = $derived(chosen && chosen < rv.round ? chosen : rv.round - 1);
  let room = $state(900);
  /** What the X-ray's words need beside the email. */
  const words = $derived(prefs.xray && hasLabels(prefs) ? LABELS : 0);
  /** Two beside each other and the words too: where that gets too small, they take turns. */
  const how = $derived(!again ? 'after' : prefs.compare === 'side' && words && (room - 48 - words) / (inbox.width * 2) < 0.6 ? 'flick' : prefs.compare);

  /* ---------- the Inspector ---------- */

  type Kit = typeof import('./inspect');
  let kit = $state.raw<Kit>();
  let bench = $state.raw<InstanceType<Kit['Bench']>>();
  let inspecting = $state(false);
  let word = $state('');
  const key = $derived(draftKey(rv.id, rv.round, screen.t, p?.id));
  const tried = $derived(triedIn(key));
  const canInspect = $derived(screen.client !== 'outlook' && !rv.drawing && !rv.cells[`${screen.t},${screen.c}`]?.error);
  async function inspect(on = !inspecting) {
    if (!on) return void (inspecting = false);
    if (!canInspect) return onfail(screen.client === 'outlook' ? 'Classic Outlook is a picture only: choose another inbox to inspect.' : 'This email can’t be inspected right now.');
    draft = null;
    desk.open = false;
    onevery(false);
    onold(false);
    try {
      kit ??= await import('./inspect');
      bench ??= new kit.Bench(onfail);
      inspecting = true;
    } catch {
      onfail('The Inspector didn’t load. Reload the page and try again.');
    }
  }
  $effect(() => {
    if (!inspecting || !bench) return;
    if (!canInspect) return void (inspecting = false);
    const at = p && [...placesOf(p)].find((a) => a[T] === screen.t && a[C] === screen.c && a[B] === screen.client);
    const shows = { id: rv.id, round: rv.round, screen: { ...screen }, inbox, dark: prefs.dark, key, start: at?.[3] };
    untrack(() => bench!.show(shows));
  });
  $effect(() => {
    if (!inspecting) bench?.session.stop();
  });
  // One of them is beside the email; what was tried stays.
  $effect(() => {
    if (desk.open) inspecting = false;
  });
  onDestroy(() => bench?.dispose());
  /** The changes go where the problem goes, or are a comment of their own. */
  const asFix = $derived(!!p && ['new', 'check', 'queued'].includes(p.state));
  async function hand() {
    const edits = $state.snapshot(tried);
    if (!edits.length || !bench) return;
    let ok: boolean;
    if (p && asFix) ok = await act('decide', { id: p.id, decision: 'fix', note: word.trim() || p.note || '', scope: p.decision ? p.scope : prefs.scope, sync: p.decision ? p.sync : prefs.sync, from: { t: screen.t, c: screen.c }, edits });
    else {
      const it = await bench.item().catch(() => undefined);
      ok = await act('pin', { ...screen, dark: prefs.dark && inbox.dark, x: it?.box[0] ?? 0, y: it?.box[1] ?? 0, text: word, scope: prefs.scope === 'all' ? 'template' : prefs.scope, sync: prefs.sync, edits, ...(it ? { n: it.n, line: it.line, kind: it.kind, name: it.name.slice(0, 80), html_id: it.html_id } : {}) });
    }
    if (!ok) return;
    drafts.delete(key);
    word = '';
    inspecting = false;
    if (asFix) ondone();
  }

  /** Cases and inboxes this problem has: what the arrows go through. */
  const mine = $derived(p ? [...placesOf(p), ...(p.before ?? [])] : []);
  const caseList = $derived(p ? [...new Set(mine.filter((a) => a[T] === screen.t).map((a) => a[C]))].sort((a, b) => a - b) : rv.templates[screen.t].cases.map((_, i) => i));
  const step = (by: number) => {
    const list = caseList.length ? caseList : [screen.c];
    const at = list.indexOf(screen.c);
    onscreen({ ...screen, c: list[(at + by + list.length) % list.length] });
  };
  const mark = (has: boolean, label: string) => (p && mine.length && !has ? `${label} (not here)` : label);

  const stand = (client: string) => (p ? standOf(p, { ...screen, client }, problems) : 'same');
  const clipOf = (client: string) => rv.cells[`${screen.t},${screen.c}`]?.s?.[client];
  const here = $derived(problems.filter((q) => q.state !== 'settled' && placesOf(q).some((a) => a[T] === screen.t && a[C] === screen.c && a[B] === screen.client)));

  let draft = $state.raw<{ item: SceneItem | null; x: number; y: number; client: string } | null>(null);
  let said = $state(blank());
  // svelte-ignore state_referenced_locally
  let scope = $state<Scope>(prefs.scope === 'all' ? 'template' : prefs.scope);
  // svelte-ignore state_referenced_locally
  let sync = $state(prefs.sync);
  const pick = (client: string) => (item: SceneItem | null, x: number, y: number) => {
    if (desk.want) return desk.want(elementTag({ ...screen, client }, rv.round, item, x, y));
    draft = { item, x, y, client };
    said = blank();
  };
  const about = (d: NonNullable<typeof draft>) => (d.item ? `${d.item.kind} ${d.item.name ? `“${d.item.name.slice(0, 60)}”` : ''}`.trim() : 'the email');
  async function comment() {
    const given = $state.snapshot(said);
    if (!draft || (!given.text.trim() && !given.pictures.length)) return;
    const { item, x, y, client } = draft;
    const ok = await act('pin', { ...screen, client, dark: prefs.dark && inbox.dark, x, y, ...given, scope, sync, ...(item ? { n: item.n, line: item.line, kind: item.kind, name: item.name.slice(0, 80), html_id: item.html_id, about: about(draft) } : {}) });
    if (ok) draft = null;
  }
  $effect(() => {
    void [screen.t, screen.c, p?.id];
    draft = null;
  });
  /** Of what the agent points at, the one that was clicked. */
  let lit = $state<number | null>(null);
  // Its words stand beside an email: one at a time then.
  const xray = $derived(prefs.xray);
  $effect(() => {
    if (xray && hasLabels(untrack(() => prefs))) untrack(() => every && onevery(false));
  });
  const pid = $derived(p?.id);
  $effect(() => {
    void pid;
    lit = null;
    style = null;
  });
  /** What is on the one screen shown, and which of its marks was gone to. */
  let scene = $state.raw<Scene>();
  let count = $state(0);
  let spot = $state<number | null>(null);
  $effect(() => {
    void [pid, screen.t, screen.c, screen.client, style, every];
    spot = null;
  });
  $effect(() => {
    if (!prefs.xray) style = null;
  });
  const onready = (s: Scene, n: number) => {
    scene = s;
    count = n;
  };
  const goSpot = (by: number) => {
    if (every || count < 2) return;
    lit = null;
    spot = spot === null ? (by > 0 ? (style ? 1 : 0) : count - 1) : (spot + by + count) % count;
  };
  /** A look of text, chosen in the sidebar: where it is used is marked instead. */
  let style = $state<string | null>(null);
  const styles = $derived(prefs.xray && prefs.side && !every && scene ? stylesOf(scene) : []);
  let allStyles = $state(false);
  const onkeydown = (e: KeyboardEvent) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyI') return e.preventDefault(), void inspect();
    if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input:not([type=checkbox]), textarea, [role="listbox"], [data-slot="select-trigger"]')) return;
    e.preventDefault();
    goSpot(e.shiftKey ? -1 : 1);
  };
  const onmark = (m: NumberedMark) => {
    lit = m.i;
    spot = null;
    style = null;
    onold(false);
    if (every || m.area || m.at.t !== screen.t || m.at.c !== screen.c) onscreen(m.at);
    onevery(false);
  };

  const marks = (client: string) => (scene: Scene, was: boolean): Mark[] => {
    const at = { ...screen, client };
    if (style && !every) {
      const items = was ? [] : (stylesOf(scene).find((s) => s.says === style)?.items ?? []);
      return items.map((i, k): Mark => ({ box: i.box, tone: 'plan', lit: k === (spot ?? 0) }));
    }
    const all = p ? [...marksFor(p, at, scene, was, standOf(p, at, problems))] : was ? [] : here.slice(0, 20).flatMap((q) => marksFor(q, at, scene, false, standOf(q, at, problems)));
    const said = p ? shownOn(p, at, scene, was ? before : rv.round, lit) : [];
    if (said.length) all.splice(0, all.length, ...together(said, all, !!p?.verdict && !was));
    // Broken elsewhere by the same fixes: shown too, where it is.
    const other = p && !was ? alsoChanged(p, at, problems) : undefined;
    if (other && !p?.change) all.push(...marksFor(other, at, scene, false, 'changed'));
    if (draft && draft.client === client && !was && draft.item) all.unshift({ box: draft.item.box, tone: 'plan' });
    if (!was && desk.open && desk.shown) all.splice(0, all.length, ...marksOfShow(desk.shown.show, at, scene, rv.round, desk.shown.i));
    const tag = !was && desk.lit && desk.lit.t === at.t && desk.lit.c === at.c && desk.lit.client === client ? desk.lit : null;
    if (tag) {
      // In a newer version the same thing may be elsewhere.
      const now = tag.round === rv.round ? undefined : (scene.items.find((i) => i.name === tag.name && i.kind === tag.what) ?? scene.items.find((i) => i.html_id && i.html_id === tag.html_id));
      return [{ box: now?.box ?? tag.box, tone: 'plan', lit: true }, ...all.map((m) => ({ ...m, lit: false }))];
    }
    if (spot === null || was || every) return all;
    const list = [...all].sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]);
    return list.map((m, i) => ({ ...m, lit: i === spot }));
  };

  const boxes = $derived(every ? rv.inboxes : [inbox]);
  const zoom = $derived.by(() => {
    if (prefs.zoom !== 'fit') return Number(prefs.zoom) / 100;
    const inner = room - 32;
    if (every) {
      // As large as it can be with all of them in two rows.
      for (let z = 0.62; z > 0.28; z -= 0.01) {
        let [rows, x] = [1, 0];
        for (const b of boxes) {
          const w = Math.ceil(b.width * z);
          if (x && x + 16 + w > inner) [rows, x] = [rows + 1, w];
          else x += (x && 16) + w;
        }
        if (rows <= 2 && x <= inner) return z;
      }
      return 0.28;
    }
    if (inspecting) return Math.max(0.2, Math.min(1, inner / inbox.width));
    const two = how === 'side' ? 2 : 1;
    return Math.max(words ? 0.45 : 0.2, Math.min(1, (inner - words - 16 * (two - 1)) / (inbox.width * two)));
  });
  /** Larger or smaller (the X-ray's words take room): what was in the middle stays there. */
  let scroller = $state<HTMLElement>();
  let top = 0;
  let was = 0;
  $effect(() => {
    const now = zoom;
    if (was && was !== now && scroller && !untrack(() => every)) {
      const half = scroller.clientHeight / 2;
      scroller.scrollTop = ((top + half) * now) / was - half;
    }
    was = now;
  });
  /** The sidebar has the deciding too, unless that is wanted below (or there is no sidebar). */
  const beside = $derived(prefs.side && prefs.decide === 'beside');
  const others = $derived(here.filter((q) => q !== p && ['is', 'not', 'changed', 'queued', 'agent'].includes(standOf(q, screen))));
  const tone = (client: string) => {
    const s = STAND[stand(client)];
    return { text: `${s.sign} ${s.text}`.trim(), class: TONE[s.tone] };
  };
</script>

<svelte:window {onkeydown} />

{#snippet composer(d: NonNullable<typeof draft>)}
  <form class={['flex-none text-xs', !beside && 'border-t border-line bg-chrome px-3 py-2']} onsubmit={(e) => (e.preventDefault(), comment())}>
    <h2 class="line-clamp-2 font-semibold text-fg" title="{inboxName(rv, d.client)}{d.item?.line ? `, line ${d.item.line}` : ''}">{about(d)}</h2>
    <div class={['mt-2 flex gap-2', beside ? 'flex-col' : 'flex-wrap items-center']}>
      <div class={beside ? 'w-full' : 'min-w-60 flex-1'}><Composer {rv} bind:draft={said} rows={beside ? 3 : 1} placeholder="What should change?" label="What should change?" focused onsend={comment} onescape={() => (draft = null)} /></div>
      <Select label="Where" class={beside ? 'w-full' : 'w-52'} value={scope} onchange={(v) => (scope = v)} options={[{ value: 'template', label: `Every case of ${rv.templates[screen.t].name}` }, { value: 'all', label: `In all ${plural(rv.templates.length, 'template')}` }, { value: 'case', label: 'Only in this case' }]} />
      <label class="flex items-center gap-2 text-2xs whitespace-nowrap text-fg-2" title="Your agent makes the same change in templates that aren’t in this review"><input type="checkbox" class="accent-primary" bind:checked={sync} />Sync other templates</label>
      <div class={['flex gap-1.5', beside ? 'mt-0.5' : 'ml-auto']}><Button class={beside ? 'flex-1' : ''} onclick={() => (draft = null)}>Cancel</Button><Button class={beside ? 'flex-1' : ''} variant="primary" type="submit" disabled={!said.text.trim() && !said.pictures.length}>Add</Button></div>
    </div>
  </form>
{/snippet}

{#snippet templates(cls: string)}<Select label="Template" class={cls} value={String(screen.t)} options={rv.templates.map((t, i) => ({ value: String(i), label: mark(mine.some((a) => a[T] === i), t.name) }))} onchange={(v) => onscreen({ ...screen, t: Number(v), c: Math.min(screen.c, rv.templates[Number(v)].cases.length - 1) })} />{/snippet}
{#snippet inboxes(cls: string)}<Select label="Inbox" class={cls} value={every ? '' : screen.client} options={[{ value: '', label: `All ${rv.inboxes.length} inboxes` }, ...rv.inboxes.map((b) => ({ value: b.id, label: mark(mine.some((a) => a[B] === b.id), b.name) }))]} onchange={(v) => (v ? (onscreen({ ...screen, client: v }), onevery(false)) : onevery(true))} />{/snippet}
{#snippet versions(cls: string)}
  {#if every}<Segmented size="sm" label="Version" value={old ? 'old' : 'new'} options={[{ value: 'old', label: 'Before' }, { value: 'new', label: 'After' }]} onchange={(v) => onold(v === 'old')} />
  {:else}<Select label="Before and after" class={cls} value={prefs.compare} options={[{ value: 'side', label: 'Side by side' }, { value: 'slider', label: 'Slider' }, { value: 'flick', label: 'Flick (B)' }, { value: 'after', label: 'Only after' }]} onchange={(v) => set({ compare: v })} />{/if}
{/snippet}
{#snippet zooms(cls: string)}<Select label="Size" class={cls} value={prefs.zoom} options={[{ value: 'fit', label: 'Fit' }, { value: '50', label: '50%' }, { value: '75', label: '75%' }, { value: '100', label: '100%' }]} onchange={(v) => set({ zoom: v })} />{/snippet}

<div class="flex min-h-0 flex-1 max-[820px]:flex-col">
  <div class="flex min-h-0 min-w-0 flex-1 flex-col bg-canvas">
    <div class="flex flex-none flex-wrap items-center gap-1.5 px-3 pt-2">
      <IconButton size="sm" icon="arrowLeft" label="Case before (←)" disabled={caseList.length < 2} onclick={() => step(-1)} />
      <Select label="Test case" class="max-w-48" value={String(screen.c)} options={rv.templates[screen.t].cases.map((c, i) => ({ value: String(i), label: mark(caseList.includes(i), c) }))} onchange={(v) => onscreen({ ...screen, c: Number(v) })} />
      <IconButton size="sm" icon="arrowRight" label="Next case (→)" disabled={caseList.length < 2} onclick={() => step(1)} />
      {#if !every && !inspecting && count > 1}
        <span class="ml-1 flex items-center text-2xs text-fg-3 tabular-nums"><IconButton size="sm" icon="chevronUp" label="Spot before in this email (Shift+N)" onclick={() => goSpot(-1)} />{spot === null ? (style ? `1 of ${count}` : `${count} spots`) : `${spot + 1} of ${count}`}<IconButton size="sm" icon="chevron" label="Next spot in this email (N)" onclick={() => goSpot(1)} /></span>
      {/if}
      {#if !prefs.side}
        {#if rv.templates.length > 1}{@render templates('max-w-44')}{/if}
        {#if rv.inboxes.length > 1}{@render inboxes('max-w-44')}{/if}
        {#if again}{@render versions('')}{/if}
        <span class="flex-1"></span>
        <IconButton size="sm" icon="inspect" label="Inspector (Alt+I)" aria-pressed={inspecting} onclick={() => inspect()} />
        <IconButton size="sm" icon="ruler" label="X-ray (X)" aria-pressed={prefs.xray} onclick={() => set({ xray: !prefs.xray })} />
        <IconButton size="sm" icon={prefs.dark ? 'moon' : 'sun'} label="Dark mode (D)" aria-pressed={prefs.dark} onclick={() => set({ dark: !prefs.dark })} />
        {@render zooms('w-18')}
      {/if}
    </div>
    <div class="min-h-0 min-w-0 flex-1 overflow-auto" data-scroll bind:this={scroller} onscroll={(e) => (top = e.currentTarget.scrollTop)} bind:clientWidth={room}>
      <div class={['flex w-max min-w-full items-start gap-4 px-4 py-3', every ? 'max-w-full flex-wrap' : 'justify-center']}>
        {#if inspecting && bench && kit}
          <kit.Live {bench} width={inbox.width} height={clipOf(inbox.id)?.[1]} {zoom} />
        {:else if every}
          {#each boxes as b, i (b.id)}
            {const cell = $derived(clipOf(b.id))}
            <figure>
              <figcaption class="mb-1.5 max-w-full text-2xs" style="width:{b.width * zoom}px">
                <button type="button" class="block max-w-full truncate-1 text-fg-2 hover:text-fg hover:underline" title="Only {b.name}, {b.width} px{cell?.[2] ? `, ${Math.round(cell[2] / 1024)} of 102 KB` : ''}{b.dark || !prefs.dark ? '' : '. It has no dark mode.'}" onclick={() => (onscreen({ ...screen, client: b.id }), onevery(false))}>{b.name}</button>
                {#if p}<span class={['block truncate-1', tone(b.id).class]}>{tone(b.id).text}</span>{/if}
              </figcaption>
              <Screen id={rv.id} round={old && again ? before : rv.round} screen={{ ...screen, client: b.id }} inbox={b} height={cell?.[1]} dark={prefs.dark} {zoom} {prefs} xray={prefs.xray} marks={(s) => marks(b.id)(s, old && again)} brief bare reveal={i === 0} onpick={old && again ? undefined : pick(b.id)} onmark={p ? undefined : onselect} />
            </figure>
          {/each}
        {:else}
          {#key screen.client}
            <Compare id={rv.id} {before} after={rv.round} {how} {screen} {inbox} heights={[clipOf(inbox.id)?.[1], clipOf(inbox.id)?.[1]]} dark={prefs.dark} {zoom} {prefs} xray={prefs.xray} marks={marks(inbox.id)} {old} {onold} {onready} status={p && again ? tone(inbox.id) : undefined} reveal onpick={pick(inbox.id)} onmark={p ? undefined : onselect} />
          {/key}
        {/if}
      </div>
    </div>
    {#if inspecting}<!-- Its own sidebar has all of it. -->
    {:else if !beside && draft}{@render composer(draft)}
    {:else if !beside && p}{#key `${p.id}${p.state}`}<Decide {rv} {p} {screen} {prefs} {beside} {act} {ondone} {lit} {tried} {ontag} oninspect={canInspect ? () => inspect(true) : undefined} {onmark} />{/key}{/if}
  </div>

  {#if inspecting && bench && kit}
    <div class="contents max-[820px]:hidden"><PaneSplitter label="Inspector width" right value={prefs.inspectWidth} range={INSPECT_WIDTHS} onmove={(from, by) => set({ inspectWidth: Math.round(Math.min(INSPECT_WIDTHS[1], Math.max(INSPECT_WIDTHS[0], from + by))) })} ondone={(reset) => reset && set({ inspectWidth: DEFAULTS.inspectWidth })} /></div>
    <Side width={prefs.inspectWidth} fill>
      <header class="flex items-start gap-2 py-2!">
        <div class="min-w-0 flex-1">
          {#if p}<h2 class="line-clamp-2 font-semibold text-fg" style="font-size:15px;line-height:20px" title={[p.title, p.detail].filter(Boolean).join('\n')}>{p.title}</h2>
          {:else}<h2 class="text-base leading-snug font-semibold text-fg">Inspector</h2>{/if}
        </div>
        <IconButton size="sm" icon="close" label="Close the Inspector (Alt+I)" onclick={() => inspect(false)} />
      </header>
      <div class="min-h-0 flex-1! p-0!"><kit.Panel s={bench.session} /></div>
      {#if tried.length}
        <footer class="py-2!">
          <div class="max-h-28 overflow-y-auto"><Changes edits={tried} /></div>
          <TextInput class="mt-2 w-full" bind:value={word} placeholder="Add a note" aria-label="A word with these changes" onkeydown={(e: KeyboardEvent) => e.key === 'Enter' && !e.isComposing && hand()} />
          <div class="mt-2 flex gap-1.5"><Button class="flex-1" title="The email as it was" onclick={() => bench?.reset()}>Start over</Button><Button class="flex-1" variant="primary" title="Goes with what you send to your agent" onclick={hand}>{asFix ? 'Fix like this' : 'Add'}</Button></div>
        </footer>
      {/if}
    </Side>
  {:else if prefs.side}
    <Side>
      {#if beside && draft}{@render composer(draft)}
      {:else if beside && p}{#key `${p.id}${p.state}`}<Decide {rv} {p} {screen} {prefs} {beside} {act} {ondone} {lit} {tried} {ontag} oninspect={canInspect ? () => inspect(true) : undefined} {onmark} />{/key}{/if}
      <section aria-label="Shown">
        {#if rv.templates.length > 1}<Row label="Template">{@render templates('w-full')}</Row>{/if}
        {#if rv.inboxes.length > 1}<Row label="Inbox">{@render inboxes('w-full')}</Row>{/if}
        {#if again}<Row label={every ? 'Version' : 'Compare'}>{@render versions('w-full')}</Row>{/if}
        {#if rv.round > 2}<Row label="Before is"><Select label="Before is" class="w-full" value={String(before)} options={rv.rounds.slice(0, -1).map((_, i) => ({ value: String(i + 1), label: i ? `Round ${i + 1}` : 'The first version' }))} onchange={(v) => (chosen = Number(v))} /></Row>{/if}
        <Row label="Size">{@render zooms('w-full')}</Row>
        {#if !p && canInspect}<Row label="Inspector" title="Every element with its styles, to try changes on (Alt+I)"><Button size="sm" icon="inspect" onclick={() => inspect(true)}>{tried.length ? plural(tried.length, 'change') : 'Open'}</Button></Row>{/if}
        <Row label="X-ray" title="Distances, outlines and properties (X)"><Switch label="X-ray" checked={prefs.xray} onchange={(on) => set({ xray: on })} /></Row>
        {#if prefs.xray}
          <div class="mb-1.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-2xs text-fg-2" role="group" aria-label="The X-ray shows">{#each XRAY as [key, label, title] (key)}<label class="flex items-center gap-2" {title}><input type="checkbox" class="accent-primary" checked={prefs[key]} onchange={(e) => set({ [key]: e.currentTarget.checked })} />{label}</label>{/each}</div>
        {/if}
        <Row label="Dark mode" title="D"><Switch label="Dark mode" checked={prefs.dark} onchange={(on) => set({ dark: on })} /></Row>
      </section>
      {#if styles.length}
        <section aria-label="Text styles">
          <h3 class="mb-1 text-2xs text-fg-3" title="Every look text and buttons have in this email. One that is there once or twice is often a slip.">{plural(styles.length, 'text style')}</h3>
          <ul class="m-0 -mx-2 list-none p-0">
            {#each allStyles || styles.length < 10 ? styles : [...styles.slice(0, 4), ...styles.slice(-4)] as s (s.says)}
              <li><button type="button" data-ds="row" aria-pressed={style === s.says} aria-current={style === s.says ? 'true' : undefined} title={style === s.says ? 'Stop marking it' : 'Mark where it is used'} class="flex h-auto w-full items-start gap-2 px-2 py-1 text-left text-2xs text-fg-2" onclick={() => (style = style === s.says ? null : s.says)}><span class="min-w-0 flex-1 overflow-hidden">{#each s.lines as line, k (k)}<Words {line} />{/each}</span><span class="text-fg-3 tabular-nums">×{s.items.length}</span></button></li>
            {/each}
          </ul>
          {#if styles.length > 9}<button type="button" class="mt-1 text-2xs text-fg-3 hover:text-fg hover:underline" onclick={() => (allStyles = !allStyles)}>{allStyles ? 'Fewer' : `${styles.length - 8} more`}</button>{/if}
        </section>
      {/if}
      {#if others.length}<section aria-label="Also on this screen">
          <h3 class="mb-1 text-2xs text-fg-3">{p ? 'Also here' : 'Found here'}</h3>
          <ul class="m-0 -mx-2 list-none p-0">{#each others as q (q.id)}<li><button type="button" data-ds="row" class="block h-auto w-full px-2 py-1 text-left" onclick={() => onselect(q.id)}><span class="block truncate-1 text-fg-2" title={q.title}>{q.title}</span></button></li>{/each}</ul>
      </section>{/if}
    </Side>
  {/if}
</div>
