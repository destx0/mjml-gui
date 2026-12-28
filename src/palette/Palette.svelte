<!--
  The command palette (Ctrl+P, Ctrl+Shift+P, F1): one field over the page.
  Its first letter picks what is looked through ("" files, ">" commands,
  "@" sections, ":" line, "#" classes, "%" text, "?" help). Rows with choices
  open a second list; on/off rows flip in place.

  The field keeps the focus; the list is a listbox it points into
  (aria-activedescendant). Keys come from the controller (index.ts), which
  hears them before the page does.
-->
<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { type PaletteItem, type PaletteMode, type PaletteStep, activePlaces, availableCommands } from '../core/palette';
  import { plural } from '../core/dom';
  import Icon from '../ui/kit/Icon.svelte';
  import { fromStore } from '../ui/kit/store';
  import { appPreferences, onPref } from '../settings/preferences';
  import { spacingLevel } from '../ui/spacing';
  import PaletteRow from './PaletteRow.svelte';
  import { onKeys } from './keys';
  import { chordText, keysFor } from './keys';
  import { commandInfo } from './catalog';
  import { calculate, isSum } from './calculator';
  import { teachChord } from './teach';
  import { favouriteIds, isFavourite, lastSearch, moveFavourite, recentIds, toggleFavourite, rememberSearch, rememberUse } from './recents';
  import { MODES, type Row, commandRows, fileRows, plainRows, splitLine, splitMode } from './results';

  type Props = {
    text?: string;
    step?: PaletteItem;
    /** Files known from last time, shown while they are read again. */
    known: Record<string, PaletteItem[]>;
    onclose: (restoreFocus: boolean) => void;
    /** Changes the shortcut of a command (Alt+Enter). */
    onshortcut: (item: PaletteItem) => void;
  };
  let { text: startText = '', step: startStep, known, onclose, onshortcut }: Props = $props();

  const PAGE = 80;
  const prefs = fromStore(appPreferences.get, (fn) => onPref(['palettePlace', 'paletteWidth', 'paletteRows', 'paletteDense', 'paletteHints', 'paletteRecent', 'paletteThemePreview'], fn));
  const p = $derived(prefs.current);

  interface Level {
    step: PaletteStep;
    /** What was typed before it opened. */
    text: string;
    at: number;
    /** A choice was made: nothing to put back. */
    done: boolean;
  }

  let text = $state(untrack(() => startText));
  let levels = $state.raw<Level[]>([]);
  let index = $state(0);
  let limit = $state(PAGE);
  /** Bumped to read values again (a toggle flipped, files arrived). */
  let beat = $state(0);
  let busy = $state(false);
  let field = $state<HTMLInputElement>();
  let list = $state<HTMLElement>();
  let closed = false;
  /** The list was moved through or typed in since it opened: only then is a choice tried on. */
  let touched = $state(false);

  const level = $derived(levels[levels.length - 1]);
  const split = $derived(level ? { mode: '' as PaletteMode, query: text } : splitMode(text));
  const mode = $derived(split.mode);
  const query = $derived(split.query);
  const modeInfo = $derived(MODES.find((m) => m.mode === mode)!);

  /* ---------------- what there is ---------------- */
  // Read once per opening (and again on a beat): the page doesn't change under an open palette.
  const commands = $derived.by(() => (void beat, untrack(availableCommands)));
  const places = $derived.by(() => (void beat, untrack(activePlaces)));

  let pool = $state.raw<Record<string, PaletteItem[]>>(untrack(() => ({ ...known })));
  const asked = new Set<string>();
  /** Files, sections and classes come from every place that has them, as they answer. */
  function gather(kind: 'files' | 'symbols' | 'classes') {
    if (asked.has(kind)) return;
    asked.add(kind);
    for (const place of untrack(() => places)) {
      const fn = place[kind];
      if (!fn) continue;
      const key = `${kind}:${place.id}`;
      const put = (items: PaletteItem[]) => {
        if (closed) return;
        pool = { ...pool, [key]: items };
        if (kind === 'files') known[key] = items;
      };
      try {
        const got = fn();
        if (Array.isArray(got)) put(got);
        else got.then(put, () => put([]));
      } catch (err) {
        console.error('[mahMail] palette', key, err);
        put([]);
      }
    }
  }
  $effect(() => {
    if (level) return;
    if (mode === '') gather('files');
    if (mode === '@') gather('symbols');
    if (mode === '#') gather('classes');
  });
  const from = (kind: string) => places.reduce<PaletteItem[]>((all, pl) => all.concat(pool[`${kind}:${pl.id}`] || []), []);
  const waiting = (kind: 'files' | 'symbols' | 'classes') => places.some((pl) => pl[kind] && !pool[`${kind}:${pl.id}`]);

  const choiceCache = new Map<string, PaletteItem[] | null>();
  const choices = (c: PaletteItem) => {
    let got = choiceCache.get(c.id);
    if (got === undefined) {
      let items: PaletteItem[] | Promise<PaletteItem[]> | null = null;
      try {
        items = c.step?.().items('') ?? null;
      } catch {
        items = null;
      }
      got = Array.isArray(items) ? items : null;
      choiceCache.set(c.id, got);
    }
    return got;
  };

  /* ---------------- choices and text come from outside, maybe late ---------------- */
  let outside = $state.raw<{ key: string; items: PaletteItem[] }>({ key: '', items: [] });
  let seq = 0;
  $effect(() => {
    const lv = level;
    const q = query;
    void beat;
    const mine = ++seq;
    const alive = () => !closed && mine === seq;
    const take = (items: PaletteItem[]) => {
      if (!alive()) return;
      busy = false;
      outside = { key: lv ? 'step' : 'text', items };
    };
    if (lv) {
      const got = untrack(() => lv.step.items(lv.step.filtered ? q : ''));
      if (Array.isArray(got)) take(got);
      else {
        busy = true;
        got.then(take, () => take([]));
      }
      return;
    }
    busy = false;
    if (mode !== '%') return;
    if (q.trim().length < 2) return take([]);
    busy = true;
    const t = setTimeout(async () => {
      const lists = await Promise.all(untrack(() => places).map((pl) => pl.text?.(q.trim(), alive).catch(() => []) ?? []));
      take(lists.flat());
    }, 160);
    return () => clearTimeout(t);
  });

  /* ---------------- rows ---------------- */
  const helpRows = (): Row[] =>
    MODES.filter((m) => m.mode !== '?').map((m) => {
      const id = { '': 'palette.files', '>': 'palette.commands', '@': 'palette.symbols', ':': 'palette.line', '#': 'palette.classes', '%': 'palette.text' }[m.mode as string]!;
      return {
        marks: [],
        item: { id, title: commandInfo(id)!.title, detail: m.mode ? `starts with ${m.mode}` : 'just type', icon: commandInfo(id)!.icon, keys: commandInfo(id)!.keys, keep: true, run: () => type(m.mode) },
      };
    });
  const lineRows = (): Row[] => {
    const line = places.find((pl) => pl.line)?.line;
    if (!line) return [];
    const n = Number(query);
    const count = line.count();
    if (!query.trim()) return [{ marks: [], item: { id: 'line', title: `Line ${line.now()} of ${count}`, detail: 'Type a number', icon: 'code' } }];
    if (!Number.isFinite(n)) return [];
    // -1 is the last line, as in most editors.
    const to = Math.max(1, Math.min(count, n < 0 ? count + 1 + n : n));
    return [{ marks: [], item: { id: 'line', title: `Go to line ${to}`, detail: `of ${count}`, icon: 'code', run: () => line.go(to) } }];
  };
  const recent = $derived.by(() => (void beat, untrack(recentIds)));
  const favs = $derived.by(() => (void beat, untrack(favouriteIds)));
  const sumOf = $derived(!level && (mode === '' || mode === '>') ? calculate(query) : null);
  const rows = $derived.by((): Row[] => {
    if (!sumOf) return found;
    const row: Row = { item: sumOf.item, marks: [] };
    return sumOf.certain ? [row, ...found] : [...found, { ...row, heading: 'Calculator' }];
  });
  const found = $derived.by((): Row[] => {
    if (level) return outside.key === 'step' ? plainRows(level.step.filtered ? '' : query, outside.items, level.step.filtered) : [];
    if (mode === '>') return commandRows(query, { commands, recent: query ? recent : recent.filter((id) => commands.some((c) => c.id === id)).slice(0, p.paletteRecent), favs, choices });
    if (mode === '@') return plainRows(query, from('symbols'));
    if (mode === '#') return plainRows(query, from('classes'));
    if (mode === '%') return outside.key === 'text' && query.trim().length > 1 ? plainRows('', outside.items, true) : [];
    if (mode === ':') return lineRows();
    if (mode === '?') return helpRows();
    const files = from('files');
    const known = new Set(files.map((f) => f.id));
    return fileRows(query, { files, here: files[0]?.group || '', commands, recent: query ? recent : recent.filter((id) => known.has(id)).slice(0, p.paletteRecent), favs, choices });
  });
  const shown = $derived(rows.slice(0, limit));
  const current = $derived(rows[Math.min(index, rows.length - 1)] as Row | undefined);

  const placeholder = $derived.by(() => {
    if (level) return level.step.placeholder || `Choose: ${level.step.title.toLowerCase()}`;
    if (mode === '@') return places.find((pl) => pl.symbols)?.symbolsHint || modeInfo.placeholder;
    if (mode === '#') return places.find((pl) => pl.classes)?.classesHint || modeInfo.placeholder;
    return modeInfo.placeholder;
  });
  const empty = $derived.by(() => {
    if (level) return busy ? 'Looking…' : query ? `Nothing here is called “${query}”` : level.step.none || 'Nothing to choose from';
    if (mode === '%') return query.trim().length < 2 ? 'Type two letters or more' : busy ? 'Searching…' : `“${query.trim()}” isn’t in any file`;
    if (mode === '@') return waiting('symbols') ? 'Looking…' : places.some((pl) => pl.symbols) ? (query ? `No section called “${query}”` : 'No sections here') : 'No sections on this page';
    if (mode === '#') return waiting('classes') ? 'Looking…' : places.some((pl) => pl.classes) ? (query ? `No class called “${query}”` : 'No classes here') : 'No classes on this page';
    if (mode === ':') return places.some((pl) => pl.line) ? 'Type a line number' : 'No code open here';
    if (mode === '' && waiting('files')) return 'Looking…';
    return `Nothing matches “${query}”`;
  });

  /* ---------------- typing, moving ---------------- */
  function type(next: string) {
    text = next;
    index = 0;
    limit = PAGE;
    void tick().then(() => {
      field?.focus();
      field?.setSelectionRange(next.length, next.length);
      if (list) list.scrollTop = 0;
    });
  }
  export const setText = (next: string) => {
    leaveLevels();
    type(next);
  };

  const reset = () => {
    touched = !!text;
    index = 0;
    limit = PAGE;
    if (list) list.scrollTop = 0;
  };

  function move(by: number) {
    touched = true;
    const n = rows.length;
    if (!n) return;
    index = Math.abs(by) === 1 ? (Math.min(index, n - 1) + by + n) % n : Math.max(0, Math.min(n - 1, index + by));
    if (index >= limit) limit = index + PAGE;
    void tick().then(() => {
      const el = list?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!el) return;
      // The first of a group brings its heading along.
      if (index === 0 && list) list.scrollTop = 0;
      else (el.previousElementSibling?.hasAttribute('data-heading') ? el.previousElementSibling : el).scrollIntoView({ block: 'nearest' });
      el.scrollIntoView({ block: 'nearest' });
    });
  }
  /** Ctrl+P pressed again: the next file; from anything else, the files. */
  export const next = () => (level || mode ? setText('') : move(1));

  // A choice tried on while it is highlighted (themes).
  $effect(() => {
    const it = current?.item;
    if (level && touched && it?.preview && p.paletteThemePreview) untrack(() => it.preview!());
  });

  // What an element looks like, beside the list once the highlight rests on it.
  let dialog: HTMLElement | undefined = $state();
  let peeking = false;
  $effect(() => {
    const it = current?.item;
    void [index, text];
    if (!it?.peek) return void (peeking = false);
    let hide: (() => void) | undefined;
    const timer = setTimeout(() => {
      const row = list?.querySelector('[aria-selected="true"]');
      if (row && dialog) hide = it.peek!(row.getBoundingClientRect(), dialog.getBoundingClientRect());
      peeking = true;
    }, peeking ? 120 : 450);
    return () => (clearTimeout(timer), hide?.());
  });

  /* ---------------- second lists ---------------- */
  function openStep(item: PaletteItem, step = item.step!()) {
    levels = [...levels, { step, text, at: index, done: false }];
    text = '';
    outside = { key: '', items: [] };
    reset();
    // Start on the one in use.
    void tick().then(() => {
      const on = rows.findIndex((r) => r.item.checked);
      if (on > 0 && !text) {
        index = on;
        if (on >= limit) limit = on + PAGE;
        void tick().then(() => list?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'center' }));
      }
      field?.focus();
    });
  }
  function back() {
    const lv = level;
    if (!lv) return;
    if (!lv.done) lv.step.cancel?.();
    levels = levels.slice(0, -1);
    text = lv.text;
    index = lv.at;
    beat++;
  }
  function leaveLevels() {
    levels.forEach((lv) => lv.done || lv.step.cancel?.());
    levels = [];
  }

  function close(restore = true) {
    if (closed) return;
    leaveLevels();
    if (text.trim().length > 1 && !isSum(text)) rememberSearch(text);
    closed = true;
    onclose(restore);
  }
  export { close };

  /** Files and commands; not a choice, a line or a sum. */
  const canStar = (row: Row | undefined) => !!row && !level && !row.parent && (mode === '' || mode === '>') && row.item.id !== 'calculate';
  function star(row: Row | undefined) {
    if (!row || !canStar(row)) return;
    const { id } = row.item;
    toggleFavourite(id);
    beat++;
    // The highlight stays on it, wherever it goes.
    void tick().then(() => {
      const at = rows.findIndex((r) => r.item.id === id);
      if (at >= 0) index = at;
      void tick().then(() => list?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }));
    });
  }
  /** Alt+↑ ↓: its place among the favourites shown. */
  function reorder(by: 1 | -1) {
    const id = current?.item.id;
    if (!id || query || !isFavourite(id)) return false;
    const among = rows.filter((r) => isFavourite(r.item.id)).map((r) => r.item.id);
    if (!moveFavourite(id, by, among)) return false;
    beat++;
    void tick().then(() => (index = Math.max(0, rows.findIndex((r) => r.item.id === id))));
    return true;
  }

  function run(row: Row | undefined) {
    const it = row?.item;
    if (!it) return;
    const keys = level || it.runAt ? [] : keysFor(it.id, it.keys);
    if (keys.length && mode !== '?') teachChord(it.title, keys[0]);
    if (it.step) return openStep(it);
    const line = mode === '' && !level ? splitLine(query).line : 0;
    const go = line && it.runAt ? () => it.runAt!(line) : it.run ? () => it.run!(query) : null;
    if (!go) return;
    const remember = level ? '' : it.id;
    if (it.keep) {
      done(go());
      if (remember && mode !== '?') rememberUse(remember);
      choiceCache.clear();
      beat++;
      return;
    }
    if (remember && mode !== ':' && mode !== '%' && mode !== '@' && mode !== '#' && remember !== 'calculate') rememberUse(remember);
    if (level) level.done = true;
    close();
    done(go());
  }
  const done = (r: unknown) => {
    if (r && typeof (r as Promise<unknown>).then === 'function')
      (r as Promise<unknown>).then(
        () => closed || (beat++, choiceCache.clear()),
        (err) => console.error('[mahMail] command failed', err),
      );
  };

  function actions(row: Row | undefined) {
    const it = row?.item;
    if (!it?.actions) return false;
    openStep(it, { title: it.title, placeholder: `What to do with ${it.title}`, items: () => it.actions!() });
    return true;
  }

  export function onKey(e: KeyboardEvent): boolean {
    if (e.isComposing) return false;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'd') return star(current), true;
    if (e.altKey && !mod && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) return reorder(e.key === 'ArrowUp' ? -1 : 1), true;
    const atEnd = !!field && field.selectionStart === text.length && field.selectionEnd === text.length;
    switch (e.key) {
      case 'ArrowDown':
        move(1);
        return true;
      case 'ArrowUp':
        if (!text && !level && index === 0 && lastSearch()) type(lastSearch());
        else move(-1);
        return true;
      case 'PageDown':
        move(p.paletteRows - 1);
        return true;
      case 'PageUp':
        move(1 - p.paletteRows);
        return true;
      case 'Home':
      case 'End':
        if (!mod) return false;
        move(e.key === 'Home' ? -1e6 : 1e6);
        return true;
      case 'Tab':
        move(e.shiftKey ? -1 : 1);
        return true;
      case 'Enter':
        if (e.altKey && current && !level && !current.item.runAt && current.item.id !== 'calculate') onshortcut(current.item);
        else run(current);
        return true;
      case 'ArrowRight':
        if (!atEnd || mod || e.shiftKey || !current) return false;
        if (current.item.step) return openStep(current.item), true;
        return actions(current);
      case 'ArrowLeft':
        if (!level || text || mod) return false;
        back();
        return true;
      case 'Backspace':
        if (text || !level) return false;
        back();
        return true;
      case 'Escape':
        if (level) back();
        else close();
        return true;
    }
    return false;
  }

  function onScroll() {
    if (list && limit < rows.length && list.scrollTop + list.clientHeight > list.scrollHeight - 400) limit += PAGE;
  }

  onMount(() => {
    if (startStep) openStep(startStep);
    void tick().then(() => {
      field?.focus();
      field?.setSelectionRange(text.length, text.length);
    });
    const offs = [appPreferences.subscribe(() => beat++), onKeys(() => beat++)];
    return () => {
      closed = true;
      offs.forEach((off) => off());
    };
  });

  const rowH = $derived.by(() => {
    const { ctl, bar } = spacingLevel(p.spacing);
    return p.paletteDense ? 30 + ctl : 36 + bar;
  });
  const width = $derived({ narrow: 520, normal: 680, wide: 860 }[p.paletteWidth]);
  const top = $derived({ top: '52px', upper: 'max(52px, 13vh)', middle: '26vh' }[p.palettePlace]);
  const hint = $derived.by(() => {
    const it = current?.item;
    if (!it) return [];
    const out: [string, string][] = [];
    out.push(['↵', it.step ? 'Choose' : it.keep ? (it.checked ? 'Turn off' : 'Turn on') : it.runAt || mode === '@' || mode === '#' || mode === '%' || mode === ':' ? 'Open' : 'Run']);
    if (it.keep && it.checked === undefined) out[0][1] = 'Run';
    if (it.id === 'calculate') out[0][1] = 'Copy';
    if (canStar(current)) out.push([chordText('Mod+D'), isFavourite(it.id) ? 'Not a favourite' : 'Favourite']);
    if (it.actions) out.push(['→', 'More']);
    if (level) out.push(['Esc', 'Back']);
    else if (mode === '>') out.push([chordText(keysFor('palette.files', commandInfo('palette.files')!.keys)[0] || '?'), 'Files']);
    else if (mode === '') out.push(['>', 'Commands']);
    if (!level) out.push(['?', 'Help']);
    return out;
  });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events (a click beside it closes it; Esc does too) -->
<div class="ui fixed inset-0 z-[3000] flex justify-center px-3" style="padding-top:{top}" data-palette onpointerdown={(e) => e.target === e.currentTarget && (e.preventDefault(), close())}>
  <div
    bind:this={dialog}
    role="dialog"
    aria-label="Search and commands"
    class="palette flex h-fit w-full flex-col overflow-hidden"
    style="max-width:{width}px">
    <div class="flex h-[52px] shrink-0 items-center gap-2.5 border-b border-line px-4">
      {#if levels.length}
        {#each levels as lv, n (n)}
          <button type="button" tabindex="-1" class="truncate-1 max-w-[240px] shrink-0 rounded-md bg-raised-2 px-2 py-0.5 text-xs text-fg hover:bg-hover" title="Back (Esc)" onclick={back}>{lv.step.title}</button>
        {/each}
      {:else}
        <Icon name="search" size={18} class="text-fg-3" />
      {/if}
      <input
        bind:this={field}
        bind:value={text}
        data-ds="bare"
        oninput={reset}
        type="text"
        role="combobox"
        aria-expanded="true"
        aria-controls="mah-palette-list"
        aria-activedescendant={current ? `mah-palette-${Math.min(index, rows.length - 1)}` : undefined}
        aria-autocomplete="list"
        aria-label={placeholder}
        {placeholder}
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        class="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-lg text-fg outline-none! " />
      {#if busy}<Icon name="spinner" size={15} class="animate-spin text-fg-3" />{/if}
      {#if mode === '%' && !level && rows.length}<span class="shrink-0 text-xs text-fg-3 tabular">{plural(rows.length, 'line')}</span>{/if}
    </div>

    <div
      bind:this={list}
      id="mah-palette-list"
      role="listbox"
      aria-label="Results"
      class="overflow-y-auto overscroll-contain px-2 pb-2 {rows.length && !shown[0]?.heading ? 'pt-2' : ''}"
      style="max-height:min({p.paletteRows * rowH + 40}px, calc(100vh - {top} - 120px))"
      onscroll={onScroll}>
      {#each shown as row, n (n)}
        {#if row.heading}<div data-heading data-ds="label" class="truncate-1 px-3 pb-1 pt-3">{row.heading}</div>{/if}
        <PaletteRow {row} id="mah-palette-{n}" selected={n === Math.min(index, rows.length - 1)} dense={p.paletteDense} starred={canStar(row) && favs.includes(row.item.id)} onstar={canStar(row) ? () => star(row) : undefined} onpick={() => run(row)} onhover={() => ((touched = true), (index = n))} onactions={() => actions(row)} />
      {:else}
        <div class="px-3 pb-6 pt-7 text-center text-xs text-fg-3" data-empty>{empty}</div>
      {/each}
    </div>

    {#if p.paletteHints}
      <div class="flex h-8 shrink-0 items-center justify-between gap-4 border-t border-line px-4 text-xs text-fg-3">
        <span class="truncate-1">{level ? '' : modeInfo.label}</span>
        <span class="flex shrink-0 items-center gap-3.5">
          {#each hint as [k, what] (what)}<span class="flex items-center gap-1.5"><kbd>{k}</kbd>{what}</span>{/each}
        </span>
      </div>
    {/if}
  </div>
</div>

<style>
  .palette {
    animation: mj-pop var(--mj-mid) var(--mj-ease);
    transform-origin: top center;
  }
</style>
