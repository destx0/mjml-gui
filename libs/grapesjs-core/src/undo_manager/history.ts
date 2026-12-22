/**
 * mahMail: the undo stack over the tracked document (`document.ts`). Replaces
 * the old Backbone.UndoManager copy.
 *
 * It listens to the tracked models, writes what changed to the document, and
 * keeps that change. What happens in one go (one call stack) is one step, as
 * is everything in a `group`.
 */
import { isEmpty } from 'underscore';
import { NodeSnapshot, Op, TrackedDocument, compareSnapshots } from './document';

export interface HistoryEntry {
  type: string;
  object: any;
  before: any;
  after: any;
  options: any;
  /** Entries with the same one are a single step. */
  magicFusionIndex: number;
  op: Op;
}

/** An entry as `getStack()` hands it out (Backbone's way: `item.get('type')`, `item.attributes`). */
export interface HistoryItem {
  attributes: HistoryEntry;
  get<K extends keyof HistoryEntry>(key: K): HistoryEntry[K];
}

export type HistoryStack = HistoryItem[] & { pointer: number };

/** A change shown on the canvas but not decided on yet. */
export interface Trial {
  keep(): void;
  cancel(): void;
}

/** The email at one moment. Good until the history is cleared (another email opened). */
export interface Version {
  readonly trees: Record<string, NodeSnapshot>;
  readonly session: number;
}

/** Left out for good (`avoidStore`, `partial`: the final change covers them). */
const isPending = (opts: any) => !!(opts?.avoidStore || opts?.partial);

/** Removed models are looked for again after this many steps fell off the end. */
const PRUNE_EVERY = 200;

const toItem = (entry: HistoryEntry): HistoryItem => ({ attributes: entry, get: (key) => entry[key] });

let listCount = 0;

export default class History {
  readonly doc = new TrackedDocument();
  readonly stack: HistoryStack = Object.assign([] as HistoryItem[], { pointer: -1 });
  private registered = new Map<any, { id: string; handler: (...args: any[]) => void }>();
  private tracking = true;
  private replaying = false;
  private group = 0;
  /** This call stack already has its step number. */
  private grouped = false;
  private depth = 0;
  private trimmed = 0;
  private session = 0;

  constructor(
    private maxLength: number,
    private onReplay: (type: 'undo' | 'redo') => void,
  ) {}

  setMaxLength(length: number) {
    this.maxLength = length;
  }

  /* ---------- what is tracked ---------- */

  isRegistered(obj: any) {
    return this.registered.has(obj);
  }

  register(obj: any) {
    if (!obj?.on || this.registered.has(obj)) return;
    const isCollection = Array.isArray(obj.models);
    const id = isCollection ? `list${++listCount}` : obj.cid;
    const handler = (type: string, ...args: any[]) => this.onEvent(obj, isCollection, id, type, args);
    this.registered.set(obj, { id, handler });
    if (isCollection) this.doc.trackCollection(obj, id);
    else this.doc.trackModel(obj);
    obj.on('all', handler);
  }

  unregister(obj: any) {
    const entry = this.registered.get(obj);
    if (!entry) return;
    obj.off('all', entry.handler);
    this.registered.delete(obj);
  }

  unregisterAll() {
    Array.from(this.registered.keys()).forEach((obj) => this.unregister(obj));
    this.doc.clear();
  }

  startTracking() {
    this.tracking = true;
  }

  stopTracking() {
    this.tracking = false;
  }

  isTracking() {
    return this.tracking;
  }

  /* ---------- recording ---------- */

  private onEvent(source: any, isCollection: boolean, id: string, type: string, args: any[]) {
    if (type === 'change') return this.onChange(args[0], args[1]);
    if (!isCollection || this.doc.isProjecting(source)) return;
    if (type === 'reset') {
      if (args[0] === source) this.onList(source, id, type, args[1]);
    } else if ((type === 'add' || type === 'remove') && args[1] === source) {
      this.onList(source, id, type, args[2], args[0]);
    }
  }

  private onChange(model: any, options: any = {}) {
    if (!model?.changedAttributes || this.doc.isProjecting(model)) return;
    const undoable = model.get('_undo');
    if (!undoable) return;
    const changed = Object.keys(model.changedAttributes() || {});
    if (Array.isArray(undoable) && !changed.some((key) => undoable.includes(key))) return;
    // Wait for the change that ends it (a slider let go): that step goes back to before all of them.
    if (isPending(options) && !options.noUndo) return;
    const excluded: string[] = model.get('_undoexc') || [];
    const record = this.records(options) && !changed.some((key) => excluded.includes(key));
    const op = this.doc.syncProps(model, record ? undefined : changed.filter((key) => !excluded.includes(key)));
    if (op && record && op.kind === 'props') this.push('change', model, op.before, op.after, options, op);
  }

  private onList(coll: any, id: string, type: string, options: any = {}, model?: any) {
    const op = this.doc.syncList(coll, id);
    if (!op || !this.records(options) || isPending(options)) return;
    if (type === 'reset') this.push(type, coll, options.previousModels, coll.models.slice(), options, op);
    else this.push(type, coll, type === 'remove' ? model : undefined, type === 'add' ? model : undefined, options, op);
  }

  private records(options: any) {
    return this.tracking && !this.replaying && !options?.noUndo;
  }

  private nextGroup() {
    if (this.depth || this.grouped) return this.group;
    this.grouped = true;
    setTimeout(() => (this.grouped = false), 1);
    return ++this.group;
  }

  private push(type: string, object: any, before: any, after: any, options: any, op: Op) {
    const { stack } = this;
    if (this.maxLength <= 0) return;
    stack.length = stack.pointer + 1;
    stack.push(toItem({ type, object, before, after, options: { ...options }, magicFusionIndex: this.nextGroup(), op }));
    while (stack.length > this.maxLength) {
      stack.shift();
      this.trimmed++;
    }
    stack.pointer = stack.length - 1;
    if (this.trimmed >= PRUNE_EVERY) {
      this.trimmed = 0;
      this.doc.prune(stack.map((item) => item.attributes.op));
    }
  }

  /* ---------- going back and forth ---------- */

  isAvailable(type: 'undo' | 'redo') {
    const { stack } = this;
    return type === 'undo' ? stack.pointer > -1 : stack.pointer < stack.length - 1;
  }

  private replay(ops: Op[], back: boolean) {
    this.replaying = true;
    try {
      this.doc.replay(ops, back);
    } finally {
      this.replaying = false;
    }
  }

  /** `scope`: one whole step (true), a single change of it (false), or everything. */
  private go(type: 'undo' | 'redo', scope: boolean | 'all') {
    if (this.replaying || !this.isAvailable(type)) return;
    const { stack } = this;
    const back = type === 'undo';
    const start = back ? stack.pointer : stack.pointer + 1;
    const step = stack[start].attributes.magicFusionIndex;
    let end = start;
    const next = back ? -1 : 1;
    while (stack[end + next] && (scope === 'all' || (scope && stack[end + next].attributes.magicFusionIndex === step))) end += next;
    const ops = stack.slice(Math.min(start, end), Math.max(start, end) + 1).map((item) => item.attributes.op);
    stack.pointer = back ? end - 1 : end;
    // Edits right after it are a new step.
    this.grouped = false;
    this.replay(ops, back);
    this.onReplay(type);
  }

  undo(wholeStep = true) {
    this.go('undo', !!wholeStep);
  }

  redo(wholeStep = true) {
    this.go('redo', !!wholeStep);
  }

  undoAll() {
    this.go('undo', 'all');
  }

  redoAll() {
    this.go('redo', 'all');
  }

  clear() {
    this.stack.length = 0;
    this.stack.pointer = -1;
    this.trimmed = 0;
    this.session++;
    this.doc.prune([]);
  }

  /* ---------- steps, trials, versions ---------- */

  /** Everything `fn` changes is one step. */
  runGroup<T>(fn: () => T): T {
    if (!this.depth) {
      this.group++;
      this.grouped = false;
    }
    this.depth++;
    try {
      return fn();
    } finally {
      this.depth--;
    }
  }

  /** Make a change now, decide on it later: `keep` leaves it as one step, `cancel` takes it back without a trace. */
  tryOut(fn: () => void): Trial {
    const { stack } = this;
    const undone = stack.slice(stack.pointer + 1);
    const from = stack.pointer;
    this.runGroup(fn);
    const step = this.group;
    let open = true;
    return {
      keep: () => {
        open = false;
      },
      cancel: () => {
        if (!open) return;
        open = false;
        if (stack.pointer <= from || stack[stack.pointer].attributes.magicFusionIndex !== step) return;
        const ops = stack.slice(from + 1).map((item) => item.attributes.op);
        stack.length = from + 1;
        stack.pointer = from;
        // What could be redone before it still can.
        stack.push(...undone);
        this.replay(ops, true);
      },
    };
  }

  version(): Version {
    return { trees: this.doc.snapshot(), session: this.session };
  }

  compare(a: Version, b: Version) {
    return compareSnapshots(a.trees, b.trees);
  }

  /** Back to a version, as one step. False: it's from another email. */
  restore(version: Version): boolean {
    if (version.session !== this.session) return false;
    let ops: Op[] = [];
    this.replaying = true;
    try {
      ops = this.doc.restore(version.trees);
    } finally {
      this.replaying = false;
    }
    if (isEmpty(ops)) return true;
    this.runGroup(() => ops.forEach((op) => this.push('restore', null, undefined, undefined, { action: 'restore' }, op)));
    this.onReplay('undo');
    return true;
  }
}
