import { isUndefined } from '../../utils/helpers';
import FrameView from '../../canvas/view/FrameView';
import { View } from '../../common';
import EditorModel from '../../editor/model/Editor';
import { removeEl } from '../../utils/dom';
import { DomComponentsConfig } from '../config/config';
import Component from '../model/Component';
import Components from '../model/Components';
import { ResetComponentsOptions } from '../model/types';
import { ComponentsEvents } from '../types';
import ComponentView from './ComponentView';
import { drawListLater, isBatching } from './draw';

export default class ComponentsView extends View {
  opts!: any;
  config!: DomComponentsConfig & { frameView?: FrameView };
  em!: EditorModel;
  parentEl?: HTMLElement;
  compView = ComponentView;
  /** mahMail: out of the list during a batch: gone, or moved somewhere else. */
  private leaving = new Set<Component>();
  private closed = false;

  initialize(o: any) {
    this.opts = o || {};
    this.config = o.config || {};
    // @ts-ignore
    this.em = this.config.em;
    const coll = this.collection;
    this.listenTo(coll, 'add', this.addTo);
    this.listenTo(coll, 'reset', this.resetChildren);
    this.listenTo(coll, 'remove', this.onRemove);
  }

  /** mahMail: only views on a frame can wait: their elements are found again by frame. */
  private get canWait() {
    return isBatching() && !!this.config.frameView?.model;
  }

  onRemove(removed: Component, coll: any, opts = {}) {
    if (!this.canWait) return this.removeChildren(removed, coll, opts);
    this.leaving.add(removed);
    drawListLater(this);
  }

  remove() {
    this.closed = true;
    return super.remove();
  }

  private viewOf(model?: Component) {
    return model?.getView(this.config.frameView?.model);
  }

  /** mahMail: end of a batch, first: take off the canvas what isn't in the email any more. */
  takeOut() {
    const { leaving } = this;
    this.leaving = new Set();
    leaving.forEach((model) => {
      if (this.collection.includes(model)) return;
      const view = this.viewOf(model);
      if (view && this.viewOf(model.parent())) {
        // Moved: the list it's in now takes its element. Text draws what's in it in its own way.
        const { parent } = this.collection as unknown as Components;
        view.redraw = !!parent && (parent.isInstanceOf('text') || !!parent.isChildOf('text'));
      } else {
        this.removeChildren(model, this.collection);
      }
    });
  }

  /** mahMail: end of a batch, second: the elements as the list has them. */
  putIn() {
    const { parentEl } = this;
    if (this.closed || !parentEl) return;
    if (!this.collection.length) return this.showContent();
    this.hideContent();
    const { childNodes } = parentEl;
    this.collection.models.slice().forEach((model: Component, i: number) => {
      const view = this.viewOf(model);
      const node = view && (view.standIn || view.el);
      if (!node) return void this.addToCollection(model, null, i);
      if (childNodes[i] === node) return;
      // One further: what's here moved down, or to another list, which takes it.
      if (childNodes[i + 1] === node) return void parentEl.removeChild(childNodes[i]);
      parentEl.insertBefore(node, childNodes[i] || null);
      view.redraw || model.isChildOf('text') ? view.render() : view.renderAttributes();
      view.redraw = false;
      this.em?.trigger(ComponentsEvents.mount, model);
    });
  }

  removeChildren(removed: Component, coll: any, opts = {}) {
    removed.views.forEach((view) => {
      if (!view) return;
      const { childrenView, scriptContainer } = view;
      childrenView && childrenView.stopListening();
      removeEl(scriptContainer);
      view.remove.apply(view);
    });

    const inner = removed.components();
    inner.forEach((it) => this.removeChildren(it, coll, opts));
  }

  /**
   * Add to collection
   * @param {Model} model
   * @param {Collection} coll
   * @param {Object} opts
   * @private
   * */
  addTo(model: Component) {
    if (this.canWait) return void drawListLater(this);
    this.addToCollection(model, null, this.collection.indexOf(model));
  }

  /**
   * Add new object to collection
   * @param  {Object}  Model
   * @param  {Object}   Fragment collection
   * @param  {Integer}  Index of append
   *
   * @return   {Object}   Object rendered
   * @private
   * */
  addToCollection(model: Component, fragment?: DocumentFragment | null, index?: number) {
    const { config, opts, em } = this;
    const { frameView } = config;
    const sameFrameView = frameView?.model && model.getView(frameView.model);
    const dt = opts.componentTypes || em?.Components.getTypes();
    const type = model.get('type') || 'default';
    let viewObject = this.compView;

    for (let it = 0; it < dt.length; it++) {
      if (dt[it].id == type) {
        viewObject = dt[it].view;
        break;
      }
    }
    const view =
      sameFrameView ||
      new viewObject({
        model,
        // @ts-ignore
        config,
        componentTypes: dt,
      });
    let rendered;

    try {
      // Avoid breaking on DOM rendering (eg. invalid attribute name)
      rendered = view.render().el;
    } catch (error) {
      rendered = document.createTextNode('');
      view.standIn = rendered;
      em.logError(error as any);
    }

    if (fragment) {
      fragment.appendChild(rendered);
    } else {
      this.hideContent();
      const parent = this.parentEl!;
      const children = parent.childNodes;

      if (!isUndefined(index)) {
        const lastIndex = children.length == index;

        // If the added model is the last of collection
        // need to change the logic of append
        if (lastIndex) {
          index--;
        }

        // In case the added is new in the collection index will be -1
        if (lastIndex || !children.length) {
          parent.appendChild(rendered);
        } else {
          parent.insertBefore(rendered, children[index]);
        }
      } else {
        parent.appendChild(rendered);
      }
    }

    if (!model.opt.temporary) {
      em?.trigger(ComponentsEvents.mount, model);
    }

    return rendered;
  }

  resetChildren(models: Components, opts: ResetComponentsOptions = {}) {
    if (opts.skipViewUpdate) return;

    const { previousModels } = opts;
    if (this.canWait && !opts.skipDomReset) {
      previousModels?.forEach((model) => this.leaving.add(model));
      drawListLater(this);
      return;
    }
    if (!opts.skipDomReset) {
      this.parentEl!.innerHTML = '';
    }
    previousModels?.forEach((md) => this.removeChildren(md, this.collection));
    models.each((model) => this.addToCollection(model));
    opts.skipDomReset || this.showContent();
  }

  /** mahMail: with no components in it, a component shows its plain `content` again (undone text). */
  private showContent() {
    const { parent } = this.collection as unknown as Components;
    if (!this.collection.length && parent?.content) this.viewOf(parent)?.updateContent();
  }

  /** mahMail: that plain `content` makes room for the first component drawn. */
  private hideContent() {
    const { parentEl } = this;
    const { parent } = this.collection as unknown as Components;
    if (!parent?.content || !parentEl?.firstChild) return;
    const isHere = (model: Component) => {
      const view = this.viewOf(model);
      return !!view && (view.standIn || view.el)?.parentNode === parentEl;
    };
    if (!this.collection.some(isHere)) parentEl.innerHTML = '';
  }

  render(parent?: HTMLElement) {
    const el = this.el;
    const frag = document.createDocumentFragment();
    this.parentEl = parent || this.el;
    this.collection.each((model) => this.addToCollection(model, frag));
    el.innerHTML = '';
    el.appendChild(frag);
    return this;
  }
}
