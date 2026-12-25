/**
 * Drag and drop for .mah emails. Everything on the canvas moves aside live,
 * and blocks dropped on each other become something new (`combine.ts`).
 *
 * - `session.ts`: one drag, its preview and its drop
 * - `spots.ts`: the pointer as a place; `place.ts`, `combine.ts`, `fit.ts`:
 *   what a drop there does
 * - `stage.ts`: what shows meanwhile
 *
 * Here: where drags start (blocks on the canvas, Elements, files, the
 * keyboard) and what's offered after a drop.
 */
import type { Component, Editor } from 'grapesjs';
import { batch } from 'grapesjs';
import { isMac } from '../../../core/dom';
import { directiveBlock, directiveKind } from '../logic';
import { conditionOf } from '../conditions';
import { T } from '../convert';
import { isMahActive } from '../state';
import { branchPart } from './branch';
import { combineChoices } from './combine';
import { perform, planFor } from './drop';
import { imageDef, pictureBlocks } from './files';
import { Item, atPath, closest, conditional, isDirective, kids, kindOf, nameOf, plainOf, pathFrom, typeOf } from './kinds';
import { DragSession, evMahDrag, Dropped, Source } from './session';
import type { Point, Spot } from './spots';
import { choiceBar, floatingBar, frameBox } from './stage';

/** Each block with what must come along: an `#if` to its `#end`, a condition around a block. */
function withLogic(list: Component[]): Component[] {
  const out = new Set<Component>();
  list.forEach((c) => {
    const siblings = c.parent()?.components().models as Component[] | undefined;
    if (!siblings) return;
    const around = conditionOf(c) ? siblings[siblings.indexOf(c) - 1] : typeOf(c) === T.directive ? c : undefined;
    const block = around && directiveBlock(around);
    if (!block?.closer) return void out.add(c);
    siblings.slice(siblings.indexOf(block.opener), siblings.indexOf(block.closer) + 1).forEach((s) => out.add(s));
  });
  return Array.from(out);
}

/** The blocks to drag, top to bottom, without those inside others of them. */
export function draggable(list: Component[]): Component[] {
  const ok = list.filter((c) => c?.parent() && !c.get('mahFrozen') && c.get('draggable') !== false && typeOf(c) !== T.slot && kindOf(c) !== 'cell');
  const own = ok.filter((c) => !ok.some((o) => o !== c && closest(c.parent(), (p) => p === o)));
  const place = (c: Component): number[] => {
    const path: number[] = [];
    for (let p: Component | undefined = c; p?.parent(); p = p.parent()) path.unshift(p.index());
    return path;
  };
  const at = new Map(own.map((c) => [c, place(c)]));
  own.sort((a, b) => {
    const [x, y] = [at.get(a)!, at.get(b)!];
    for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
    return x.length - y.length;
  });
  return withLogic(own);
}

export const cmdMove = 'mah-move';
export const cmdJoin = 'mah-join';

/** A result of joining the selected blocks with one next to them (`cmdJoin`). */
export interface JoinOption {
  target: Component;
  pick: number;
  label: string;
  /** With what, in words. */
  detail: string;
}
export function joinOptions(editor: Editor): JoinOption[] {
  const items = isMahActive(editor) ? draggable(editor.getSelectedAll() as Component[]) : [];
  const parent = items[0]?.parent();
  if (!parent || items.some((c) => c.parent() !== parent)) return [];
  const list = kids(parent);
  const at = items.map((c) => list.indexOf(c));
  return (['above', 'below'] as const).flatMap((where) => {
    const target = list[where === 'above' ? Math.min(...at) - 1 : Math.max(...at) + 1] as Component | undefined;
    return target ? combineChoices(editor, items, target).map((c, pick) => ({ target, pick, label: c.label, detail: `with ${nameOf(target)} ${where}${plainOf(target) ? `: ${plainOf(target).slice(0, 40)}` : ''}` })) : [];
  });
}

export default function loadMahDrag(editor: Editor): void {
  if (typeof document === 'undefined') return;
  const em: any = (editor as any).getModel();
  let session: DragSession | undefined;
  let closeBar: (() => void) | undefined;
  let stopListening: (() => void) | undefined;
  /** Before the drag. */
  let selected: Component[] = [];
  /** The dragged block, when its own condition came along with it. */
  let lone: Component | undefined;
  /** Picked up by its code or bracket: the line that stays selected. */
  let line: Component | undefined;
  // Picked up by its `#if` line: all of it was meant.
  const loneOf = (asked: Component[], list: Component[]) => (asked.some(isDirective) ? undefined : (conditional(list) as Component | undefined));

  /* ---------- while dragging ---------- */

  const begin = (source: Source, start?: Point): DragSession => {
    closeBar?.();
    session?.cancel();
    selected = editor.getSelectedAll() as Component[];
    selected.forEach((c) => c.trigger('disable', { fromMove: true }));
    em.stopDefault();
    document.body.dataset.mahDragging = '';
    const doc = editor.Canvas.getDocument();
    doc?.documentElement?.setAttribute('data-mah-dragging', '');
    lone = line = undefined;
    session = new DragSession(editor, source, start);
    editor.trigger(evMahDrag);
    return session;
  };

  const finish = () => {
    stopListening?.();
    stopListening = undefined;
    session = undefined;
    delete document.body.dataset.mahDragging;
    editor.Canvas?.getDocument?.()?.documentElement?.removeAttribute('data-mah-dragging');
    em.runDefault({ preserveSelected: 1 });
    editor.trigger(evMahDrag);
  };

  const cancel = () => {
    if (!session) return;
    session.cancel();
    finish();
    // Blocks that move in and out of the email lose the selection.
    select(selected);
  };

  const select = (list: Component[]) => {
    const there = list.filter((c) => c?.collection && c.get('selectable') !== false);
    const blocks = there.filter((c) => !isDirective(c));
    // A condition's line only by itself: what's in it is what was moved.
    const live = blocks.length ? blocks : there.slice(0, 1);
    live.length && editor.select(live.length > 1 ? live : live[0]);
  };

  const drop = (items?: Item[], natural?: number) => {
    const done = session?.drop(items, natural);
    finish();
    if (!done) return select(selected);
    select(line?.collection ? [line] : done.placed);
    offer(done, items ? undefined : lone);
  };

  /** Point in the app's window, of an event in it or in the canvas's frame. */
  const pointOf = (e: MouseEvent): Point => {
    const box = frameBox(editor);
    return box && e.view === editor.Canvas.getWindow() ? { x: box.left + e.clientX * box.scale, y: box.top + e.clientY * box.scale } : { x: e.clientX, y: e.clientY };
  };

  /** Listen in the app's window and in the canvas's: the pointer may be over either. */
  const listen = (events: Record<string, (e: any) => void>) => {
    const wins = [window, editor.Canvas.getWindow()].filter(Boolean) as Window[];
    wins.forEach((w) => Object.entries(events).forEach(([name, fn]) => w.addEventListener(name, fn, { capture: true, passive: false })));
    return () => wins.forEach((w) => Object.entries(events).forEach(([name, fn]) => w.removeEventListener(name, fn, { capture: true })));
  };
  const quiet = (e: Event) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  const keys = (e: KeyboardEvent) => {
    if (!session) return;
    if (e.key === 'Escape') {
      quiet(e);
      cancel();
    } else if (e.key === 'Tab') {
      quiet(e);
      session.next(e.shiftKey ? -1 : 1);
    } else if (e.key === 'Alt') {
      quiet(e);
      session.setCopy(true);
    }
  };

  /** Follow the pointer until it's let go. */
  const followPointer = () => {
    const up = (e: PointerEvent) => {
      quiet(e);
      // The click of letting go selects nothing.
      const off = listen({ click: quiet });
      setTimeout(off, 0);
      session?.move(pointOf(e), e.altKey);
      drop();
    };
    stopListening = listen({
      pointermove: (e: PointerEvent) => {
        if (!e.buttons && e.pointerType === 'mouse') return cancel();
        e.preventDefault();
        session?.move(pointOf(e), e.altKey);
      },
      pointerup: up,
      pointercancel: cancel,
      dragstart: quiet,
      selectstart: quiet,
      keydown: keys,
      keyup: (e: KeyboardEvent) => e.key === 'Alt' && (quiet(e), session?.setCopy(false)),
      scroll: () => session?.scrolled(),
      blur: (e: Event) => e.target === window && document.activeElement?.tagName !== 'IFRAME' && cancel(),
    });
  };

  /** `alone`: one branch of a condition, not all of it. An `#else` always goes by itself. */
  const pickUp = (asked: Component[], event: MouseEvent, alone = false) => {
    const own = asked.length === 1 && isDirective(asked[0]) ? asked[0] : undefined;
    const code = String(own?.get('mahValue') || '');
    const part = own && !own.get('mahFrozen') && (alone || ['else', 'elseif'].includes(directiveKind(code))) ? branchPart(own) : undefined;
    const list = part ? part.branches[part.own] : draggable(asked);
    if (!list.length) return;
    event.preventDefault?.();
    const at = pointOf(event);
    const s = begin({ items: list, part }, at);
    lone = loneOf(asked, list);
    line = own;
    const blocks = list.filter((c) => !isDirective(c));
    blocks.length && s.stage.lift(blocks);
    // Its code goes along, on top of what it shows.
    own && s.stage.liftCode(code.trim());
    s.move(at, event.altKey);
    followPointer();
  };

  // The move button of a block's toolbar.
  editor.on('command:run:before:tlb-move', ({ options }: any) => {
    if (!isMahActive(editor) || options.mode || !options.event) return;
    options.abort = true;
    pickUp(([] as Component[]).concat(options.target || editor.getSelectedAll()), options.event, options.alone);
  });

  // A block on the canvas. By any part of it: a component's own picture is no block, but its browser would drag it.
  const dragBlock = (e: DragEvent) => {
    if (!isMahActive(editor) || editor.getEditing()) return;
    let el = e.target as HTMLElement | null;
    if (el?.nodeType !== 1) el = el?.parentElement ?? null;
    while (el && !(el as any).__gjsv?.model) el = el.parentElement;
    const own = closest((el as any)?.__gjsv?.model, (c) => !!draggable([c]).length);
    if (!own) return;
    quiet(e);
    const all = editor.getSelectedAll() as Component[];
    // A part of the selected component: the component. The part itself once that is selected.
    const whole = closest(own.parent(), (c) => typeOf(c) === T.include && all.includes(c));
    pickUp(all.includes(own) ? all : [whole || own], e);
  };

  // An element of the Elements panel.
  document.addEventListener(
    'dragstart',
    (e) => {
      const el = (e.target as HTMLElement | null)?.closest?.('[data-mah-block]') as HTMLElement | null;
      const block = el && isMahActive(editor) && (editor.Blocks as any).get(el.dataset.mahBlock!);
      if (!block || !frameBox(editor)) return;
      quiet(e);
      const s = begin({ items: ([] as Item[]).concat(block.get('content')), block });
      s.stage.liftNew(String(block.get('label')), String(block.get('media') || ''));
      s.move(pointOf(e), false);
      followPointer();
    },
    true,
  );

  /* ---------- pictures from the computer ---------- */

  const pictures = (dt: DataTransfer | null) => Array.from(dt?.items || []).filter((i) => i.kind === 'file' && i.type.startsWith('image/')).length;
  let files = false;
  // While files are held over the email this event keeps coming: when it stops, they're gone (Esc, another app).
  let gone: ReturnType<typeof setTimeout> | undefined;
  const leave = () => {
    clearTimeout(gone);
    files && cancel();
    files = false;
  };
  const dragOver = (e: DragEvent) => {
    if (!isMahActive(editor)) return;
    if (!files) {
      const count = pictures(e.dataTransfer);
      if (!count || session) return;
      files = true;
      begin({ items: Array.from({ length: count }, () => imageDef({ src: '', width: '300', height: '180', alt: '' })) });
    }
    quiet(e);
    clearTimeout(gone);
    gone = setTimeout(leave, 1500);
    e.dataTransfer && (e.dataTransfer.dropEffect = 'copy');
    e.type === 'dragover' && session?.move(pointOf(e), false);
  };
  const dragLeave = (e: DragEvent) => {
    if (!files) return;
    quiet(e);
    if (!e.relatedTarget) leave();
  };
  const dropFiles = async (e: DragEvent) => {
    if (!files) return;
    quiet(e);
    clearTimeout(gone);
    files = false;
    const list = Array.from(e.dataTransfer?.files || []).filter((f) => f.type.startsWith('image/'));
    session?.move(pointOf(e), false);
    const waiting = session;
    const { items, natural } = await pictureBlocks(editor, list).catch(() => ({ items: [], natural: undefined }));
    if (session !== waiting || !waiting) return;
    items.length ? drop(items, natural) : cancel();
  };
  const watched = new WeakSet<Document>();
  const watchFrame = () => {
    const win = editor.Canvas?.getWindow?.();
    if (!win?.document || watched.has(win.document)) return;
    watched.add(win.document);
    const on = (name: string, fn: (e: any) => void) => win.addEventListener(name, fn, true);
    on('dragstart', dragBlock);
    on('dragenter', dragOver);
    on('dragover', dragOver);
    on('dragleave', dragLeave);
    on('drop', dropFiles);
  };
  editor.on('canvas:frame:load frame:load', watchFrame);
  editor.onReady?.(watchFrame);

  /* ---------- after a drop ---------- */

  editor.on('undo redo', () => closeBar?.());

  /** Other results, the same for the cards next to it, and (`alone`) leaving its condition where it was. */
  const offer = ({ result, plan, making, twins }: Dropped, alone?: Component) => {
    const { choices, pick } = plan;
    const others = twins?.others.filter((c) => c.collection) || [];
    const many = pick !== undefined && choices.length > 1;
    if (!result?.collection || (!many && !others.length && !alone)) return;
    const um = editor.UndoManager;
    const open = (picked: number | undefined, left: Component[], repeat = twins?.repeat) => {
      closeBar?.();
      const bar = choiceBar(many ? choices : [], picked ?? -1, (i) => {
        if (i === picked) return;
        let out: ReturnType<typeof perform> | undefined;
        batch(() => {
          um.undo();
          const again = planFor(editor, making.take(), plan.spot, undefined);
          if (!again) return;
          again.pick = i;
          um.group(() => (out = perform(making, again)));
        });
        if (!out?.result) return closeBar?.();
        select(out.placed);
        // The cards next to it were for the first result.
        open(i, []);
      });
      if (left.length && repeat) {
        many && bar.appendChild(document.createElement('i'));
        const all = document.createElement('button');
        all.type = 'button';
        all.textContent = left.length === 1 ? 'Do it to the other one' : `Do it to all ${left.length + 1}`;
        all.addEventListener('click', () => {
          um.group(() => repeat(left));
          closeBar?.();
        });
        bar.appendChild(all);
      }
      if (alone) {
        bar.childElementCount && bar.appendChild(document.createElement('i'));
        const only = document.createElement('button');
        only.type = 'button';
        only.textContent = 'Move only the block';
        only.title = 'Its condition or loop stays where it was, empty';
        only.addEventListener('click', () => {
          const id = picked === undefined ? undefined : choices[picked].id;
          let out: ReturnType<typeof perform> | undefined;
          closeBar?.();
          batch(() => {
            um.undo();
            const bare = { ...making, take: () => making.take().filter((i) => !isDirective(i)) };
            const again = id === undefined ? { ...plan, pick: undefined } : planFor(editor, bare.take(), plan.spot, undefined);
            if (!again) return;
            if (id !== undefined) again.pick = Math.max(0, again.choices.findIndex((c) => c.id === id));
            um.group(() => (out = perform(bare, again)));
          });
          out && select(out.placed);
        });
        bar.appendChild(only);
      }
      const remove = floatingBar(editor, bar);
      const away = (e: Event) => !(e.target instanceof Node && bar.contains(e.target)) && closeBar?.();
      const off = listen({ pointerdown: away, keydown: (e: KeyboardEvent) => !['Tab', 'Enter', ' ', 'Shift'].includes(e.key) && closeBar?.() });
      const timer = setTimeout(() => closeBar?.(), 12000);
      bar.addEventListener('pointerenter', () => clearTimeout(timer));
      closeBar = () => {
        closeBar = undefined;
        clearTimeout(timer);
        off();
        remove();
      };
    };
    open(pick, others);
  };

  /* ---------- by keyboard ---------- */

  /**
   * Alt held: arrows up and down move the selection to the next place, left and
   * right make or change columns, with Shift it joins the block above or below
   * (again: the next result). Letting go of Alt drops it, Esc takes it back.
   */
  let at = '';
  const byKeys = (): DragSession | undefined => {
    if (session) return session;
    const list = draggable(editor.getSelectedAll() as Component[]);
    if (!list.length || !isMahActive(editor)) return undefined;
    const s = begin({ items: list });
    lone = loneOf(selected, list);
    s.tabKey = isMac ? '⌥⇧↑↓' : 'Alt+Shift+↑↓';
    at = s.home();
    stopListening = listen({
      keyup: (e: KeyboardEvent) => {
        if (e.key !== 'Alt') return;
        quiet(e);
        s.dropping ? drop() : cancel();
      },
      keydown: (e: KeyboardEvent) => e.key === 'Escape' && (quiet(e), cancel()),
      pointerdown: () => (s.dropping ? drop() : cancel()),
      blur: (e: Event) => e.target === window && document.activeElement?.tagName !== 'IFRAME' && cancel(),
    });
    return s;
  };
  const go = (s: DragSession, spot: Spot, pick?: number) => {
    at = s.keyFor(spot);
    if (at === s.home() && pick === undefined) s.goHome();
    else s.show(spot, pick);
    s.reveal();
  };

  const step = (by: 1 | -1) => {
    const s = byKeys();
    if (!s) return;
    // Points of a list stay in it: out of it they would be texts (dragging does that).
    const list = s.items.every((c) => kindOf(c) === 'item') ? s.parentOf(s.items[0]) : undefined;
    const all = s.places().filter((spot) => !list || (spot.mode !== 'inside' && s.parentOf(spot.target) === list)).map((spot) => ({ spot, key: s.keyFor(spot) }));
    const places = all.filter((x, i) => all.findIndex((y) => y.key === x.key) === i);
    let i = places.findIndex((x) => x.key === at);
    if (i < 0) i = places.findIndex((x) => x.key === s.home());
    const next = i < 0 ? undefined : places[i + by];
    next && go(s, next.spot);
  };

  /** The blocks right above and below where the dragged ones are now. */
  const neighbours = (s: DragSession) => {
    const [, parentId, nextId] = /^in:([^:]*):(.*)$/.exec(at) || /^in:([^:]*):(.*)$/.exec(s.home())!;
    const place = s.places().find((p) => (p.mode === 'inside' ? p.target : s.parentOf(p.target))?.cid === parentId);
    const parent = place && (place.mode === 'inside' ? place.target : s.parentOf(place.target));
    const list = ((parent && s.listOf(parent)) || []).filter((c) => !s.isDragged(c) && kindOf(c) !== 'line');
    const next = list.findIndex((c) => c.cid === nextId);
    return { above: next < 0 ? list[list.length - 1] : list[next - 1], below: next < 0 ? undefined : list[next] };
  };

  const aside = (side: 'left' | 'right') => {
    const s = byKeys();
    if (!s) return;
    const from = s.current?.spot;
    const own = s.column;
    if (own) {
      // A whole column (a card): one place on in its row, then out of it.
      const ownRow = s.parentOf(own)!;
      const all = s.listOf(ownRow).filter((c) => kindOf(c) === 'col');
      const others = all.filter((c) => c !== own);
      const start = all.indexOf(own);
      const moved = from && (from.mode === 'left' || from.mode === 'right') && others.includes(from.target);
      if (!from || moved) {
        const i = (moved ? others.indexOf(from.target) + (from.mode === 'right' ? 1 : 0) : start) + (side === 'right' ? 1 : -1);
        if (i < 0 || i > others.length) return go(s, { mode: i < 0 ? 'before' : 'after', target: ownRow, near: ownRow });
        if (i === start) return go(s, { mode: 'before', target: s.items[0] });
        return go(s, i ? { mode: 'right', target: others[i - 1] } : { mode: 'left', target: others[0] });
      }
    }
    const [first] = s.items;
    const parent = s.parentOf(first);
    const col = parent && closest(parent, (c) => kindOf(c) === 'col');
    const row = col && s.parentOf(col);
    if (!from && row) {
      // To the same place in the next column, or out of the row at its end.
      const cols = s.listOf(row).filter((c) => kindOf(c) === 'col');
      const next = cols[cols.indexOf(col) + (side === 'right' ? 1 : -1)];
      const twin = next && atPath(next, pathFrom(col, parent));
      const to = twin && kindOf(twin) === kindOf(parent) ? twin : next;
      return go(s, to ? { mode: 'inside', target: to, near: to } : { mode: side === 'right' ? 'after' : 'before', target: row, near: row });
    }
    const { above, below } = neighbours(s);
    const target = from && (from.mode === 'left' || from.mode === 'right' || from.mode === 'on') ? from.target : above || below;
    if (target && s.canStandBeside(target)) go(s, { mode: side, target, near: target });
  };

  const join = (by: 1 | -1) => {
    const s = byKeys();
    if (!s) return;
    if (s.current?.spot.mode === 'on') return s.next(by);
    const { above, below } = neighbours(s);
    const target = by < 0 ? above || below : below || above;
    target && go(s, { mode: 'on', target, near: target });
  };

  const key = (id: string, combo: string, run: () => void) =>
    editor.Keymaps.add(id, combo, ((_e: Editor, _s: unknown, o: { event?: Event }) => {
      if (!isMahActive(editor) || (!session && !editor.getSelected()) || editor.getEditing()) return;
      // Else Alt+← is the browser's Back.
      o?.event?.preventDefault();
      run();
    }) as any);
  key('mah:move-up', 'alt+up', () => step(-1));
  key('mah:move-down', 'alt+down', () => step(1));
  key('mah:move-left', 'alt+left', () => aside('left'));
  key('mah:move-right', 'alt+right', () => aside('right'));
  key('mah:join-up', 'alt+shift+up', () => join(-1));
  key('mah:join-down', 'alt+shift+down', () => join(1));

  /* ---------- from the command palette ---------- */

  editor.Commands.add(cmdMove, (_ed: Editor, _sender: unknown, { to }: { to?: 'up' | 'down' | 'left' | 'right' } = {}) => {
    if (to === 'up' || to === 'down') step(to === 'up' ? -1 : 1);
    else if (to) aside(to);
    if (session) session.dropping ? drop() : cancel();
  });
  editor.Commands.add(cmdJoin, (_ed: Editor, _sender: unknown, { target, pick }: Partial<JoinOption> = {}) => {
    const list = draggable(editor.getSelectedAll() as Component[]);
    if (!target?.collection || !list.length) return;
    begin({ items: list }).show({ mode: 'on', target, near: target }, pick);
    drop();
  });

  editor.on('destroy', () => {
    closeBar?.();
    session?.cancel();
    stopListening?.();
  });
}

