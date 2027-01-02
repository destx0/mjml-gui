/**
 * One drag, from picking blocks up to dropping them. What it shows is the
 * real email changed for a moment (`UndoManager.tryOut`): each new spot takes
 * the last try back and makes the next. The drop is made fresh, as one step.
 */
import { isAllBoxes, isBand } from '../container';
import type { Component, Editor } from 'grapesjs';
import { getMahState } from '../state';
import { batch } from 'grapesjs';
import { applyCanvasCss } from '../canvas';
import { T, includeSlotsOf } from '../convert';
import { isEmptyBranch } from '../directives';
import { branchRange, directiveBlock } from '../logic';
import { docStackAt } from '../types';
import { BranchPart, branchAt } from './branch';
import { Making, Plan, Twins, isWhereItWas, perform, planFor, twinsOf } from './drop';
import { Item, holdsBlocks, isComponent, kids, kindOf, typeOf } from './kinds';
import { accepts, canBeside, emailWidth } from './place';
import { Aim, Point, Rect, Scene, Spot, contains, isShort, ownColumn, placeLabel, spotAt } from './spots';
import { Stage, choiceBar, elOf } from './stage';

export interface Source {
  /** What is dragged: components of the email, or definitions of new ones. */
  items: Item[];
  /** New ones: where they come from (a block of Elements). */
  block?: any;
  /** They are one branch of a condition, taken from it. */
  part?: BranchPart;
  /** A picture's own width, when known. */
  natural?: number;
}

export interface Dropped {
  result?: Component;
  placed: Component[];
  plan: Plan;
  making: Making;
  twins?: Twins;
}

/** Slower than this (px/ms) the pointer is choosing, not passing by. */
const SLOW = 0.12;
/** Over this long (ms), so one odd event doesn't count. */
const TRAIL = 80;
/** Faster than this it's on its way: the email stands as it was until it slows down, so what one goes to stays where it is. */
const FAST = 0.3;
/** This far outside the email (px) still counts as over it: to scroll, and to drop on its edges. */
const AROUND = 44;
/** This near the top or bottom of the canvas (px) it scrolls. */
const EDGE = 40;
/** Still for this long: slow. */
const REST = 70;

/** A drag began or ended. */
export const evMahDrag = 'mah:drag';

/** What a drop would give now, for the brackets of the conditions it is in. */
const previews = new WeakMap<Editor, Component[]>();
export const previewOf = (editor: Editor): Component[] => previews.get(editor) || [];

export class DragSession {
  readonly stage: Stage;
  /** The email before the drag: each component's parent and the blocks next to it. */
  private base = new Map<Component, { parent?: Component; list: Component[] }>();
  private trial?: { cancel(): void };
  private plan?: Plan;
  private key = '';
  private moving = new Set<Component>();
  private stands = new Map<Component, Component>();
  /** While the pointer is here, the result stays. */
  private hold?: Rect;
  private aim?: Aim;
  private wasAt = new Map<Component, Rect>();
  /** The sections, where they were when the drag began. */
  private sections = new Map<Component, Rect>();
  private blocks = new Map<Component, Rect>();
  /** The empty branches, where they were when the drag began: what one goes to until the first stop. */
  private empty = new Map<Component, Rect>();
  private stopped = false;
  /** The branch that is empty without what is dragged, and how much room that took. */
  private left?: { line: Component; height: number };
  private changedAt?: Point;
  private start?: Point;
  private handle?: { from: Point; x: number; y: number };
  private p?: Point;
  /** Where the pointer was a moment ago (`TRAIL` ms). */
  private trail: { p: Point; t: number }[] = [];
  private slow = false;
  private fast = false;
  private rest?: ReturnType<typeof setTimeout>;
  private raf = 0;
  private roll = 0;
  private rolling = false;
  /** It scrolled: with the block back where it came from, out of sight, all that one sees would jump. */
  private far = false;
  private over = false;
  /** A block picked up near the top or bottom: how deep in the edge (px), until the pointer leaves it. */
  private edge?: number;
  private done = false;
  copy = false;
  /** Components the dragged block brings that the project lacks: lent to the open email, so the preview draws them. */
  private lent: string[] = [];

  constructor(
    private editor: Editor,
    private source: Source,
    start?: Point,
  ) {
    this.stage = new Stage(editor);
    const files = getMahState(editor)?.files;
    Object.entries((source.block?.get('files') || {}) as Record<string, string>).forEach(([path, src]) => {
      if (!files || files[path] !== undefined) return;
      files[path] = src;
      this.lent.push(path);
    });
    const walk = (c: Component, parent?: Component) => {
      const list = kids(c);
      this.base.set(c, { parent, list: list.slice() });
      c.components().forEach((k: Component) => walk(k, c));
    };
    const root = editor.getWrapper();
    root && walk(root);
    this.dragged.forEach((c) => this.moving.add(c));
    this.stage.measure();
    this.stage.learnRooms(holdsBlocks);
    this.base.forEach((_, c) => {
      const r = isShort(c) && this.stage.rectOf(c);
      if (r && r.width) this.wasAt.set(c, r);
      const own = ['heading', 'text', 'image', 'button'].includes(kindOf(c)) && !c.get('mahFrozen') && this.stage.rectOf(c);
      if (own && own.height) this.blocks.set(c, own);
      const space = isEmptyBranch(c) && !this.moving.has(c) && this.stage.rectOf(c);
      if (space && space.height) this.empty.set(c, space);
    });
    root && this.listOf(root).forEach((c) => {
      const r = holdsBlocks(c) && this.stage.rectOf(c);
      r && this.sections.set(c, r);
    });
    this.left = this.emptied();
    this.start = start && this.stage.toPage(start);
    const box = start && this.dragged.length ? this.stage.clip() : undefined;
    if (box && start) this.edge = start.y < box.top + EDGE ? start.y - box.top - EDGE : start.y > box.bottom - EDGE ? start.y - box.bottom + EDGE : undefined;
    // By its toolbar, above it: as if it was held by its nearest edge, less so further on.
    const rects = this.dragged.map((c) => this.stage.rectOf(c)).filter(Boolean) as Rect[];
    const { start: from } = this;
    if (start && from && rects.length && !rects.some((r) => contains(r, from))) {
      const r = rects[rects.length - 1];
      const at = this.stage.toApp({ left: Math.max(r.left + 6, Math.min(r.left + r.width - 6, from.x)), top: Math.max(r.top + 6, Math.min(r.top + r.height - 6, from.y)), width: 0, height: 0 });
      if (at) this.handle = { from: start, x: at.left - start.x, y: at.top - start.y };
    }
  }

  private emptied(): { line: Component; height: number } | undefined {
    const { dragged } = this;
    const list = dragged.length ? this.listOf(this.parentOf(dragged[0])!) : [];
    const at = dragged.map((c) => list.indexOf(c));
    const [line, next] = [list[Math.min(...at) - 1], list[Math.max(...at) + 1]];
    if (at.includes(-1) || Math.max(...at) - Math.min(...at) !== at.length - 1 || !line || !next || typeOf(line) !== T.directive || typeOf(next) !== T.directive) return undefined;
    const [from, to] = [this.stage.rectOf(line), this.stage.rectOf(next)];
    // Down to the block under it: the space between them is part of it.
    const under = list[list.indexOf(next) + 1];
    const below = (under && typeOf(under) !== T.directive && this.stage.rectOf(under)) || to;
    return from && below ? { line, height: below.top - from.top - from.height } : undefined;
  }

  /** The pointer, moved onto the block when it was picked up from outside it. */
  private held(p: Point): Point {
    const { handle } = this;
    if (!handle) return p;
    const left = Math.max(0, 1 - Math.hypot(p.x - handle.from.x, p.y - handle.from.y) / 160);
    return { x: p.x + handle.x * left, y: p.y + handle.y * left };
  }

  private get dragged(): Component[] {
    return this.source.items.filter(isComponent) as Component[];
  }
  /** Blocks of the email itself are moved, not added. */
  private get isMove() {
    return !!this.dragged.length && !this.copy;
  }

  private making(): Making {
    const { editor, source, stage } = this;
    const { isMove } = this;
    return {
      editor,
      part: source.part,
      copy: this.copy,
      take: () => source.items.map((i) => (isComponent(i) ? (isMove ? i : i.clone()) : JSON.parse(JSON.stringify(i)))),
      widthOf: (c) => stage.widthOf(c) || emailWidth(editor),
      naturalOf: (c) => {
        if (source.natural) return source.natural;
        const el = elOf(c) as HTMLImageElement | undefined;
        return el?.tagName === 'IMG' && /^(https?|blob):/.test(el.currentSrc || '') && el.naturalWidth ? el.naturalWidth : undefined;
      },
    };
  }

  private scene(): Scene {
    const { start, p, stage, source } = this;
    const page = p && stage.toPage(p);
    return {
      root: this.editor.getWrapper()!,
      items: source.items,
      wasAt: this.wasAt,
      // After scrolling one goes by what one sees now.
      ...(this.far ? {} : { sections: this.sections, blocks: this.blocks }),
      rectOf: stage.rectOf,
      isMoving: (c) => this.moving.has(c),
      parentOf: this.parentOf,
      listOf: this.listOf,
      isBase: (c) => this.base.has(c),
      standsFor: (c) => this.stands.get(c),
      ...(start && page ? { sideways: page.x - start.x } : {}),
    };
  }

  /* ---------- following the pointer ---------- */

  /** The pointer moved to `p` (in the app's window). */
  move(p: Point, copy = this.copy): void {
    if (this.done) return;
    const now = performance.now();
    while (this.trail.length > 1 && now - this.trail[1].t > TRAIL) this.trail.shift();
    const [from] = this.trail;
    this.trail.push({ p, t: now });
    const speed = from && now - from.t >= TRAIL / 2 ? Math.hypot(p.x - from.p.x, p.y - from.p.y) / (now - from.t) : undefined;
    this.slow = speed !== undefined && speed < SLOW;
    this.fast = speed === undefined || speed > FAST;
    this.p = this.held(p);
    this.stage.follow(p);
    this.rest && clearTimeout(this.rest);
    this.rest = setTimeout(() => {
      this.slow = true;
      this.fast = false;
      this.update();
      this.stopped = true;
    }, REST);
    if (copy !== this.copy) this.setCopy(copy);
    if (!this.raf)
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        // Out of the email it always counts: letting go there changes nothing.
        if (!this.fast || !this.p || !this.inEmail(this.p)) this.update();
        else if (this.trial && !this.far) {
          this.back();
          this.changedAt = this.aim = undefined;
        }
        this.autoScroll();
      });
  }

  /** Alt: a copy, the original stays. */
  setCopy(copy: boolean): void {
    if (this.done || copy === this.copy || !this.dragged.length) return;
    this.copy = copy;
    const { plan } = this;
    this.moving = new Set(copy ? [] : this.dragged);
    if (plan) this.show(plan.spot, plan.pick, true);
    else {
      this.key = '';
      this.update();
    }
  }

  /** The pointer over the email; a little outside it counts as on its edge. */
  private inEmail(p: Point): Point | undefined {
    const box = this.stage.clip();
    if (!box || p.x < box.left - AROUND || p.x > box.right + AROUND || p.y < box.top - AROUND || p.y > box.bottom + AROUND) return undefined;
    return { x: Math.max(box.left + 1, Math.min(box.right - 1, p.x)), y: Math.max(box.top + 1, Math.min(box.bottom - 1, p.y)) };
  }

  /** On a condition's code or bracket beside the email: in that branch, at the pointer's height. */
  private inBranch(scene: Scene, page: Point): Spot | undefined {
    const { p } = this;
    const on = (query: string, by = 0) => p && Array.from(document.querySelectorAll<HTMLElement>(query)).find((el) => contains(el.getBoundingClientRect(), p, by));
    const code = on('.mah-lg-code[data-branch]');
    const el = code || on('.mah-lg-line', 5);
    const line = el && Array.from(this.base.keys()).find((c) => c.cid === el.dataset.line);
    const parent = line && !scene.isMoving(line) && scene.parentOf(line);
    if (!parent || !accepts(parent, scene.items)) return undefined;
    const first: Spot = { mode: 'after', target: line, near: line };
    if (code) return first;
    const list = scene.listOf(parent);
    const all = branchRange(line).filter((c) => c !== line && list.includes(c) && !scene.isMoving(c));
    const above = all.filter((c) => {
      const r = scene.rectOf(c);
      return r && page.y > r.top + r.height / 2;
    });
    const last = above[above.length - 1];
    return last ? { mode: 'after', target: last, near: last } : first;
  }

  /** On the space of an empty branch that slid away on the way to it. */
  private inEmpty(scene: Scene, page: Point): Spot | undefined {
    if (this.stopped) return undefined;
    const [line, zone] = Array.from(this.empty).find(([, r]) => contains(r, page)) || [];
    const parent = line && scene.parentOf(line);
    return line && parent && accepts(parent, scene.items) ? { mode: 'after', target: line, near: line, zone } : undefined;
  }

  /** One branch of a condition goes between blocks or changes places with another; it isn't combined. */
  private asPart(spot: Spot | undefined): Spot | undefined {
    const { part } = this.source;
    if (!spot || !part) return spot;
    const { mode, target, zone } = spot;
    return { mode, target, zone, ...(this.copy ? {} : { branch: branchAt(part, spot, this.parentOf) }) };
  }

  private update(): void {
    const { stage } = this;
    if (this.done || !this.p) return;
    const p = this.inEmail(this.p);
    if (!p) {
      // Outside the email: letting go there changes nothing.
      if (this.over) this.back();
      this.over = false;
      return;
    }
    this.over = true;
    const page = stage.toPage(p);
    if (!page) return;
    if (this.hold && contains(this.hold, page)) return;
    const out = !!this.hold;
    const scene = this.scene();
    if (this.aim && !contains(this.aim.rect, page, 40)) this.aim = undefined;
    const { part } = this.source;
    const spot = this.asPart(this.inBranch(scene, page) || this.inEmpty(scene, page) || spotAt(scene, page, this.slow && !part && !this.rolling, this.aim));
    if (!spot) return;
    const key = this.keyOf(spot);
    if (key === this.key) return;
    // Blocks moved under a pointer that didn't: only slowing down may change the result.
    const moved = this.changedAt ? Math.hypot(page.x - this.changedAt.x, page.y - this.changedAt.y) : Infinity;
    const chosen = spot.mode === 'on' || spot.mode === 'left' || spot.mode === 'right';
    if (moved < 3 && !out && !(chosen && this.plan?.pick === undefined && !/^(on|left|right):/.test(this.key))) return;
    this.changedAt = page;
    const { near } = spot;
    const rect = near && stage.rectOf(near);
    if (!chosen) this.aim = near && rect && contains(rect, page, this.slow ? 0 : 40) && !holdsBlocks(near) ? { leaf: near, rect } : undefined;
    this.key = key;
    if (part ? spot.branch === part.own : this.isMove && isWhereItWas(this.source.items, spot, scene.parentOf, (c) => this.base.get(c)!.list)) {
      this.back(true);
      return;
    }
    this.show(spot, undefined, false, spot.mode === 'on' ? spotAt(scene, page, false) : undefined);
    this.hold = this.plan?.spot === spot ? spot.zone : undefined;
  }

  /** The same place has the same key, however the pointer got there. */
  private keyOf(spot: Spot): string {
    const { mode, target } = spot;
    if (spot.branch !== undefined) return `branch:${spot.branch}`;
    if (mode === 'on' || mode === 'left' || mode === 'right') return `${mode}:${target.cid}`;
    if (mode === 'inside') return `in:${target.cid}:`;
    const parent = this.base.get(target)?.parent;
    const list = (parent && this.base.get(parent)?.list) || [];
    const rest = list.filter((c) => !this.isMove || !this.dragged.includes(c) || c === target);
    const next = mode === 'before' ? target : rest[rest.indexOf(target) + 1];
    return `in:${parent?.cid}:${next?.cid ?? ''}`;
  }

  /* ---------- showing it ---------- */

  /** Show the email with the blocks there. */
  show(spot: Spot, pick?: number, same = false, fallback?: Spot): void {
    const { editor, stage } = this;
    const um = editor.UndoManager;
    let out: ReturnType<typeof perform> | undefined;
    let plan: Plan | undefined;
    stage.slide(() => {
      stage.fullSize();
      batch(() => {
        this.trial?.cancel();
        this.trial = undefined;
        plan = planFor(editor, this.source.items, spot, fallback);
        if (!plan) return;
        if (pick !== undefined && plan.choices.length) plan.pick = Math.min(pick, plan.choices.length - 1);
        const making = this.making();
        try {
          this.trial = um.tryOut(() => (out = perform(making, plan!)), { quiet: true });
        } catch (error) {
          // A result that can't be made here: leave the email as it was.
          console.error(error);
          plan = undefined;
        }
      });
      this.restack();
      if (out) {
        stage.shrink(this.pictures(out));
        this.left && isEmptyBranch(this.left.line) && stage.keepRoom(this.left.line, this.left.height);
      }
    });
    if (!same) this.hold = undefined;
    this.plan = plan;
    this.moving = new Set(this.isMove ? this.dragged : []);
    this.stands.clear();
    previews.set(editor, out?.placed || []);
    if (!plan || !out) return stage.hide();
    const on = plan.pick !== undefined;
    if (!on) out.placed.forEach((c) => this.moving.add(c));
    else if (out.result && !this.base.has(out.result)) {
      const target = plan.spot.mode === 'on' ? plan.spot.target : plan.spot.near!;
      this.stands.set(out.result, target);
      // A condition around it is several lines: all of them, or the pointer seems to be on the section behind them.
      const lines = typeOf(out.result) === T.directive ? (directiveBlock(out.result)?.lines ?? []) : [];
      lines.filter((c) => !this.base.has(c)).forEach((c) => this.stands.set(c, target));
      if (lines.length) return this.label(plan, lines);
    }
    this.label(plan, on && out.result ? [out.result] : out.placed);
  }

  /** The dragged pictures, where the preview has them; one that is part of a dragged card stays as it is. */
  private pictures({ result, placed }: { result?: Component; placed: Component[] }): Component[] {
    const out = new Set<Component>();
    const isPicture = (c: Component) => kindOf(c) === 'image';
    (this.isMove ? this.dragged : []).concat(placed).forEach((c) => isPicture(c) && out.add(c));
    if (result && this.source.items.some((i) => kindOf(i) === 'image')) {
      isPicture(result) && !this.base.has(result) && out.add(result);
      result.onAll((c) => void (isPicture(c) && !this.base.has(c) && out.add(c)));
    }
    return Array.from(out);
  }

  /** Columns stack on a narrow canvas: those of the preview too. */
  private restack(): void {
    const { win } = this.stage;
    if (win && win.innerWidth <= docStackAt(this.editor)) applyCanvasCss(this.editor);
  }

  private label(plan: Plan, around: Component[]): void {
    let bar: HTMLElement | undefined;
    const kbd = (text: string) => {
      const k = document.createElement('kbd');
      k.textContent = text;
      return k;
    };
    if (plan.pick !== undefined) {
      bar = choiceBar(plan.choices, plan.pick);
      plan.choices.length > 1 && bar.appendChild(kbd(this.tabKey));
    } else {
      const { spot } = plan;
      const parent = this.base.get(spot.target)?.parent;
      const { column } = this;
      const swaps = !!column && parent === this.parentOf(column);
      const { part } = this.source;
      // What it asks there.
      const text = part ? String(around[0]?.get('mahValue') || '') : (swaps ? '' : placeLabel(spot, this.source.items, spot.mode === 'inside' ? spot.target : parent)) || (this.copy ? 'Copy' : '');
      if (text) bar = choiceBar([{ label: text }], 0);
    }
    this.stage.show(around.filter((c) => c.collection), bar);
  }
  /** What goes to the next result: shown on the label. */
  tabKey = 'Tab';

  /** The next (or previous) result for the block the pointer is at. */
  next(by: 1 | -1): void {
    const { plan } = this;
    if (this.done || !plan?.choices.length) return;
    const n = plan.choices.length;
    const pick = plan.pick === undefined ? (by > 0 ? 0 : n - 1) : (plan.pick + by + n) % n;
    this.show(plan.spot, pick, true);
    // Stays while the pointer rests here.
    const page = this.p && this.stage.toPage(this.p);
    if (page && plan.pick === undefined) this.hold = { left: page.x - 20, top: page.y - 20, width: 40, height: 40 };
  }

  /** The email as it was; the drag goes on. */
  private back(keepKey = false): void {
    const { trial, stage } = this;
    this.trial = undefined;
    this.plan = undefined;
    this.hold = undefined;
    this.stands.clear();
    previews.delete(this.editor);
    this.moving = new Set(this.isMove ? this.dragged : []);
    if (!keepKey) this.key = '';
    if (trial) {
      stage.slide(() => {
        stage.fullSize();
        batch(() => trial.cancel());
        this.restack();
      });
    }
    keepKey && this.isMove ? stage.show(this.dragged, undefined) : stage.hide();
  }

  /* ---------- scrolling ---------- */

  /** Near the top or bottom of the canvas: scroll, faster closer to the edge. */
  private autoScroll(): void {
    if (this.roll || this.done) return;
    const step = () => {
      this.roll = 0;
      const { stage } = this;
      const p = this.p && this.inEmail(this.p);
      const box = stage.clip();
      const { win } = stage;
      if (this.done || !p || !box || !win) return;
      const by = p.y < box.top + EDGE ? p.y - box.top - EDGE : p.y > box.bottom - EDGE ? p.y - box.bottom + EDGE : 0;
      if (!by) return void (this.edge = undefined);
      // Picked up at the edge: what it goes to stays put, unless the pointer goes on toward the edge.
      if (this.edge !== undefined && Math.abs(by) < Math.abs(this.edge) + 12) return;
      const was = win.scrollY;
      win.scrollBy(0, (by / EDGE) * 16);
      if (win.scrollY === was) return;
      this.far = true;
      stage.settle();
      stage.measure();
      stage.reframe();
      this.changedAt = undefined;
      this.hold = this.aim = undefined;
      // Blocks go by under a pointer that rests: it means none of them.
      this.rolling = true;
      this.update();
      this.rolling = false;
      this.roll = requestAnimationFrame(step);
    };
    this.roll = requestAnimationFrame(step);
  }
  /** The wheel, or the frame scrolled otherwise. */
  scrolled(): void {
    if (this.done || this.roll) return;
    this.far = true;
    this.stage.measure();
    this.stage.reframe();
    this.update();
  }

  /* ---------- the end ---------- */

  get dropping(): boolean {
    return !!this.plan;
  }

  /** Take the preview back; nothing happened. */
  cancel(): void {
    if (this.done) return;
    this.back();
    const files = getMahState(this.editor)?.files;
    if (files) this.lent.forEach((path) => delete files[path]);
    this.end();
  }

  /** Make it real. `items`: what is dropped when that wasn't known before (files). */
  drop(items?: Item[], natural?: number): Dropped | undefined {
    // Let go on the way, or before anything was shown: where the pointer is. Never on or beside a block: nobody saw that.
    if (this.fast || !this.plan) {
      this.fast = this.slow = false;
      this.update();
    }
    const { plan, editor, stage } = this;
    if (this.done) return undefined;
    if (!plan) return void this.cancel();
    if (items) this.source = { ...this.source, items, natural };
    const um = editor.UndoManager;
    const making = this.making();
    let out!: ReturnType<typeof perform>;
    let twins: Twins | undefined;
    let real: Plan = plan;
    stage.slide(() => {
      stage.fullSize();
      batch(() => {
        this.trial?.cancel();
        this.trial = undefined;
        if (items) {
          real = planFor(editor, items, plan.spot, undefined) || { spot: { ...plan.spot, mode: 'after' }, choices: [] };
          if (plan.pick !== undefined && real.choices.length) real.pick = 0;
        }
        um.group(() => {
          twins = twinsOf(making, real);
          out = perform(making, real);
          this.source.block && (editor as any).trigger('block:drag:stop', (out.placed.length > 1 ? out.placed : out.placed[0]) as Component, this.source.block, (c: Component) => !this.base.has(c));
        });
      });
      this.restack();
    });
    this.end();
    return { ...out, plan: real, making, twins };
  }

  private end(): void {
    this.done = true;
    previews.delete(this.editor);
    this.rest && clearTimeout(this.rest);
    cancelAnimationFrame(this.raf);
    cancelAnimationFrame(this.roll);
    this.stage.destroy();
  }

  /* ---------- by keyboard ---------- */

  /** Every place these can go, in reading order. */
  places(): Spot[] {
    const { items } = this.source;
    const out: Spot[] = [];
    const big = items.some((i) => ['box', 'row', 'quote', 'table', 'grid'].includes(kindOf(i)));
    const around = new Set<Component>();
    for (let p = this.parentOf(this.dragged[0]); p; p = this.parentOf(p)) around.add(p);
    const visit = (c: Component) => {
      const { list } = this.base.get(c)!;
      // From band to band: not between them, unless that's where these are.
      const between = !this.parentOf(c) && isAllBoxes(list) && !items.some((i) => ['box', 'use'].includes(kindOf(i)) || (isComponent(i) && this.parentOf(i) === c));
      const open = accepts(c, items) && kindOf(c) !== 'row' && !between;
      const rest = list.filter((k) => !this.dragged.includes(k) && typeOf(k) !== T.comment && typeOf(k) !== 'textnode');
      if (open && !rest.length) out.push({ mode: 'inside', target: c });
      rest.forEach((k, i) => {
        if (open && i === 0) out.push({ mode: 'before', target: k, near: k });
        // Boxes don't go into each other on the way down. The one these are in is left from inside.
        const inner = kindOf(k) === 'use' ? includeSlotsOf(k) : [k];
        if (!(big && ['box', 'quote'].includes(kindOf(k)) && !isBand(k)) || around.has(k)) inner.forEach((n) => this.base.has(n) && visit(n));
        if (open) out.push({ mode: 'after', target: k, near: k });
      });
    };
    visit(this.editor.getWrapper()!);
    return out;
  }

  /** Before the drag. */
  parentOf = (c: Component) => this.base.get(c)?.parent;
  listOf = (c: Component) => this.base.get(c)?.list || [];
  /** A place's key: `keyOf`. Where the blocks are now, without a preview: `home`. */
  keyFor = (spot: Spot) => this.keyOf(spot);
  home(): string {
    const [first] = this.dragged;
    const parent = this.parentOf(first);
    const list = (parent && this.listOf(parent)) || [];
    const last = list.indexOf(this.dragged[this.dragged.length - 1]);
    const next = list.slice(last + 1).find((c) => !this.dragged.includes(c));
    return `in:${parent?.cid}:${next?.cid ?? ''}`;
  }
  /** The column these are, when they move as one. */
  get column(): Component | undefined {
    return ownColumn(this.source.items, this.parentOf, this.listOf);
  }
  get current() {
    return this.plan;
  }
  get items(): Component[] {
    return this.dragged;
  }
  isDragged = (c: Component) => this.dragged.includes(c);
  canStandBeside = (target: Component) => canBeside(target, this.source.items);
  /** Keep what moved in view. */
  reveal(): void {
    const { stage } = this;
    const { win } = stage;
    const r = stage.frameRect();
    if (!win || !r) return;
    const [top, bottom] = [win.scrollY + 64, win.scrollY + win.innerHeight - 24];
    const by = r.top < top ? r.top - top : r.top + r.height > bottom ? Math.min(r.top - top, r.top + r.height - bottom) : 0;
    if (!by) return;
    win.scrollBy(0, by);
    stage.reframe();
  }
  /** Where they started. */
  goHome(): void {
    this.back(true);
  }
}
