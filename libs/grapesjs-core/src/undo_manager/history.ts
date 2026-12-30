/**
 * mahMail: the undo stack over the tracked document (`document.ts`). Replaces
 * the old Backbone.UndoManager copy.
 *
 * The tracked models hand it every write (`state/`): it goes into the document,
 * and the change is kept here. What happens in one go (one call stack) is one step, as
 * is everything in a `group`.
 */
import { isEmpty } from '../utils/helpers';
import { batch } from '../dom_components/view/draw';
import type { Store } from '../state';
import { DocSnapshot, EmailDocument, Op, Props, PropsOp, compareSnapshots, ownerId } from './document';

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
  readonly doc: DocSnapshot;
  readonly session: number;
}

/** mahMail: a parked document + undo session, kept alive while another email uses the editor. */
export interface ParkedSession {
  readonly doc: DocSnapshot;
  readonly stack: HistoryItem[];
  readonly pointer: number;
  readonly waiting: Map<string, Op>;
  readonly group: number;
  readonly session: number;
  readonly trimmed: number;
}

/** Not the final change (`avoidStore`, `partial`), or told to nobody: part of the next one. */
const isPending = (opts: any) => !!(opts?.avoidStore || opts?.partial || opts?.silent);

/** Removed models are looked for again after this many steps fell off the end. */
const PRUNE_EVERY = 200;

const NONE: string[] = [];

const toItem = (entry: HistoryEntry): HistoryItem => ({ attributes: entry, get: (key) => entry[key] });

/** One change out of two that followed each other on the same model or list. */
function join(first: Op, second: Op): Op {
  if (first.kind === 'list' && second.kind === 'list') {
    return { ...second, before: first.before, nodes: { ...first.nodes, ...second.nodes } };
  }
  const [a, b] = [first as PropsOp, second as PropsOp];
  const keys = Array.from(new Set([...a.keys, ...b.keys]));
  const before: Props = { ...a.before };
  const after: Props = {};
  b.keys.forEach((key) => !a.keys.includes(key) && key in b.before && (before[key] = b.before[key]));
  keys.forEach((key) => {
    const side = b.keys.includes(key) ? b.after : a.after;
    if (key in side) after[key] = side[key];
  });
  return { kind: 'props', id: a.id, keys, before, after };
}

let listCount = 0;

export default class History implements Store {
  readonly doc = new EmailDocument(this);
  readonly stack: HistoryStack = Object.assign([] as HistoryItem[], { pointer: -1 });
  private registered = new Set<any>();
  /** Changes in the document that are no step yet, by what they're about. */
  private waiting = new Map<string, Op>();
  /** Components this step brought in: what happens to them is part of that. */
  private fresh = new Set<string>();
  private versions = new Set<WeakRef<Version>>();
  /** mahMail: parked sessions whose snapshots & ops keep their models alive during `prune()`. */
  private parked = new Set<WeakRef<ParkedSession>>();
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
    /** Models taken out of the email that nothing can bring back any more. */
    private onForget: (models: any[]) => void,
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
    this.registered.add(obj);
    if (Array.isArray(obj.models)) this.doc.trackList(obj, `list${++listCount}`);
    else this.doc.trackModel(obj);
  }

  unregister(obj: any) {
    if (!this.registered.delete(obj)) return;
    if (Array.isArray(obj.models)) this.doc.untrackList(obj);
    obj._store = undefined;
  }

  unregisterAll() {
    Array.from(this.registered).forEach((obj) => this.unregister(obj));
    this.waiting.clear();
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

  /* ---------- models write ---------- */

  onSet(model: any, keys: string[], options: any) {
    if (this.doc.isProjecting(model)) return this.doc.touch(keys);
    const { _undo: undoable, _undoexc: excluded = NONE } = model.attributes;
    if (!undoable || (Array.isArray(undoable) && !keys.some((key) => undoable.includes(key)))) return;
    const own = keys.filter((key) => !excluded.includes(key));
    (['classes', 'components'] as const).forEach((key) => {
      const list = own.includes(key) && this.doc.rebind(model, key);
      list && this.onList(list, 'reset', options);
    });
    if (own.length) this.record('change', model, `props:${model.cid}`, this.doc.writeProps(model, own), options);
  }

  onList(list: any, type: 'add' | 'remove' | 'reset' | 'sort', options: any, model?: any) {
    if (this.doc.isProjecting(list)) return;
    const op = this.doc.writeList(list);
    if (!op) return;
    // A new order alone goes with the next step.
    this.record(type, list, `list:${op.id}`, op, type === 'sort' ? { ...options, silent: true } : options, model);
  }

  private record(type: string, object: any, id: string, op: Op | undefined, options: any, item?: any) {
    const waiting = this.waiting.get(id);
    if (!op && !waiting) return;
    if (!this.tracking || this.replaying || options?.noUndo) {
      // In the document, but no step, and not part of one: undo goes back to this.
      if (op && waiting) this.dropWaiting(id, waiting, op);
      return;
    }
    const all = op && waiting ? join(waiting, op) : (op || waiting)!;
    if (isPending(options)) {
      this.waiting.set(id, all);
      return;
    }
    this.waiting.delete(id);
    const group = this.nextGroup();
    if (all.kind === 'list') this.doc.newcomers.forEach((cid) => this.fresh.add(cid));
    // It came in with this step: undo takes it out, and redo brings it back like this. Not what was
    // moved into it from elsewhere: that has a place to go back to.
    if (this.fresh.has(ownerId(all.id)) && !this.movesOthers(all)) return;
    this.push(type, object, all, options, group, item);
  }

  /** Did components that were there before this step come into, or go out of, the list? */
  private movesOthers(op: Op): boolean {
    if (op.kind !== 'list') return false;
    const { before, after } = op;
    const others = (from: string[], to: string[]) => from.some((id) => !to.includes(id) && !this.fresh.has(id));
    return others(before, after) || others(after, before);
  }

  private dropWaiting(id: string, waiting: Op, op: Op) {
    if (waiting.kind === 'list' || op.kind === 'list') {
      this.waiting.delete(id);
      return;
    }
    const keys = waiting.keys.filter((key) => !op.keys.includes(key));
    if (keys.length) this.waiting.set(id, { ...waiting, keys });
    else this.waiting.delete(id);
  }

  private nextGroup() {
    if (this.depth || this.grouped) return this.group;
    this.grouped = true;
    setTimeout(() => (this.grouped = false), 1);
    return this.newGroup();
  }

  private newGroup() {
    this.fresh.clear();
    return ++this.group;
  }

  private push(type: string, object: any, op: Op, options: any, group: number, item?: any) {
    const { stack } = this;
    if (this.maxLength <= 0) return;
    stack.length = stack.pointer + 1;
    const last = stack[stack.pointer]?.attributes;
    const joined = last && last.magicFusionIndex === group && last.op.kind === op.kind && last.op.id === op.id ? last : undefined;
    if (joined) {
      joined.op = join(joined.op, op);
      if (op.kind === 'props') [joined.before, joined.after] = [(joined.op as PropsOp).before, (joined.op as PropsOp).after];
      return;
    }
    const props = op.kind === 'props' ? op : undefined;
    const before = props ? props.before : type === 'reset' ? options.previousModels : type === 'remove' ? item : undefined;
    const after = props ? props.after : type === 'reset' ? object?.models.slice() : type === 'add' ? item : undefined;
    stack.push(toItem({ type, object, before, after, options: { ...options }, magicFusionIndex: group, op }));
    while (stack.length > this.maxLength) {
      stack.shift();
      this.trimmed++;
    }
    stack.pointer = stack.length - 1;
    if (this.trimmed >= PRUNE_EVERY) {
      this.trimmed = 0;
      this.prune();
    }
  }

  private prune() {
    const parkedSessions: ParkedSession[] = [];
    const liveSessions = new Set<number>([this.session]);
    this.parked.forEach((ref) => {
      const p = ref.deref();
      if (p) {
        parkedSessions.push(p);
        liveSessions.add(p.session);
      } else {
        this.parked.delete(ref);
      }
    });
    const versions: Version[] = [];
    this.versions.forEach((ref) => {
      const version = ref.deref();
      if (version && liveSessions.has(version.session)) versions.push(version);
      else this.versions.delete(ref);
    });
    const keepOps: Op[] = [...this.stack.map((item) => item.attributes.op), ...this.waiting.values()];
    const versionDocs: DocSnapshot[] = versions.map((v) => v.doc);
    parkedSessions.forEach((p) => {
      versionDocs.push(p.doc);
      p.stack.forEach((item) => keepOps.push(item.attributes.op));
      p.waiting.forEach((op) => keepOps.push(op));
    });
    const gone = this.doc.prune(keepOps, versionDocs);
    gone.length && this.onForget(gone);
  }

  /* ---------- going back and forth ---------- */

  isAvailable(type: 'undo' | 'redo') {
    const { stack } = this;
    return type === 'undo' ? stack.pointer > -1 : stack.pointer < stack.length - 1;
  }

  private replay(ops: Op[], back: boolean) {
    this.replaying = true;
    try {
      batch(() => this.doc.replay(ops, back));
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
    this.fresh.clear();
    this.waiting.clear();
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
    this.waiting.clear();
    this.fresh.clear();
    this.prune();
  }

  /* ---------- steps, trials, versions ---------- */

  /** Everything `fn` changes is one step. */
  runGroup<T>(fn: () => T): T {
    if (!this.depth) {
      this.newGroup();
      this.grouped = false;
    }
    this.depth++;
    try {
      return batch(fn);
    } finally {
      this.depth--;
    }
  }

  /** More changes for the last step: what follows from it. */
  extend<T>(fn: () => T): T {
    this.depth++;
    try {
      return batch(fn);
    } finally {
      this.depth--;
    }
  }

  isReplaying() {
    return this.replaying;
  }

  /** Make a change now, decide on it later: `keep` leaves it as one step, `cancel` takes it back without a trace. */
  tryOut(fn: () => void): Trial {
    const { stack } = this;
    const undone = stack.slice(stack.pointer + 1);
    const from = stack.pointer;
    // Changes without a step (a slot's example text making room) go back too.
    const waitingBefore = new Map(this.waiting);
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
        const made = stack.pointer > from && stack[stack.pointer].attributes.magicFusionIndex === step;
        const loose = Array.from(this.waiting.entries()).filter(([id, op]) => waitingBefore.get(id) !== op);
        if (!made && !loose.length) return;
        const ops = made ? stack.slice(from + 1).map((item) => item.attributes.op) : [];
        if (made) {
          stack.length = from + 1;
          stack.pointer = from;
          // What could be redone before it still can.
          stack.push(...undone);
        }
        loose.forEach(([, op]) => ops.push(op));
        this.waiting = waitingBefore;
        // Edits right after it are a new step.
        this.grouped = false;
        this.fresh.clear();
        this.replay(ops, true);
      },
    };
  }

  version(): Version {
    const version: Version = { doc: this.doc.snapshot(), session: this.session };
    this.versions.add(new WeakRef(version));
    return version;
  }

  compare(a: Version, b: Version) {
    return compareSnapshots(a.doc, b.doc);
  }

  /** Back to a version, as one step. False: it's from another email. */
  restore(version: Version): boolean {
    if (version.session !== this.session) return false;
    let ops: Op[] = [];
    this.replaying = true;
    try {
      ops = batch(() => this.doc.restore(version.doc));
    } finally {
      this.replaying = false;
    }
    if (isEmpty(ops)) return true;
    this.runGroup(() => ops.forEach((op) => this.push('restore', null, op, { action: 'restore' }, this.group)));
    this.onReplay('undo');
    return true;
  }

  /**
   * mahMail: park the current document snapshot and undo/redo stack so another
   * email can use the editor without losing this one's history.
   */
  park(): ParkedSession {
    const parked: ParkedSession = {
      doc: this.doc.snapshot(),
      stack: this.stack.slice(),
      pointer: this.stack.pointer,
      waiting: new Map(this.waiting),
      group: this.group,
      session: this.session,
      trimmed: this.trimmed,
    };
    this.parked.add(new WeakRef(parked));
    this.stack.length = 0;
    this.stack.pointer = -1;
    this.trimmed = 0;
    this.session++;
    this.waiting.clear();
    this.fresh.clear();
    this.grouped = false;
    return parked;
  }

  /**
   * mahMail: restore a previously parked session onto the live editor models
   * and reinstate its undo/redo stack verbatim. Returns false if models were cleared.
   */
  adopt(parked: ParkedSession): boolean {
    const rootIds = Object.keys(parked.doc.trees);
    if (rootIds.some((id) => !this.doc.hasModel(id))) return false;
    // Remove from parked set before restoring; caller may re-park later.
    this.parked.forEach((ref) => {
      const v = ref.deref();
      if (!v || v === parked) this.parked.delete(ref);
    });
    this.replaying = true;
    try {
      batch(() => this.doc.restore(parked.doc));
    } finally {
      this.replaying = false;
    }
    this.stack.length = 0;
    this.stack.push(...parked.stack);
    this.stack.pointer = parked.pointer;
    this.waiting = new Map(parked.waiting);
    this.fresh.clear();
    this.group = Math.max(this.group, parked.group);
    this.grouped = false;
    this.trimmed = parked.trimmed;
    this.session = parked.session;
    return true;
  }

  /** mahMail: release a parked session (e.g. evicted from LRU cache) and prune unused models. */
  discardParked(parked: ParkedSession): void {
    this.parked.forEach((ref) => {
      const v = ref.deref();
      if (!v || v === parked) this.parked.delete(ref);
    });
    this.prune();
  }
}
