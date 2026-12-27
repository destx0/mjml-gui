/**
 * This module allows to manage the stack of changes applied in canvas.
 * Once the editor is instantiated you can use its API. Before using these methods you should get the module from the instance
 *
 * ```js
 * const um = editor.UndoManager;
 * ```
 *
 * * [getConfig](#getconfig)
 * * [add](#add)
 * * [remove](#remove)
 * * [removeAll](#removeall)
 * * [start](#start)
 * * [stop](#stop)
 * * [undo](#undo)
 * * [undoAll](#undoall)
 * * [redo](#redo)
 * * [redoAll](#redoall)
 * * [hasUndo](#hasundo)
 * * [hasRedo](#hasredo)
 * * [getStack](#getstack)
 * * [clear](#clear)
 *
 * @module UndoManager
 */
import { unique, times } from 'underscore';
import { Module } from '../abstract';
import EditorModel from '../editor/model/Editor';
import defConfig, { UndoManagerConfig } from './config';
import { EditorEvents } from '../editor/types';
import History, { ParkedSession, Trial, Version } from './history';

export type { ParkedSession, Trial, Version } from './history';

export enum UndoManagerEvents {
  addBefore = 'um:add:before',
  removeBefore = 'um:remove:before',
  removeAllBefore = 'um:removeAll:before',
}

export interface UndoGroup {
  index: number;
  actions: any[];
  labels: string[];
}

export default class UndoManagerModule extends Module<UndoManagerConfig & { name?: string; _disable?: boolean }> {
  beforeCache?: any;
  um: History;
  events = UndoManagerEvents;

  constructor(em: EditorModel) {
    super(em, 'UndoManager', defConfig());

    if (this.config._disable) {
      this.config.maximumStackLength = 0;
    }

    this.um = new History(
      this.config.maximumStackLength!,
      (type) => {
        em.getSelectedAll().map((c) => c.trigger('rerender:layer'));
        em.trigger(type === 'undo' ? EditorEvents.undo : EditorEvents.redo);
      },
      (models) => {
        // Undone components stay listed by id, for redo.
        const byId = em.Components?.allById() || {};
        models.forEach((model) => {
          const id = model.getId?.();
          if (byId[id] === model) delete byId[id];
        });
      },
    );
  }

  get isDisabled() {
    return !!this.config._disable;
  }

  postLoad() {
    const { config, em } = this;
    config.trackSelection && !this.isDisabled && em && this.add(em.get('selected'));
  }

  /**
   * Get configuration object
   * @name getConfig
   * @function
   * @return {Object}
   */

  /**
   * Add an entity (Model/Collection) to track
   * Note: New Components and CSSRules will be added automatically
   * @param {Model|Collection} entity Entity to track
   * @return {this}
   * @example
   * um.add(someModelOrCollection);
   */
  add(entity: any) {
    this.em.trigger(this.events.addBefore, entity);
    if (this.isDisabled) return this;
    this.um.register(entity);
    return this;
  }

  /**
   * Remove and stop tracking the entity (Model/Collection)
   * @param {Model|Collection} entity Entity to remove
   * @return {this}
   * @example
   * um.remove(someModelOrCollection);
   */
  remove(entity: any) {
    this.em.trigger(this.events.removeBefore, entity);
    if (this.isDisabled) return this;
    this.um.unregister(entity);
    return this;
  }

  /**
   * Remove all entities
   * @return {this}
   * @example
   * um.removeAll();
   */
  removeAll() {
    this.em.trigger(this.events.removeAllBefore);
    if (this.isDisabled) return this;
    this.um.unregisterAll();
    return this;
  }

  /**
   * Start/resume tracking changes
   * @return {this}
   * @example
   * um.start();
   */
  start() {
    this.um.startTracking();
    return this;
  }

  /**
   * Stop tracking changes
   * @return {this}
   * @example
   * um.stop();
   */
  stop() {
    this.um.stopTracking();
    return this;
  }

  /**
   * Undo last change
   * @return {this}
   * @example
   * um.undo();
   */
  undo(all = true) {
    const { em, um } = this;
    !em.isEditing() && um.undo(all);
    return this;
  }

  /**
   * Undo all changes
   * @return {this}
   * @example
   * um.undoAll();
   */
  undoAll() {
    this.um.undoAll();
    return this;
  }

  /**
   * Redo last change
   * @return {this}
   * @example
   * um.redo();
   */
  redo(all = true) {
    const { em, um } = this;
    !em.isEditing() && um.redo(all);
    return this;
  }

  /**
   * Redo all changes
   * @return {this}
   * @example
   * um.redoAll();
   */
  redoAll() {
    this.um.redoAll();
    return this;
  }

  /**
   * Checks if exists an available undo
   * @return {Boolean}
   * @example
   * um.hasUndo();
   */
  hasUndo() {
    return !!this.um.isAvailable('undo');
  }

  /**
   * Checks if exists an available redo
   * @return {Boolean}
   * @example
   * um.hasRedo();
   */
  hasRedo() {
    return !!this.um.isAvailable('redo');
  }

  /**
   * Check if the entity (Model/Collection) to tracked
   * Note: New Components and CSSRules will be added automatically
   * @param {Model|Collection} entity Entity to track
   * @returns {Boolean}
   */
  isRegistered(obj: any) {
    return this.um.isRegistered(obj);
  }

  /**
   * Get stack of changes
   * @return {Collection}
   * @example
   * const stack = um.getStack();
   * stack.each(item => ...);
   */
  getStack(): any[] {
    return this.um.stack;
  }

  /**
   * Get grouped undo manager stack.
   * The difference between `getStack` is when you do multiple operations at a time,
   * like appending multiple components:
   * `editor.getWrapper().append('<div>C1</div><div>C2</div>');`
   * `getStack` will return a collection length of 2.
   *  `getStackGroup` instead will group them as a single operation (the first
   * inserted component will be returned in the list) by returning an array length of 1.
   * @return {Array}
   * @private
   */
  getStackGroup() {
    const result: any = [];
    const inserted: any = [];

    this.getStack().forEach((item: any) => {
      const index = item.get('magicFusionIndex');
      if (inserted.indexOf(index) < 0) {
        inserted.push(index);
        result.push(item);
      }
    });

    return result;
  }

  /**
   * Execute the provided callback temporarily stopping tracking changes
   * @param clb The callback to execute with changes tracking stopped
   * @example
   * um.skip(() => {
   *  // Do stuff without tracking
   * });
   */
  skip(clb: Function) {
    const isTracking = !!this.um.isTracking();

    isTracking && this.stop();
    clb();
    isTracking && this.start();
  }

  /**
   * mahMail: make everything the callback changes a single undo step, even over
   * several components.
   * @param clb The callback
   * @return What the callback returns
   */
  group<T>(clb: () => T): T {
    return this.um.runGroup(clb);
  }

  /**
   * mahMail: changes that follow from the last undo step, and go back with it.
   * @param clb The callback
   * @return What the callback returns
   */
  extend<T>(clb: () => T): T {
    return this.um.extend(clb);
  }

  /** mahMail: an undo, redo or taken back preview is being put on the canvas now. */
  isReplaying(): boolean {
    return this.um.isReplaying();
  }

  /**
   * mahMail: make a change now and decide later: `keep()` leaves it as one undo
   * step, `cancel()` takes it back without a trace.
   * @param clb The callback that makes the change
   * @param opts.quiet Only the canvas shows it: nobody is told of an edit (no
   * `component:add`, `component:update`, `update`…), also not when it's taken
   * back. For previews that are always cancelled, before the real change.
   */
  tryOut(clb: () => void, { quiet = false } = {}): Trial {
    if (!quiet) return this.um.tryOut(clb);
    const { em } = this;
    const trial = em.quietly(() => this.um.tryOut(clb));
    return { keep: trial.keep, cancel: () => em.quietly(trial.cancel) };
  }

  /** mahMail: the email as it is now, for `compareVersions` and `restoreVersion`. Cheap to keep. */
  getVersion(): Version {
    return this.um.version();
  }

  /** mahMail: ids (`cid`) of the components added, removed and changed from one version to another. */
  compareVersions(from: Version, to: Version) {
    return this.um.compare(from, to);
  }

  /** mahMail: back to a version, as one undo step. False when it's from an email opened before. */
  restoreVersion(version: Version): boolean {
    return this.um.restore(version);
  }

  /** mahMail: park the current document & undo stack while another email uses the editor. */
  park(): ParkedSession {
    return this.um.park();
  }

  /** mahMail: restore a previously parked document & undo stack onto the live editor. */
  adopt(session: ParkedSession): boolean {
    return this.um.adopt(session);
  }

  /** mahMail: drop a parked session (LRU eviction) and prune models no longer referenced. */
  discardParked(session: ParkedSession): void {
    this.um.discardParked(session);
  }

  getGroupedStack(): UndoGroup[] {
    const result: Record<string, any> = {};
    const stack = this.getStack();
    const createItem = (item: any, index: number) => {
      const { type, after, before, object, options = {} } = item.attributes;
      return { index, type, after, before, object, options };
    };
    stack.forEach((item, i) => {
      const index = item.get('magicFusionIndex');
      const value = createItem(item, i);

      if (!result[index]) {
        result[index] = [value];
      } else {
        result[index].push(value);
      }
    });

    return Object.keys(result).map((index) => {
      const actions = result[index];
      return {
        index: actions[actions.length - 1].index,
        actions,
        labels: unique(
          actions.reduce((res: any, item: any) => {
            const label = item.options?.action;
            label && res.push(label);
            return res;
          }, []),
        ),
      };
    });
  }

  goToGroup(group: UndoGroup) {
    if (!group) return;
    const current = this.getPointer();
    const goTo = group.index - current;
    times(Math.abs(goTo), () => {
      this[goTo < 0 ? 'undo' : 'redo'](false);
    });
  }

  getPointer(): number {
    return this.um.stack.pointer;
  }

  /**
   * Clear the stack
   * @return {this}
   * @example
   * um.clear();
   */
  clear() {
    this.um.clear();
    return this;
  }

  getInstance() {
    return this.um;
  }

  destroy() {
    this.clear().removeAll();
  }
}
