/**
 * mahMail: the email as one document: a tree of plain nodes with immutable snapshots.
 *
 * The models everyone talks to (`get`, `set`, `components()`…) write here
 * first and tell their listeners after (`state/`):
 *
 *   model.set() / list.add() ──▶ document ──▶ events
 *   undo, cancel, restore    ──▶ document ──▶ the models that must catch up
 *
 * - `records`: one node per model. A component is a tree: its node owns its
 *   children's, and lists its classes. Every other model (CSS rule, page,
 *   selector, data source…) is one.
 * - `lists`: the order of the other lists, as ids.
 *
 * A node keeps its snapshot until something in it changes (`outdate`), so a
 * snapshot is cheap, and two that are the same object are the same email.
 *
 * Nodes are found by the model's `cid`, never by position: the app also
 * changes the tree outside undo (drawn previews, includes), which moves them.
 */
import { isEqual, isFunction } from '../utils/helpers';
import type { Store } from '../state';

export type Props = Record<string, unknown>;

/** A model in the document. `classes` and `props` are replaced, never changed in place: snapshots have them too. */
export interface DocNode {
  id: string;
  /**
   * The model's settings: only those that differ from its type's defaults.
   * Not frozen for real: models hand out these objects.
   */
  props: Props;
  classes: string[];
  children: DocNode[];
  /** The component it is in; none for a root, or one taken out. */
  parent?: DocNode;
  /** As plain data, while nothing in it changed since. */
  snap?: NodeSnapshot;
}

/** A node as plain data. Never changed in place: unchanged parts are shared between snapshots. */
export interface NodeSnapshot {
  id: string;
  props: { data: Props };
  classes: string[];
  children: NodeSnapshot[];
}

/** Everything in the document at one moment: component trees, the other records, and the other lists. */
export interface DocSnapshot {
  trees: Record<string, NodeSnapshot>;
  records: Record<string, NodeSnapshot>;
  lists: Record<string, string[]>;
}

/** `node` is about to change: its snapshot, and those of what it is in, are of the past. */
function outdate(node: DocNode) {
  // One without a snapshot is in none either.
  for (let n: DocNode | undefined = node; n?.snap; n = n.parent) n.snap = undefined;
}

function createNode(id: string, props: Props, classes: string[], children: DocNode[]): DocNode {
  const node: DocNode = { id, props, classes, children };
  children.forEach((c) => (c.parent = node));
  return node;
}

const snapshotOf = (node: DocNode): NodeSnapshot =>
  (node.snap ??= { id: node.id, props: { data: node.props }, classes: node.classes, children: node.children.map(snapshotOf) });

function nodeFrom(snap: NodeSnapshot): DocNode {
  const node = createNode(snap.id, snap.props.data, snap.classes, snap.children.map(nodeFrom));
  node.snap = snap;
  return node;
}

function setProps(node: DocNode, props: Props) {
  outdate(node);
  node.props = props;
}

function insertChild(parent: DocNode, node: DocNode, at: number) {
  outdate(parent);
  parent.children.splice(at, 0, node);
  node.parent = parent;
}

function removeChild(parent: DocNode, at: number): DocNode {
  outdate(parent);
  const [node] = parent.children.splice(at, 1);
  node.parent = undefined;
  return node;
}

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
  /** A component's `cid` (its children), `cid/classes`, or another list's id. */
  id: string;
  before: string[];
  after: string[];
  /** Components that came or went, whole, as they were last seen. */
  nodes: Record<string, NodeSnapshot>;
  /**
   * Going to a version: the components of `after`, as they were then (`nodes`: those of `before`, as
   * they are now). Their models are from another time, and catch up whole.
   */
  later?: Record<string, NodeSnapshot>;
}

export type Op = PropsOp | ListOp;

const CLASSES = '/classes';
const isClasses = (id: string) => id.endsWith(CLASSES);
/** The component a list belongs to. */
export const ownerId = (id: string) => (isClasses(id) ? id.slice(0, -CLASSES.length) : id);

/** State of the view, not of the email; `components` and `classes` are lists of the node. */
const NOT_TRACKED = new Set(['components', 'classes', 'toolbar', 'status', 'open', 'delegate', '_undo', '_undoexc']);

const isComponent = (model: any): boolean => isFunction(model?.components) && !!model.ccid;
const isList = (obj: any): boolean => Array.isArray(obj?.models);
const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);
const idsIn = (coll: any): string[] => coll.models.map((m: any) => m.cid);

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

export class EmailDocument {
  /** The models that are in no component: root components, and all that aren't one. */
  private records: Record<string, DocNode> = {};
  /** The order of the lists that are no component's, as ids. Replaced, never changed in place. */
  private orders: Record<string, string[]> = {};
  /** Nodes in the document, by id. */
  private nodes = new Map<string, DocNode>();
  /** Models by id: also the removed ones, which undo puts back as they were. */
  private models = new Map<string, any>();
  private lists = new Map<string, any>();
  private listIds = new WeakMap<object, string>();
  /** Nodes taken out, to put back as they are: rebuilding a large tree from its snapshot takes longer. */
  private parked = new Map<string, { node: DocNode; misses: number }>();
  /** Writes from models that weren't in the document: a parked node may be out of date after one. */
  private misses = 0;
  private defaults = new WeakMap<Function, Props>();
  /** Being written from the document: that isn't an edit. */
  private projecting: any = null;
  /** Settings changed here that the models don't have yet: what they hold is old. */
  private due = new Map<string, Set<string>>();
  /** The keys set meanwhile. */
  private touched = new Set<string>();
  /** Components the last list change brought in that were never here before. */
  newcomers: string[] = [];

  constructor(private store: Store) {}

  isProjecting(obj: any) {
    return this.projecting === obj;
  }

  touch(keys: string[]) {
    keys.forEach((key) => this.touched.add(key));
  }

  /* ---------- what is in it ---------- */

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
    const { attributes } = model;
    const out: Props = {};
    for (const key in attributes) {
      if (NOT_TRACKED.has(key)) continue;
      const value = attributes[key];
      if (value !== defaults[key] || (value === undefined && !(key in defaults))) out[key] = value;
    }
    return out;
  }

  private bind(list: any, id: string) {
    this.listIds.set(list, id);
    list._store = this.store;
  }

  private classIds(model: any): string[] {
    const list = model.attributes.classes;
    if (!isList(list)) return [];
    list.models.forEach((m: any) => this.models.set(m.cid, m));
    return idsIn(list);
  }

  /** The node of a model, with everything in it. From here on the models write to it. */
  private build(model: any): DocNode {
    const { cid } = model;
    const parked = this.parked.get(cid);
    this.parked.delete(cid);
    // Moved: nothing about it changed on the way.
    if (parked && parked.misses === this.misses) {
      this.learn(parked.node);
      return parked.node;
    }
    model._store = this.store;
    if (!this.models.has(cid)) {
      this.models.set(cid, model);
      this.newcomers.push(cid);
    }
    const props = this.readProps(model);
    let classList: string[] = [];
    let kids: DocNode[] = [];
    if (isComponent(model)) {
      const children = model.components();
      this.bind(children, cid);
      kids = children.models.map((c: any) => this.build(c));
      const { classes } = model.attributes;
      if (isList(classes)) this.bind(classes, cid + CLASSES);
      classList = this.classIds(model);
    }
    const node = createNode(cid, props, classList, kids);
    this.nodes.set(cid, node);
    return node;
  }

  /** Follow a model. Components come with their tree, so only a root one needs it. */
  trackModel(model: any) {
    if (this.nodes.has(model.cid)) return;
    this.records[model.cid] = this.build(model);
    // The page's <head> is a tree of its own, kept as a setting of the wrapper.
    const head = isComponent(model) && model.get('head');
    if (isComponent(head)) this.trackModel(head);
  }

  trackList(list: any, id: string) {
    // A component's own lists come with its node.
    if (this.listIds.has(list) || isComponent(list.parent)) return;
    this.bind(list, id);
    this.lists.set(id, list);
    list.models.forEach((m: any) => this.trackModel(m));
    this.orders[id] = idsIn(list);
  }

  untrackList(list: any) {
    const id = this.listIds.get(list);
    if (!id || !this.lists.has(id)) return;
    this.listIds.delete(list);
    this.lists.delete(id);
    delete this.orders[id];
  }

  has(id: string) {
    return this.nodes.has(id);
  }

  /** mahMail: whether the live model for `id` is still retained (active or parked). */
  hasModel(id: string) {
    return this.models.has(id);
  }

  /** The current value of `keys` (without those that have their default). */
  valuesOf(id: string, keys: string[]): Props {
    const data = this.nodes.get(id)!.props;
    const out: Props = {};
    keys.forEach((key) => key in data && (out[key] = data[key]));
    return out;
  }

  listOf(id: string): string[] {
    if (isClasses(id)) return this.nodes.get(ownerId(id))?.classes.slice() || [];
    const node = this.lists.has(id) ? undefined : this.nodes.get(id);
    return node ? node.children.map((n) => n.id) : (this.orders[id] || []).slice();
  }

  /* ---------- models write to it ---------- */

  /** `keys` of a model were set. Undefined: nothing new, or the model isn't in the document. */
  writeProps(model: any, keys: string[]): PropsOp | undefined {
    const node = this.nodes.get(model.cid);
    if (!node) return void this.misses++;
    const data = node.props;
    const tree = isComponent(model);
    const now: Props = tree ? model.attributes : this.readProps(model);
    const defaults = tree ? this.defaultsOf(model) : {};
    // Other models may store it under another name, or not at all.
    const candidates = tree ? keys : Array.from(new Set([...Object.keys(data), ...Object.keys(now)]));
    const due = this.due.get(model.cid);
    const op: PropsOp = { kind: 'props', id: model.cid, keys: [], before: {}, after: {} };
    const next = { ...data };
    candidates.forEach((key) => {
      if ((tree && NOT_TRACKED.has(key)) || due?.has(key)) return;
      const value = now[key];
      const own = key in now && (value !== defaults[key] || (value === undefined && !(key in defaults)));
      const had = key in data;
      if (own === had && (!own || data[key] === value || isEqual(data[key], value))) return;
      op.keys.push(key);
      if (had) op.before[key] = data[key];
      if (own) op.after[key] = next[key] = value;
      else delete next[key];
    });
    if (!op.keys.length) return;
    setProps(node, next);
    return op;
  }

  /** A component got another list of classes or children: follow that one. */
  rebind(model: any, key: 'classes' | 'components'): any {
    const list = model.attributes[key];
    if (!this.nodes.has(model.cid) || !isList(list)) return;
    const id = key === 'classes' ? model.cid + CLASSES : model.cid;
    if (this.listIds.get(list) === id) return;
    this.bind(list, id);
    return list;
  }

  /** A list changed. Undefined: same items in the same order, or it isn't in the document. */
  writeList(list: any): ListOp | undefined {
    const id = this.listIds.get(list);
    if (!id) return;
    const own = !this.lists.has(id);
    if (own && !this.nodes.has(ownerId(id))) return void this.misses++;
    const before = this.listOf(id);
    const after = idsIn(list);
    if (sameIds(before, after)) return;
    this.newcomers = [];
    const nodes: Record<string, NodeSnapshot> = {};
    if (!own) list.models.forEach((m: any) => this.trackModel(m));
    else if (isClasses(id)) list.models.forEach((m: any) => this.models.set(m.cid, m));
    const byId = new Map<string, any>(list.models.map((m: any) => [m.cid, m]));
    this.putList(id, after, nodes, (cid) => this.build(byId.get(cid)));
    return { kind: 'list', id, before, after, nodes };
  }

  /* ---------- the document itself ---------- */

  private forget(node: DocNode) {
    if (this.nodes.get(node.id) === node) this.nodes.delete(node.id);
    node.children.forEach((c) => this.forget(c));
  }

  /** Out of the component each is in: this node, and all in it, is about to go somewhere else. */
  private detach({ id, children }: NodeSnapshot) {
    const node = this.nodes.get(id);
    if (node?.parent) {
      this.forget(node);
      removeChild(node.parent, node.parent.children.indexOf(node));
    }
    children.forEach((c) => this.detach(c));
  }

  private learn(node: DocNode) {
    this.nodes.set(node.id, node);
    node.children.forEach((c) => this.learn(c));
  }

  private putList(id: string, target: string[], nodes: Record<string, NodeSnapshot>, make: (id: string, taken?: NodeSnapshot) => DocNode | undefined) {
    if (isClasses(id)) {
      const owner = this.nodes.get(ownerId(id))!;
      outdate(owner);
      owner.classes = target.slice();
      return;
    }
    if (this.lists.has(id)) {
      this.orders[id] = target.slice();
      return;
    }
    const parent = this.nodes.get(id)!;
    const taken = new Set<string>();
    reorder(
      () => parent.children.map((n) => n.id),
      target,
      (cid, at) => {
        const node = make(cid, taken.has(cid) ? nodes[cid] : undefined);
        if (!node) return;
        insertChild(parent, node, at);
        nodes[cid] = snapshotOf(node);
      },
      (cid) => {
        const node = removeChild(parent, parent.children.findIndex((n) => n.id === cid));
        nodes[cid] = snapshotOf(node);
        taken.add(cid);
        this.forget(node);
        this.parked.set(cid, { node, misses: this.misses });
      },
    );
  }

  /** Apply one change to the document, back or forth. False: what it's about is gone. */
  private apply(op: Op, back: boolean): boolean {
    if (op.kind === 'props') {
      const node = this.nodes.get(op.id);
      if (!node) return false;
      const to = back ? op.before : op.after;
      const props = { ...node.props };
      op.keys.forEach((key) => (key in to ? (props[key] = to[key]) : delete props[key]));
      setProps(node, props);
      return true;
    }
    if (!this.lists.has(op.id) && !this.nodes.has(ownerId(op.id))) return false;
    const [from, to] = back ? [op.after, op.before] : [op.before, op.after];
    const current = this.listOf(op.id);
    let target = to;
    if (!op.later && !sameIds(current, from)) {
      // Changed outside undo since: take only this change's items in and out.
      target = current.filter((id) => to.includes(id) || !from.includes(id));
      to.forEach((id, i) => !from.includes(id) && !target.includes(id) && target.splice(Math.min(i, target.length), 0, id));
    }
    const nodes = (!back && op.later) || op.nodes;
    // What goes out is remembered as it is now: that's how it comes back.
    this.putList(op.id, target, op.later ? {} : nodes, (cid, taken) => {
      const snap = taken || nodes[cid];
      if (!snap) return;
      this.detach(snap);
      const parked = this.parked.get(cid)?.node;
      this.parked.delete(cid);
      const node = parked && snapshotOf(parked) === snap ? parked : nodeFrom(snap);
      this.learn(node);
      return node;
    });
    return true;
  }

  /* ---------- models catch up with it ---------- */

  /** Undo (`back`) or redo changes: all of them in the document, then each model once. */
  replay(ops: Op[], back: boolean) {
    const props = (this.due = new Map<string, Set<string>>());
    const lists = new Set<string>();
    const dated: string[] = [];
    (back ? ops.slice().reverse() : ops).forEach((op) => {
      if (!this.apply(op, back)) return;
      if (op.kind === 'list') {
        lists.add(op.id);
        if (op.later && !isClasses(op.id) && !this.lists.has(op.id)) dated.push(...(back ? op.before : op.after));
      } else op.keys.forEach((key) => (props.get(op.id) || props.set(op.id, new Set()).get(op.id)!).add(key));
    });
    const inside = new Set<DocNode>();
    const collect = (node?: DocNode) => {
      if (!node || inside.has(node)) return;
      inside.add(node);
      lists.add(node.id).add(node.id + CLASSES);
      node.children.forEach(collect);
    };
    dated.forEach((id) => collect(this.nodes.get(id)));
    this.projectLists(lists);
    inside.forEach(({ id, props: data }) => {
      const now = this.readProps(this.models.get(id));
      const keys = Object.keys({ ...data, ...now }).filter((key) => key in data !== key in now || !isEqual(data[key], now[key]));
      if (keys.length) props.set(id, new Set([...(props.get(id) || []), ...keys]));
    });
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

  private listFor(id: string) {
    if (this.lists.has(id)) return this.lists.get(id);
    if (!this.nodes.has(ownerId(id))) return;
    const owner = this.models.get(ownerId(id));
    return isClasses(id) ? owner?.get('classes') : owner?.components();
  }

  private projectLists(ids: Set<string>) {
    const todo = Array.from(ids, (id) => ({ id, list: this.listFor(id) })).filter((t) => t.list);
    const opts = { fromUndo: true } as any;
    // Out of every list first: a moved component can't be in two.
    const incoming = new Set<string>();
    todo.forEach(({ id, list }) => !isClasses(id) && this.listOf(id).forEach((cid) => !list.get(cid) && incoming.add(cid)));
    todo.forEach(({ id, list }) => {
      const wanted = new Set(this.listOf(id));
      const gone = list.models.filter((m: any) => !wanted.has(m.cid));
      if (gone.length && (gone.length < list.length || gone.some((m: any) => incoming.has(m.cid)))) this.write(list, () => list.remove(gone, { ...opts }));
    });
    // Also when it's still in a component that left the email itself (a version from before it moved there).
    const known = new Set(todo.map((t) => t.list));
    incoming.forEach((cid) => {
      const model = this.models.get(cid);
      const holder = model?.collection;
      if (!holder?.parent || known.has(holder)) return;
      this.write(holder, () => holder.remove(model, { ...opts }));
      this.misses++;
    });
    todo.forEach(({ id, list }) => {
      const target = this.listOf(id);
      this.write(list, () => {
        // Nothing stays (retyped text): replace it all at once.
        if (!list.models.some((m: any) => target.includes(m.cid))) {
          if (list.length || target.length) list.reset(target.map((cid) => this.models.get(cid)).filter(Boolean), { ...opts });
          return;
        }
        reorder(
          () => idsIn(list),
          target,
          (cid, at) => list.add(this.models.get(cid), { ...opts, at }),
          (cid) => list.remove(this.models.get(cid), { ...opts, temporary: true }),
        );
      });
    });
  }

  private projectProps(id: string, keys: Set<string>) {
    this.due.delete(id);
    const node = this.nodes.get(id);
    const model = this.models.get(id);
    if (!node || !model) return;
    const { props } = node;
    const defaults = this.freshDefaults(model);
    const values: Props = {};
    const unset: Props = {};
    keys.forEach((key) => {
      if (key in props) values[key] = props[key];
      else if (key in defaults) values[key] = defaults[key];
      else unset[key] = undefined;
    });
    const outer = this.touched;
    const touched = (this.touched = new Set());
    this.write(model, () => {
      if (Object.keys(unset).length) model.set(unset, { unset: true });
      if (Object.keys(values).length) model.set(values);
    });
    this.touched = outer;
    // What its listeners set in turn isn't a step of its own.
    this.writeProps(model, Array.from(touched));
  }

  /* ---------- versions ---------- */

  /** Everything, now. Cheap: unchanged parts are shared with earlier snapshots. */
  snapshot(): DocSnapshot {
    const out: DocSnapshot = { trees: {}, records: {}, lists: { ...this.orders } };
    Object.keys(this.records).forEach((id) => {
      (isComponent(this.models.get(id)) ? out.trees : out.records)[id] = snapshotOf(this.records[id]);
    });
    return out;
  }

  /** Take the document and the models to `target`. Returns the changes that did it. */
  restore(target: DocSnapshot): Op[] {
    const ops: Op[] = [];
    const byId = (list: NodeSnapshot[]) => Object.fromEntries(list.map((n) => [n.id, n]));
    const list = (id: string, before: string[], after: string[], from: NodeSnapshot[] = [], to: NodeSnapshot[] = []) => {
      if (!sameIds(before, after)) ops.push({ kind: 'list', id, before: before.slice(), after: after.slice(), nodes: byId(from), later: byId(to) });
    };
    const visit = (snap: NodeSnapshot) => {
      const node = this.nodes.get(snap.id);
      if (!node) return;
      const now = snapshotOf(node);
      if (now === snap) return;
      const [before, after] = [now.props.data, snap.props.data];
      const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).filter(
        (key) => key in before !== key in after || !isEqual(before[key], after[key]),
      );
      if (keys.length) ops.push({ kind: 'props', id: snap.id, keys, before, after });
      list(snap.id + CLASSES, now.classes, snap.classes);
      const from = now.children.map((c) => c.id);
      list(snap.id, from, snap.children.map((c) => c.id), now.children, snap.children);
      snap.children.forEach((c) => from.includes(c.id) && visit(c));
    };
    Object.keys(target.lists).forEach((id) => this.lists.has(id) && list(id, this.listOf(id), target.lists[id]));
    Object.values(target.records).forEach(visit);
    Object.values(target.trees).forEach(visit);
    this.replay(ops, false);
    return ops;
  }

  /** Forget removed models nothing can bring back any more: no change in `keep`, no version. Returns them. */
  prune(keep: Op[], versions: DocSnapshot[]): any[] {
    const wanted = new Set<string>();
    const seen = new Set<NodeSnapshot>();
    const walk = (n: NodeSnapshot) => {
      if (seen.has(n)) return;
      seen.add(n);
      wanted.add(n.id);
      n.classes.forEach((id) => wanted.add(id));
      n.children.forEach(walk);
    };
    const ids = (list: string[]) => list.forEach((id) => wanted.add(id));
    keep.forEach((op) => {
      if (op.kind !== 'list') return;
      Object.values(op.nodes).forEach(walk);
      if (op.later) Object.values(op.later).forEach(walk);
      ids(op.before);
      ids(op.after);
    });
    versions.forEach((v) => {
      Object.values(v.trees).forEach(walk);
      Object.values(v.records).forEach(walk);
      Object.values(v.lists).forEach(ids);
    });
    this.nodes.forEach((node) => ids(node.classes));
    const gone: any[] = [];
    this.models.forEach((model, id) => {
      if (this.nodes.has(id) || wanted.has(id)) return;
      this.models.delete(id);
      gone.push(model);
    });
    this.parked.forEach((_n, id) => !wanted.has(id) && this.parked.delete(id));
    return gone;
  }

  clear() {
    this.records = {};
    this.orders = {};
    this.listIds = new WeakMap();
    [this.nodes, this.models, this.lists, this.parked].forEach((m) => m.clear());
  }
}

/** What differs between two snapshots: ids of components added, removed, and changed (settings, classes or order). */
export function compareSnapshots(a: DocSnapshot, b: DocSnapshot) {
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
  const [from, to] = [index(a.trees, b.trees), index(b.trees, a.trees)];
  const childIds = (n: NodeSnapshot) => n.children.map((c) => c.id);
  to.forEach((n, id) => {
    const old = from.get(id);
    if (!old) out.added.push(id);
    else if (old !== n && (!isEqual(old.props.data, n.props.data) || !sameIds(old.classes, n.classes) || !sameIds(childIds(old), childIds(n)))) {
      out.changed.push(id);
    }
  });
  from.forEach((_n, id) => !to.has(id) && out.removed.push(id));
  return out;
}
