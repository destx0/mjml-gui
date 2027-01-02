<!--
  One problem, or one email, looked at closely: in one inbox or in all, before
  and after, with the X-ray. A click in the email is a comment.
-->
<script lang="ts">
  import { floatingLayerOpen } from '../src/ui/kit/layers';
  import { onDestroy, onMount, untrack } from 'svelte';
  import { menu } from '../src/workspace/ui/menu';
  import Button from '../src/ui/kit/Button.svelte';
  import Icon from '../src/ui/kit/Icon.svelte';
  import IconButton from '../src/ui/kit/IconButton.svelte';
  import Select from '../src/ui/kit/Select.svelte';
  import PaneSplitter from '../src/ui/kit/PaneSplitter.svelte';
  import TextInput from '../src/ui/kit/TextInput.svelte';
  import Changes from './Changes.svelte';
  import Compare from './Compare.svelte';
  import Decide from './Decide.svelte';
  import Screen from './Screen.svelte';
  import Side from './Side.svelte';
  import { B, C, type Mark, STAND, T, alsoChanged, inboxName, keyOf, marksFor, type NumberedMark, placesOf, plural, shownOn, marksOfShow, standOf, together } from './logic';
  import { draftKey, drafts, triedIn } from './drafts.svelte';
  import { MOST, type Pane, paneAt, paneMenu, panes } from './panes.svelte';
  import { home } from './home.svelte';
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
    ondone: (all?: boolean) => void;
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
  const words = $derived(prefs.xray && hasLabels(prefs) && !panes.list.length ? LABELS : 0);

  let inspecting = $state(false);

  /* ---------- something else beside it ---------- */

  onMount(() => panes.arrive());
  const besides = $derived(every || inspecting ? [] : panes.list.map((pane) => ({ pane, shows: paneAt(pane, rv, screen) })));
  const boxOf = (b: NonNullable<ReturnType<typeof paneAt>>) => b.rv.inboxes.find((x) => x.id === b.at.client)!;
  // Another review's emails as they are now: again when it has a new round, or is drawn.
  const wanted = $derived([...new Set(panes.list.map((p) => p.of).filter((id): id is string => !!id && id !== rv.id))].map((id) => `${id}|${home.of(id)?.round}|${home.of(id)?.drawing}`));
  $effect(() => {
    for (const w of wanted) panes.load(w.split('|')[0]).catch((err: Error) => onfail(err.message));
  });
  let plus = $state<HTMLElement | null>();
  const addPane = () => plus && menu(plus, paneMenu(rv, screen, null, (what) => panes.add(what)), { align: 'right' });
  const changePane = (at: HTMLElement, pane: Pane) => menu(at, paneMenu(rv, screen, pane, (what) => panes.change(pane.key, what)));
  const nameAt = (of: Review, at: At) => [of.templates[at.t].name, of.templates[at.t].cases[at.c], of.inboxes.find((b) => b.id === at.client)?.name].join(' · ');
  /** In a pane only what is different about it, most of all. */
  const nameOf = (of: Review, at: At) => {
    const own = [...(of !== rv || at.t !== screen.t ? [of.templates[at.t].name] : []), ...(of.templates[at.t].cases[at.c] !== rv.templates[screen.t].cases[screen.c] ? [of.templates[at.t].cases[at.c]] : []), ...(at.client !== screen.client ? [of.inboxes.find((b) => b.id === at.client)!.name] : [])];
    return own.join(' · ') || 'The same';
  };
  /** Two beside each other and the words too: where that gets too small, they take turns. */
  const how = $derived(!again ? 'after' : prefs.compare === 'side' && panes.list.length ? 'flick' : prefs.compare === 'side' && words && (room - 48 - words) / (inbox.width * 2) < 0.6 ? 'flick' : prefs.compare);

  /* ---------- the Inspector ---------- */

  type Kit = typeof import('./inspect');
  let kit = $state.raw<Kit>();
  let bench = $state.raw<InstanceType<Kit['Bench']>>();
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

  const stand = (client: string) => (p ? standOf(p, { ...screen, client }, problems) : 'same');
  const clipOf = (client: string) => rv.cells[`${screen.t},${screen.c}`]?.s?.[client];
  const hereIn = (at: At) => problems.filter((q) => q.state !== 'settled' && placesOf(q).some((a) => a[T] === at.t && a[C] === at.c && a[B] === at.client));
  const here = $derived(hereIn(screen));

  let draft = $state.raw<{ item: SceneItem | null; x: number; y: number; at: At } | null>(null);
  let said = $state(blank());
  // svelte-ignore state_referenced_locally
  let scope = $state<Scope>(prefs.scope === 'all' ? 'template' : prefs.scope);
  // svelte-ignore state_referenced_locally
  let sync = $state(prefs.sync);
  const pick = (at: At) => (item: SceneItem | null, x: number, y: number) => {
    if (desk.want) return desk.want(elementTag(at, rv.round, item, x, y));
    draft = { item, x, y, at };
  };
  /** Until something in it is clicked, what is written is about the whole email. */
  const target = $derived(draft ?? { item: null, x: 0, y: 0, at: { ...screen, client: every ? inbox.id : screen.client } });
  const about = (d: NonNullable<typeof draft>) => (d.item ? `${d.item.kind} ${d.item.name ? `“${d.item.name.slice(0, 60)}”` : ''}`.trim() : 'the email');
  async function comment() {
    const given = $state.snapshot(said);
    if (!given.text.trim() && !given.pictures.length) return;
    const { item, x, y, at } = target;
    const ok = await act('pin', { ...at, dark: prefs.dark && inbox.dark, x, y, ...given, scope, sync, ...(item ? { n: item.n, line: item.line, kind: item.kind, name: item.name.slice(0, 80), html_id: item.html_id, about: about(target) } : draft ? {} : { about: 'The whole email' }) });
    if (ok) ((draft = null), (said = blank()));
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
  desk.view = {
    get spots() {
      return !every && !inspecting && count > 1 ? { at: spot ?? (style ? 0 : null), of: count } : null;
    },
    spot: (by) => goSpot(by),
    get inspecting() {
      return inspecting;
    },
    get canInspect() {
      return canInspect;
    },
    inspect: () => void inspect(),
    compare: () => void (every ? onevery(false) : undefined, queueMicrotask(addPane)),
    get comparing() {
      return besides.length > 0;
    },
    get before() {
      return before;
    },
    set before(n) {
      chosen = n;
    },
  };
  onDestroy(() => (desk.view = null));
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
    if (e.defaultPrevented || floatingLayerOpen()) return;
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

  const marks = (at: At) => (scene: Scene, was: boolean): Mark[] => {
    const main = keyOf(at) === keyOf(screen);
    if (style && main && !every) {
      const items = was ? [] : (stylesOf(scene).find((s) => s.says === style)?.items ?? []);
      return items.map((i, k): Mark => ({ box: i.box, tone: 'plan', lit: k === (spot ?? 0) }));
    }
    const all = p ? [...marksFor(p, at, scene, was, standOf(p, at, problems))] : was ? [] : hereIn(at).slice(0, 20).flatMap((q) => marksFor(q, at, scene, false, standOf(q, at, problems)));
    const said = p ? shownOn(p, at, scene, was ? before : rv.round, lit) : [];
    if (said.length) all.splice(0, all.length, ...together(said, all, !!p?.verdict && !was));
    // Broken elsewhere by the same fixes: shown too, where it is.
    const other = p && !was ? alsoChanged(p, at, problems) : undefined;
    if (other && !p?.change) all.push(...marksFor(other, at, scene, false, 'changed'));
    if (draft && keyOf(draft.at) === keyOf(at) && !was && draft.item) all.unshift({ box: draft.item.box, tone: 'plan' });
    if (!was && desk.open && desk.shown) all.splice(0, all.length, ...marksOfShow(desk.shown.show, at, scene, rv.round, desk.shown.i));
    const tag = !was && desk.lit && desk.lit.t === at.t && desk.lit.c === at.c && desk.lit.client === at.client ? desk.lit : null;
    if (tag) {
      // In a newer version the same thing may be elsewhere.
      const now = tag.round === rv.round ? undefined : (scene.items.find((i) => i.name === tag.name && i.kind === tag.what) ?? scene.items.find((i) => i.html_id && i.html_id === tag.html_id));
      return [{ box: now?.box ?? tag.box, tone: 'plan', lit: true }, ...all.map((m) => ({ ...m, lit: false }))];
    }
    if (spot === null || was || every || !main) return all;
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
    if (besides.length) {
      const all = [inbox.width, ...besides.map((b) => (b.shows ? boxOf(b.shows).width : inbox.width))];
      return Math.max(0.35, Math.min(1, (inner - 44 - 16 * (all.length - 1)) / all.reduce((n, w) => n + w, 0)));
    }
    const two = how === 'side' ? 2 : 1;
    return Math.max(words ? 0.45 : 0.2, Math.min(1, (inner - 72 - words - 16 * (two - 1)) / (inbox.width * two)));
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
    <h2 class="line-clamp-2 font-semibold text-fg" title="{inboxName(rv, d.at.client)}{d.item?.line ? `, line ${d.item.line}` : ''}">{d.item ? about(d) : 'The whole email'}</h2>
    <div class={['mt-2 flex gap-2', beside ? 'flex-col' : 'flex-wrap items-center']}>
      <div class={beside ? 'w-full' : 'min-w-60 flex-1'}><Composer {rv} bind:draft={said} rows={beside ? 7 : 2} placeholder="What should change?" label="What should change?" focused={!!draft} onsend={comment} onescape={() => (draft = null)} /></div>
      <Select label="Where" class={beside ? 'w-full' : 'w-52'} value={scope} onchange={(v) => (scope = v)} options={[{ value: 'template', label: `Every case of ${rv.templates[d.at.t].name}` }, { value: 'all', label: `In all ${plural(rv.templates.length, 'template')}` }, { value: 'case', label: 'Only in this case' }]} />
      <label class="flex items-center gap-2 text-2xs whitespace-nowrap text-fg-2" title="Your agent makes the same change in templates that aren’t in this review"><input type="checkbox" class="accent-primary" bind:checked={sync} />Sync other templates</label>
      <div class={['flex gap-1.5', beside ? 'mt-0.5' : 'ml-auto']}>{#if draft}<Button class={beside ? 'flex-1' : ''} onclick={() => ((draft = null), (said = blank()))}>Cancel</Button>{/if}<Button class={beside ? 'flex-1' : ''} variant="primary" type="submit" disabled={!said.text.trim() && !said.pictures.length}>Add</Button></div>
    </div>
  </form>
{/snippet}

<!-- What else there is to say about the email shown. -->
{#snippet shown()}
  {#if prefs.xray}
    <section aria-label="X-ray">
      <div class="grid grid-cols-2 gap-x-3 gap-y-1.5 text-2xs text-fg-2" role="group" aria-label="The X-ray shows">{#each XRAY as [key, label, title] (key)}<label class="flex items-center gap-2" {title}><input type="checkbox" class="accent-primary" checked={prefs[key]} onchange={(e) => set({ [key]: e.currentTarget.checked })} />{label}</label>{/each}</div>
    </section>
  {/if}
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
  {#if !p && others.length}<section aria-label="Also on this screen">
      <h3 class="mb-1 text-2xs text-fg-3">Found here</h3>
      <ul class="m-0 -mx-2 list-none p-0">{#each others as q (q.id)}<li><button type="button" data-ds="row" class="block h-auto w-full px-2 py-1 text-left" onclick={() => onselect(q.id)}><span class="block truncate-1 text-fg-2" title={q.title}>{q.title}</span></button></li>{/each}</ul>
  </section>{/if}
{/snippet}

<div class="flex min-h-0 flex-1 max-[820px]:flex-col">
  <div class="flex min-h-0 min-w-0 flex-1 flex-col bg-canvas">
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
              <Screen id={rv.id} round={old && again ? before : rv.round} screen={{ ...screen, client: b.id }} inbox={b} height={cell?.[1]} dark={prefs.dark} {zoom} {prefs} xray={prefs.xray} marks={(s) => marks({ ...screen, client: b.id })(s, old && again)} brief bare reveal={i === 0} onpick={old && again ? undefined : pick({ ...screen, client: b.id })} onmark={p ? undefined : onselect} />
            </figure>
          {/each}
        {:else}
          {#key screen.client}
            <div class="contents">{#if besides.length}<div class="grid flex-none"><div class="mb-1 flex h-6 min-w-0 items-center text-2xs font-semibold text-fg" style="width:{inbox.width * zoom}px" title={nameAt(rv, screen)}><span class="truncate-1">{nameAt(rv, screen)}</span></div>{@render main()}</div>{:else}{@render main()}{/if}</div>
          {/key}
          {#each besides as { pane, shows } (pane.key)}
            {const b = $derived(shows ? boxOf(shows) : inbox)}
            <figure class="flex-none" style="width:{b.width * zoom}px">
              <figcaption class="mb-1 flex h-6 items-center gap-0.5">
                <button type="button" class="flex h-6 min-w-0 items-center gap-1 rounded-md px-1.5 -ml-1.5 text-2xs font-semibold text-fg hover:bg-hover" aria-haspopup="menu" title={shows ? `${nameAt(shows.rv, shows.at)}\nChoose what to compare with` : undefined} onclick={(e) => changePane(e.currentTarget, pane)}><span class="truncate-1">{shows ? nameOf(shows.rv, shows.at) : 'Loading'}</span><Icon name="chevron" size={11} class="flex-none" /></button>
                <span class="flex-1"></span><IconButton size="sm" icon="close" label="Take it away" onclick={() => panes.remove(pane.key)} />
              </figcaption>
              <!-- As high as “After” beside it: the emails begin on one line. -->
              {#if before >= 1}<div class="mb-1.5 h-5"></div>{/if}
              {#if shows}{#key keyOf(shows.at)}<Screen id={shows.rv.id} round={old && again && shows.rv === rv ? before : shows.rv.round} screen={shows.at} inbox={b} height={shows.rv.cells[`${shows.at.t},${shows.at.c}`]?.s?.[b.id]?.[1]} dark={prefs.dark} {zoom} {prefs} xray={prefs.xray} bare brief marks={shows.rv === rv ? (s) => marks(shows.at)(s, old && again) : undefined} onpick={shows.rv === rv && !(old && again) ? pick(shows.at) : undefined} />{/key}{/if}
            </figure>
          {/each}
          {#snippet main()}
            <Compare bare={besides.length > 0} named={besides.length > 0} id={rv.id} {before} after={rv.round} {how} {screen} {inbox} heights={[clipOf(inbox.id)?.[1], clipOf(inbox.id)?.[1]]} dark={prefs.dark} {zoom} {prefs} xray={prefs.xray} marks={marks({ ...screen, client: inbox.id })} {old} {onold} {onready} status={p && again ? tone(inbox.id) : undefined} reveal onpick={pick({ ...screen, client: inbox.id })} onmark={p ? undefined : onselect} />
          {/snippet}
          {#if besides.length < MOST}<IconButton bind:el={plus} icon="plus" label="Compare with another test case, inbox or template (C)" class="sticky top-3 flex-none border border-line bg-chrome" aria-haspopup="menu" onclick={addPane} />{/if}
        {/if}
      </div>
    </div>
    {#if inspecting}<!-- Its own sidebar has all of it. -->
    {:else if !beside && draft}{@render composer(draft)}
    {:else if !beside && p}{#key `${p.id}${p.state}`}<Decide {rv} {p} {screen} {prefs} {beside} {act} {ondone} {lit} {tried} {ontag} onat={(at) => (onscreen(at), onevery(false))} {set} {every} oninspect={canInspect ? () => inspect(true) : undefined} {onmark} />{/key}{/if}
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
    <Side fill>
      {#if beside && (draft || !p)}
        <div class="parts">{@render shown()}</div>
        {#key draft}{@render composer(target)}{/key}
      {:else if beside && p}
        {#key `${p.id}${p.state}`}<Decide {rv} {p} {screen} {prefs} {beside} {act} {ondone} {lit} {tried} {ontag} onat={(at) => (onscreen(at), onevery(false))} {set} {every} oninspect={canInspect ? () => inspect(true) : undefined} {onmark}>{@render shown()}</Decide>{/key}
      {:else}<div class="parts">{@render shown()}</div>{/if}
    </Side>
  {/if}
</div>
