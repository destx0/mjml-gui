/**
 * mahMail: the tracked state as a mobx-keystone document.
 *
 * Blocks keep their Backbone-style API (`get`, `set`, `components()`…): the
 * views, panels and plugins talk to those models. This document is the record
 * of what they hold, and what undo, previews and versions work on:
 *
 *   models ──events──▶ document          (`syncProps`, `syncList`)
 *   models ◀─project── document          (undo, redo, cancel, restore)
 *
 * - `records`: one node per tracked model. A component is a tree: its node
 *   owns its children's. Every other model (CSS rule, page, selector…) is one.
 * - `lists`: the order of the other tracked collections, as ids.
 *
 * Nodes are found by the model's `cid`, never by position: the app also
 * changes the tree outside undo (drawn previews, includes), which moves them.
 */
import { isEqual, isFunction } from 'underscore';
import {
  Frozen,
  FrozenCheckMode,
  Model as KeystoneModel,
  ModelAutoTypeCheckingMode,
  fromSnapshot,
  frozen,
  getParent,
  getSnapshot,
  model as keystoneModel,
  prop,
  runUnprotected,
  setGlobalConfig,
} from 'mobx-keystone';

setGlobalConfig({ modelAutoTypeChecking: ModelAutoTypeCheckingMode.AlwaysOff });

export type Props = Record<string, unknown>;

/**
 * A model's settings: only those that differ from its type's defaults, as one
 * value (cheaper to create than one observable each). Not frozen for real:
 * models hand out these objects.
 */
const wrap = (props: Props): Frozen<Props> => frozen(props, FrozenCheckMode.Off);

export interface DocNode {
  id: string;
  props: Frozen<Props>;
  children: DocNode[];
}

/** A node as plain data. Never changed in place: unchanged parts are shared between snapshots. */
export interface NodeSnapshot {
  id: string;
  props: { data: Props };
  children: NodeSnapshot[];
}

const NodeModel = keystoneModel('mah/Node')(
  class extends KeystoneModel({
    id: prop<string>(),
    props: prop<Frozen<Props>>(),
    children: prop<DocNode[]>(() => []),
  }) {},
);

const RootModel = keystoneModel('mah/Document')(
  class extends KeystoneModel({
    records: prop<Record<string, DocNode>>(() => ({})),
    lists: prop<Record<string, string[]>>(() => ({})),
  }) {},
);

const createNode = (data: DocNode) => new NodeModel(data) as DocNode;
const snapshotOf = (node: DocNode) => getSnapshot(node) as unknown as NodeSnapshot;
const nodeFrom = (snap: NodeSnapshot) => fromSnapshot(snap as any) as unknown as DocNode;

/** The settings of one model that changed. A key missing from a side has its default there. */
export interface PropsOp {
  kind: 'props';
  id: string;
  keys: string[];
  before: Props;
  after: Props;
}

/** Items added to, removed from or moved within a list. */
export interface ListOp {
  kind: 'list';
  id: string;
  before: string[];
  after: string[];
  /** Components that came or went, whole. */
  nodes: Record<string, NodeSnapshot>;
}

export type Op = PropsOp | ListOp;

/** State of the view, not of the email; `components` and `classes` are tracked as lists. */
const NOT_TRACKED = new Set(['components', 'classes', 'traits', 'toolbar', 'status', 'open', 'delegate', 'dataResolverWatchers', '_undo', '_undoexc']);

const isComponent = (model: any): boolean => isFunction(model?.components) && !!model.ccid;
/** The component a `components()` collection belongs to (undefined: any other collection). */
const ownerOf = (coll: any): any => (coll?.parent && isComponent(coll.parent) ? coll.parent : undefined);
const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

/** Turn `current` into `target` with few inserts and removals (a moved item is taken out and put back). */
function reorder(current: () => string[], target: string[], insert: (id: string, at: number) => void, remove: (id: string) => void) {
  const wanted = new Set(target);
  current().forEach((id) => !wanted.has(id) && remove(id));
  const now = current();
  target.forEach((id, i) => {
    if (now[i] === id) return;
    if (now[i + 1] === id) {
      // The item before it moved further down.
      remove(now[i]);
      now.splice(i, 1);
      return;
    }
    const at = now.indexOf(id, i);
    if (at >= 0) {
      remove(id);
      now.splice(at, 1);
    }
    insert(id, i);
    now.splice(i, 0, id);
  });
}

export class TrackedDocument {
  readonly root = new RootModel({});
  /** Nodes in the document, by id. */
  private nodes = new Map<string, DocNode>();
  /** Models by id: also the removed ones, which undo puts back as they were. */
  private models = new Map<string, any>();
  private collections = new Map<string, any>();
  /** Nodes taken out, to put back as they are: rebuilding a large tree from its snapshot takes longer. */
  private parked = new Map<string, DocNode>();
  private defaults = new WeakMap<Function, Props>();
  /** Being written from the document: its own events are not edits. */
  private projecting: any = null;

  isProjecting(obj: any) {
    return this.projecting === obj;
  }

  /* ---------- models → document ---------- */

  private defaultsOf(model: any): Props {
    const type = model.constructor;
    let defaults = this.defaults.get(type);
    if (!defaults) this.defaults.set(type, (defaults = this.freshDefaults(model)));
    return defaults;
  }

  private freshDefaults(model: any): Props {
    if (!isComponent(model)) return {};
    return (isFunction(model.defaults) ? model.defaults() : model.defaults) || {};
  }

  private readProps(model: any): Props {
    if (!isComponent(model)) return model.toJSON({ fromUndo: true });
    const defaults = this.defaultsOf(model);
    const out: Props = {};
    for (const key in model.attributes) {
      if (NOT_TRACKED.has(key)) continue;
      const value = model.attributes[key];
      if (value !== defaults[key] || (value === undefined && !(key in defaults))) out[key] = value;
    }
    return out;
  }

  /** The snapshot of a model, with everything in it, registered under its id. */
  private build(model: any): DocNode {
    this.models.set(model.cid, model);
    const children = isComponent(model) ? model.components().models.map((c: any) => this.build(c)) : [];
    const node = createNode({ id: model.cid, props: wrap(this.readProps(model)), children });
    this.nodes.set(model.cid, node);
    return node;
  }

  /** Follow a model. Components come with their tree, so only a root one needs it. */
  trackModel(model: any) {
    if (this.nodes.has(model.cid)) return;
    runUnprotected(() => {
      this.root.records[model.cid] = this.build(model);
    });
    // The page's <head> is a tree of its own, kept as a setting of the wrapper.
    const head = isComponent(model) && model.get('head');
    if (isComponent(head)) this.trackModel(head);
  }

  trackCollection(coll: any, id: string) {
    // A component's children come with its node.
    if (ownerOf(coll)) return;
    this.collections.set(id, coll);
    // Empty ones are written on their first change: there is one per component.
    if (coll.length) {
      coll.models.forEach((m: any) => this.trackModel(m));
      runUnprotected(() => {
        this.root.lists[id] = coll.models.map((m: any) => m.cid);
      });
    }
  }

  untrackCollection(id: string) {
    this.collections.delete(id);
    if (this.root.lists[id]) runUnprotected(() => delete this.root.lists[id]);
  }

  /** The model's settings, now, into the document. `only`: just these keys. */
  syncProps(model: any, only?: string[]): PropsOp | undefined {
    const node = this.nodes.get(model.cid);
    if (!node) return;
    const before = node.props.data;
    const now = this.readProps(model);
    const keys = (only || Array.from(new Set([...Object.keys(before), ...Object.keys(now)]))).filter(
      (key) => key in before !== key in now || (before[key] !== now[key] && !isEqual(before[key], now[key])),
    );
    if (!keys.length) return;
    let after = now;
    if (only) {
      after = { ...before };
      keys.forEach((key) => (key in now ? (after[key] = now[key]) : delete after[key]));
    }
    runUnprotected(() => (node.props = wrap(after)));
    return { kind: 'props', id: model.cid, keys, before, after };
  }

  /** The collection's items and their order, now, into the document. */
  syncList(coll: any, id: string): ListOp | undefined {
    const owner = ownerOf(coll);
    const listId = owner ? owner.cid : id;
    if (owner && !this.nodes.has(owner.cid)) return;
    const before = this.idsOf(listId, !!owner);
    const after = coll.models.map((m: any) => m.cid);
    if (sameIds(before, after)) return;
    const nodes: Record<string, NodeSnapshot> = {};
    const byId = new Map<string, any>(coll.models.map((m: any) => [m.cid, m]));
    if (!owner) coll.models.forEach((m: any) => this.trackModel(m));
    this.writeList(listId, !!owner, after, nodes, (cid) => this.build(byId.get(cid)));
    return { kind: 'list', id: listId, before, after, nodes };
  }

  /* ---------- the document ---------- */

  private idsOf(id: string, tree: boolean): string[] {
    if (!tree) return (this.root.lists[id] || []).slice();
    return this.nodes.get(id)?.children.map((n) => n.id) || [];
  }

  private forget(node: NodeSnapshot) {
    this.nodes.delete(node.id);
    node.children.forEach((c) => this.forget(c));
  }

  /** Out of the component it is in: it's about to go into another one. */
  private detach(id: string) {
    const node = this.nodes.get(id);
    const list = node && (getParent(node as any) as DocNode[] | undefined);
    if (!node || !Array.isArray(list)) return;
    this.forget(snapshotOf(node));
    list.splice(list.indexOf(node), 1);
  }

  private learn(node: DocNode) {
    this.nodes.set(node.id, node);
    node.children.forEach((c) => this.learn(c));
  }

  private writeList(id: string, tree: boolean, target: string[], nodes: Record<string, NodeSnapshot>, make: (id: string, taken?: NodeSnapshot) => DocNode | undefined) {
    runUnprotected(() => {
      if (!tree) {
        this.root.lists[id] = target.slice();
        return;
      }
      const list = this.nodes.get(id)!.children;
      reorder(
        () => list.map((n) => n.id),
        target,
        (cid, at) => {
          const node = make(cid, nodes[cid]);
          if (!node) return;
          list.splice(at, 0, node);
          nodes[cid] = snapshotOf(node);
        },
        (cid) => {
          const at = list.findIndex((n) => n.id === cid);
          const node = list[at];
          nodes[cid] = snapshotOf(node);
          this.forget(nodes[cid]);
          list.splice(at, 1);
          this.parked.set(cid, node);
        },
      );
    });
  }

  /** Apply one change to the document, back or forth. Returns what the models must catch up with. */
  private apply(op: Op, back: boolean): Op | undefined {
    if (op.kind === 'props') {
      const node = this.nodes.get(op.id);
      if (!node) return;
      const to = back ? op.before : op.after;
      const props = { ...node.props.data };
      op.keys.forEach((key) => (key in to ? (props[key] = to[key]) : delete props[key]));
      runUnprotected(() => (node.props = wrap(props)));
      return op;
    }
    const tree = this.nodes.has(op.id);
    if (!tree && !this.collections.has(op.id)) return;
    const [from, to] = back ? [op.after, op.before] : [op.before, op.after];
    const current = this.idsOf(op.id, tree);
    let target = to;
    if (!sameIds(current, from)) {
      // Changed outside undo since: take only this change's items in and out.
      target = current.filter((id) => to.includes(id) || !from.includes(id));
      to.forEach((id, i) => !from.includes(id) && !target.includes(id) && target.splice(Math.min(i, target.length), 0, id));
    }
    this.writeList(op.id, tree, target, {}, (cid, taken) => {
      this.detach(cid);
      const snap = taken || op.nodes[cid];
      if (!snap) return;
      const parked = this.parked.get(cid);
      this.parked.delete(cid);
      const node = parked && snapshotOf(parked) === snap ? parked : nodeFrom(snap);
      this.learn(node);
      return node;
    });
    return op;
  }

  /* ---------- document → models ---------- */

  /** Undo (`back`) or redo changes: all of them in the document, then each model once. */
  replay(ops: Op[], back: boolean) {
    const props = new Map<string, Set<string>>();
    const lists = new Set<string>();
    (back ? ops.slice().reverse() : ops).forEach((op) => {
      if (!this.apply(op, back)) return;
      if (op.kind === 'list') lists.add(op.id);
      else op.keys.forEach((key) => (props.get(op.id) || props.set(op.id, new Set()).get(op.id)!).add(key));
    });
    this.projectLists(lists);
    props.forEach((keys, id) => this.projectProps(id, keys));
  }

  private write(obj: any, fn: () => void) {
    const outer = this.projecting;
    this.projecting = obj;
    try {
      fn();
    } finally {
      this.projecting = outer;
    }
  }

  private projectLists(ids: Set<string>) {
    const todo = Array.from(ids, (id) => {
      const coll = this.nodes.has(id) ? this.models.get(id)?.components() : this.collections.get(id);
      return { id, coll, tree: !!ownerOf(coll) };
    }).filter((t) => t.coll);
    const opts = { fromUndo: true } as any;
    // Out of every list first: a moved component can't be in two.
    todo.forEach(({ id, coll, tree }) => {
      const wanted = new Set(this.idsOf(id, tree));
      const gone = coll.models.filter((m: any) => !wanted.has(m.cid));
      if (gone.length && gone.length < coll.length) this.write(coll, () => coll.remove(gone, { ...opts }));
    });
    todo.forEach(({ id, coll, tree }) => {
      const target = this.idsOf(id, tree);
      this.write(coll, () => {
        // Nothing stays (retyped text): replace it all at once.
        if (!coll.models.some((m: any) => target.includes(m.cid))) {
          if (coll.length || target.length) coll.reset(target.map((cid) => this.models.get(cid)).filter(Boolean), { ...opts });
          return;
        }
        reorder(
          () => coll.models.map((m: any) => m.cid),
          target,
          (cid, at) => coll.add(this.models.get(cid), { ...opts, at }),
          (cid) => coll.remove(this.models.get(cid), { ...opts, temporary: true }),
        );
      });
    });
  }

  private projectProps(id: string, keys: Set<string>) {
    const node = this.nodes.get(id);
    const model = this.models.get(id);
    if (!node || !model) return;
    const props = node.props.data;
    const defaults = this.freshDefaults(model);
    const values: Props = {};
    const unset: Props = {};
    keys.forEach((key) => {
      if (key in props) values[key] = props[key];
      else if (key in defaults) values[key] = defaults[key];
      else unset[key] = undefined;
    });
    this.write(model, () => {
      if (Object.keys(unset).length) model.set(unset, { unset: true });
      if (Object.keys(values).length) model.set(values);
    });
    // What its listeners set in turn isn't a step of its own.
    this.syncProps(model);
  }

  /* ---------- versions ---------- */

  /** The component trees, now. Cheap: unchanged parts are shared with earlier snapshots. */
  snapshot(): Record<string, NodeSnapshot> {
    const out: Record<string, NodeSnapshot> = {};
    Object.keys(this.root.records).forEach((id) => {
      if (isComponent(this.models.get(id))) out[id] = snapshotOf(this.root.records[id]);
    });
    return out;
  }

  /** The changes that take the document to `target`, already applied to it (`replay` shows them). */
  restore(target: Record<string, NodeSnapshot>): Op[] {
    const ops: Op[] = [];
    const visit = (snap: NodeSnapshot) => {
      const node = this.nodes.get(snap.id);
      if (!node) return;
      const now = snapshotOf(node);
      if (now === snap) return;
      const [before, after] = [now.props.data as Props, snap.props.data as Props];
      const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).filter(
        (key) => key in before !== key in after || !isEqual(before[key], after[key]),
      );
      if (keys.length) ops.push({ kind: 'props', id: snap.id, keys, before, after });
      const [from, to] = [now.children.map((c) => c.id), snap.children.map((c) => c.id)];
      if (!sameIds(from, to)) {
        const nodes: Record<string, NodeSnapshot> = {};
        [...now.children, ...snap.children].forEach((c) => (nodes[c.id] = c));
        ops.push({ kind: 'list', id: snap.id, before: from, after: to, nodes });
      }
      snap.children.forEach((c) => from.includes(c.id) && visit(c));
    };
    Object.values(target).forEach(visit);
    this.replay(ops, false);
    return ops;
  }

  /** Forget removed models nothing can bring back any more. */
  prune(keep: Op[]) {
    const wanted = new Set<string>();
    const walk = (n: NodeSnapshot) => {
      wanted.add(n.id);
      n.children.forEach(walk);
    };
    keep.forEach((op) => {
      if (op.kind !== 'list') return;
      Object.values(op.nodes).forEach(walk);
      op.before.forEach((id) => wanted.add(id));
    });
    this.models.forEach((_m, id) => !this.nodes.has(id) && !wanted.has(id) && this.models.delete(id));
    this.parked.forEach((_n, id) => !wanted.has(id) && this.parked.delete(id));
  }

  clear() {
    runUnprotected(() => {
      Object.keys(this.root.records).forEach((id) => delete this.root.records[id]);
      Object.keys(this.root.lists).forEach((id) => delete this.root.lists[id]);
    });
    [this.nodes, this.models, this.collections, this.parked].forEach((m) => m.clear());
  }
}

/** What differs between two snapshots: ids of components added, removed, and changed (settings or order). */
export function compareSnapshots(a: Record<string, NodeSnapshot>, b: Record<string, NodeSnapshot>) {
  const out = { added: [] as string[], removed: [] as string[], changed: [] as string[] };
  const index = (trees: Record<string, NodeSnapshot>, other: Record<string, NodeSnapshot>) => {
    const map = new Map<string, NodeSnapshot>();
    const same = new Set(Object.values(other));
    const walk = (n: NodeSnapshot) => {
      map.set(n.id, n);
      n.children.forEach(walk);
    };
    Object.values(trees).forEach((n) => !same.has(n) && walk(n));
    return map;
  };
  const [from, to] = [index(a, b), index(b, a)];
  to.forEach((n, id) => {
    const old = from.get(id);
    if (!old) out.added.push(id);
    else if (old !== n && (!isEqual(old.props.data, n.props.data) || !sameIds(old.children.map((c) => c.id), n.children.map((c) => c.id)))) out.changed.push(id);
  });
  from.forEach((_n, id) => !to.has(id) && out.removed.push(id));
  return out;
}
