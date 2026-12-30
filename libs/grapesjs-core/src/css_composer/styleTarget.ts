/** mahMail: what dragging and resizing needed from the style manager, which is gone. */
import { ObjectAny } from '../common';
import Component from '../dom_components/model/Component';
import StyleableModel from '../domain_abstract/model/StyleableModel';
import EditorModel from '../editor/model/Editor';
import CssRule from './model/CssRule';

/** Where a component's style is written: the rule of its classes or id, or the component itself. */
export function getModelToStyle(em: EditorModel, component: Component): StyleableModel {
  const { Css, Selectors, UndoManager } = em;
  const config = em.getConfig();
  const state = config.devicePreviewMode ? '' : em.getState();
  const classes = component.classes.getStyleable();
  const addOpts = { noCount: 1 };
  let rule: CssRule | undefined;

  // Not a step of its own: undoing it would take the rule away from what is written to it.
  UndoManager.skip(() => {
    if (classes.length && !Selectors.getConfig().componentFirst) {
      const media = em.getCurrentMedia();
      rule = Css.get(classes, state, media) || Css.add(classes, state, media, {}, addOpts as any);
    } else if (config.avoidInlineStyle) {
      const id = component.getId();
      const opts = { state, addOpts };
      rule = Css.getIdRule(id, opts) || Css.setIdRule(id, {}, opts);
      if (component.is('wrapper')) rule.set('wrapper' as any, 1, addOpts as any);
    }
  });

  return (rule || component) as StyleableModel;
}

/** Components hear of a finished change of their style. */
export function emitStyleUpdate(em: EditorModel, { __p: partial, ...style }: ObjectAny, components?: Component | Component[]) {
  if (partial) return;
  const changed = components || em.getSelectedAll();
  (Array.isArray(changed) ? changed : [changed]).forEach((c) => c.__onStyleChange(style));
}
